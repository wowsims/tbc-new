import { EquipmentSpec, ItemSlot, ItemSpec, Stat } from '@generated/proto/common';
import { SavedGearSet } from '@generated/proto/ui';
import type { PresetGear } from '@sim/presets/types';
import type { Gear } from '@sim/proto/gear';
import { Stats } from '@sim/proto/stats';
import type { IndividualSimHost } from '@sim/sim_host';
import { describe, expect, it, vi } from 'vitest';

import { compareGearSet } from '../../../../testing/sim/bulk_compare';
import { makeBulkPlayer } from '../../../../testing/sim/bulk_player';
import { bulkGearSets, pickableBulkGearSets } from './gear_sets';

vi.mock('@i18n/config', () => ({ default: { t: (key: string) => key } }));

const SAVED_KEY = 'saved-gear';

// The helm id stands for the whole set: the stubbed database turns a spec into the set wearing its first item's id.
const spec = (id: number) => EquipmentSpec.create({ items: [ItemSpec.create({ id })] });

const helmId = (gear: Gear) => gear.getEquippedItem(ItemSlot.ItemSlotHead)?.item.id;

const strength = (value: number) => new Stats().withStat(Stat.StatStrength, value);

const gearPlayer = () => makeBulkPlayer({ sim: { db: { lookupEquipmentSpec: (equipment: EquipmentSpec) => compareGearSet(equipment.items[0]?.id ?? 0) } } });

describe('bulkGearSets', () => {
	it('lists the presets whose condition passes for the player, then the saved sets, in panel order', () => {
		const player = gearPlayer();
		const presets: PresetGear[] = [
			{ name: 'Pre-raid', gear: spec(2) },
			{ name: 'Not for this player', gear: spec(3), enableWhen: () => false },
			{ name: 'Raid', gear: spec(4), enableWhen: candidate => candidate === player },
		];

		const entries = bulkGearSets(presets, [{ name: 'Mine', data: SavedGearSet.create({ gear: spec(5) }) }], player).gearSets;

		expect(entries.map(e => [e.name, e.ref.preset, helmId(e.gear)])).toEqual([
			['Pre-raid', true, 2],
			['Raid', true, 4],
			['Mine', false, 5],
		]);
	});

	it('gives a preset no bonus stats and a saved set the bonus stats it was saved with', () => {
		const entries = bulkGearSets(
			[{ name: 'Raid', gear: spec(2) }],
			[
				{ name: 'Buffed', data: SavedGearSet.create({ gear: spec(3), bonusStatsStats: strength(10).toProto() }) },
				{ name: 'Plain', data: SavedGearSet.create({ gear: spec(4) }) },
			],
			gearPlayer(),
		).gearSets;

		expect(entries.map(e => e.bonusStats.getStat(Stat.StatStrength))).toEqual([0, 10, 0]);
		expect(entries[0].bonusStats.equals(new Stats())).toBe(true);
	});

	it('gives a preset ref its group and phase, and keeps two presets of one name and group in two phases apart', () => {
		const entries = bulkGearSets(
			[
				{ name: 'BIS', gear: spec(2), group: 'Fury', phase: 1 },
				{ name: 'BIS', gear: spec(3), group: 'Fury', phase: 3 },
			],
			[{ name: 'BIS', data: SavedGearSet.create({ gear: spec(4) }) }],
			gearPlayer(),
		).gearSets;

		expect(entries.map(e => [e.ref.name, e.ref.preset, e.ref.group, e.ref.phase, helmId(e.gear)])).toEqual([
			['BIS', true, 'Fury', 1, 2],
			['BIS', true, 'Fury', 3, 3],
			['BIS', false, '', 0, 4],
		]);
	});

	it('lists the refs of the presets whose condition fails for the player as unavailable', () => {
		const player = gearPlayer();
		const presets: PresetGear[] = [
			{ name: 'Not for this player', gear: spec(3), group: 'Prot', phase: 2, enableWhen: () => false },
			{ name: 'Raid', gear: spec(4), enableWhen: candidate => candidate === player },
		];

		expect(bulkGearSets(presets, [], player).unavailableGearSets.map(ref => [ref.name, ref.preset, ref.group, ref.phase])).toEqual([
			['Not for this player', true, 'Prot', 2],
		]);
	});

	it('lists a set the database cannot dress as unavailable instead of throwing', () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const BROKEN = 99;
		const player = makeBulkPlayer({
			sim: {
				db: {
					lookupEquipmentSpec: (equipment: EquipmentSpec) => {
						if (equipment.items[0]?.id === BROKEN) throw new Error('No slots left');
						return compareGearSet(equipment.items[0]?.id ?? 0);
					},
				},
			},
		});

		const sets = bulkGearSets(
			[{ name: 'Broken preset', gear: spec(BROKEN) }],
			[
				{ name: 'Broken', data: SavedGearSet.create({ gear: spec(BROKEN) }) },
				{ name: 'Fine', data: SavedGearSet.create({ gear: spec(5) }) },
			],
			player,
		);

		expect(sets.gearSets.map(e => [e.name, helmId(e.gear)])).toEqual([['Fine', 5]]);
		expect(sets.unavailableGearSets.map(ref => [ref.name, ref.preset])).toEqual([
			['Broken preset', true],
			['Broken', false],
		]);
		expect(warn).toHaveBeenCalledTimes(2);
	});
});

describe('pickableBulkGearSets', () => {
	it('reads the sets the Saved Gear panel stores, after the spec presets', () => {
		const player = gearPlayer();
		player.sim.env.storage.setItem(
			SAVED_KEY,
			JSON.stringify({ Mine: SavedGearSet.toJson(SavedGearSet.create({ gear: spec(5), bonusStatsStats: strength(10).toProto() })) }),
		);
		const host = {
			player,
			sim: player.sim,
			individualConfig: { presets: { gear: [{ name: 'Raid', gear: spec(2) }] } },
			getSavedGearStorageKey: () => SAVED_KEY,
		} as unknown as IndividualSimHost<any>;

		expect(pickableBulkGearSets(host).gearSets.map(e => [e.name, helmId(e.gear), e.bonusStats.getStat(Stat.StatStrength)])).toEqual([
			['Raid', 2, 0],
			['Mine', 5, 10],
		]);
	});

	it('lists the stored sets the Saved Gear panel lists, and leaves out one it cannot read', () => {
		const player = gearPlayer();
		const old = { ...(SavedGearSet.toJson(SavedGearSet.create({ gear: spec(6) })) as object), bonusStats: [10] };
		const raid = SavedGearSet.toJson(SavedGearSet.create({ gear: spec(5) }));
		player.sim.env.storage.setItem(SAVED_KEY, JSON.stringify({ Old: old, Broken: { gear: 'none' }, Raid: raid }));
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		const host = {
			player,
			sim: player.sim,
			individualConfig: { presets: { gear: [] } },
			getSavedGearStorageKey: () => SAVED_KEY,
		} as unknown as IndividualSimHost<any>;

		expect(pickableBulkGearSets(host).gearSets.map(e => [e.name, helmId(e.gear)])).toEqual([
			['Old', 6],
			['Raid', 5],
		]);
	});
});
