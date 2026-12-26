import { readSavedSettings } from '@features/settings/model/saved_settings';
import { groupOf } from '@features/settings/model/settings_groups';
import { ConsumesSpec, Debuffs, HealingModel, ItemSwap, Profession, Race, RaidBuffs } from '@generated/proto/common';
import { SavedSettings } from '@generated/proto/ui';
import { DpsWarrior_Options } from '@generated/proto/warrior';
import { makeIndividualSim, serveDatabase } from '@testing/sim/individual_sim';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { groupPresets, loadGroup } from './utils';

vi.mock('@sim/workers/worker_pool', async () => (await import('@testing/sim/worker_pool')).idleWorkerPool());

beforeAll(() => serveDatabase());

// Flask of Relentless Assault and Roasted Clefthoof.
const FLASK = 22854;
const FOOD = 27658;

const rage = (startingRage: number) => DpsWarrior_Options.create({ classOptions: { startingRage } });

describe('groupPresets', () => {
	it('keeps what the player changed after the item swap presets were built when one of them loads', async () => {
		const { player, host } = await makeIndividualSim();
		player.setSpecOptions(rage(0));
		const [swapPreset] = groupPresets('character')(
			{ ...host.individualConfig.presets, settings: [], itemSwaps: [{ name: 'Swap', itemSwap: ItemSwap.create() }] },
			host,
		);
		player.setSpecOptions(rage(50));
		player.setRace(Race.RaceOrc);
		player.setReactionTime(222);

		loadGroup('character')(swapPreset!, host);

		expect(player.itemSwapSettings.getEnableItemSwap()).toBe(true);
		expect(player.getSpecOptions()).toEqual(rage(50));
		expect([player.getRace(), player.getReactionTime()]).toEqual([Race.RaceOrc, 222]);
	});
});

describe('loadGroup', () => {
	const OTHER = SavedSettings.create({
		race: Race.RaceOrc,
		reactionTimeMs: 400,
		consumables: ConsumesSpec.create({ foodId: FOOD }),
		raidBuffs: RaidBuffs.create({ bloodlust: true }),
		debuffs: Debuffs.create({ misery: true }),
	});
	const entry = (data: SavedSettings) => ({ name: 'Other', data, json: JSON.stringify(SavedSettings.toJson(data)) });
	const partsJson = (settings: SavedSettings) => ({
		character: SavedSettings.toJson(groupOf(settings, 'character')),
		consumables: SavedSettings.toJson(groupOf(settings, 'consumables')),
		buffs: SavedSettings.toJson(groupOf(settings, 'buffs')),
		healingModel: HealingModel.toJson(settings.healingModel!),
	});
	// A value in every group, so a group that a load overwrites shows as changed.
	const liveSim = async () => {
		const sim = await makeIndividualSim();
		sim.player.setRace(Race.RaceTroll);
		sim.player.setSpecOptions(rage(50));
		sim.player.setReactionTime(250);
		sim.player.setDistanceFromTarget(12);
		sim.player.setConsumes(ConsumesSpec.create({ flaskId: FLASK }));
		sim.player.setHealingModel(HealingModel.create({ hps: 100 }));
		sim.sim.raid.setBuffs(RaidBuffs.create({ arcaneBrilliance: true }));
		return sim;
	};

	it('loads its group and leaves the other groups as they are', async () => {
		const { player, host } = await liveSim();
		const before = partsJson(readSavedSettings(host));

		loadGroup('buffs')(entry(groupOf(OTHER, 'buffs')), host);

		const after = partsJson(readSavedSettings(host));
		expect(player.getRace()).toBe(Race.RaceTroll);
		expect(RaidBuffs.equals(host.sim.raid.getBuffs(), OTHER.raidBuffs!)).toBe(true);
		expect(Debuffs.equals(host.sim.raid.getDebuffs(), OTHER.debuffs!)).toBe(true);
		expect({ ...after, buffs: undefined }).toEqual({ ...before, buffs: undefined });
	});

	it('loads Consumables and leaves Character and Buffs as they are', async () => {
		const { player, host } = await liveSim();
		const before = partsJson(readSavedSettings(host));

		loadGroup('consumables')(entry(groupOf(OTHER, 'consumables')), host);

		const after = partsJson(readSavedSettings(host));
		expect(player.getConsumes().foodId).toBe(FOOD);
		expect(after.consumables).not.toEqual(before.consumables);
		expect({ ...after, consumables: undefined }).toEqual({ ...before, consumables: undefined });
	});

	it.each(['buffs', 'consumables'] as const)('keeps a profession in slot 2 when it loads %s', async group => {
		const { player, host } = await liveSim();
		player.setProfession1(Profession.ProfessionUnknown);
		player.setProfession2(Profession.Engineering);

		loadGroup(group)(entry(groupOf(OTHER, group)), host);

		expect([player.getProfession1(), player.getProfession2()]).toEqual([Profession.ProfessionUnknown, Profession.Engineering]);
	});

	it("loads a preset's swap imbue with Character and the rest of its consumables with Consumables", async () => {
		const { player, host } = await liveSim();
		const preset = { name: 'Oils', race: Race.RaceOrc, consumables: ConsumesSpec.create({ foodId: FOOD, swapMhImbueId: 5 }) };
		const presets = { ...host.individualConfig.presets, settings: [preset] };

		loadGroup('character')(groupPresets('character')(presets, host)[0], host);
		expect(player.getConsumes()).toMatchObject({ flaskId: FLASK, foodId: 0, swapMhImbueId: 5 });

		player.setConsumes({ ...player.getConsumes(), swapMhImbueId: 6 });
		loadGroup('consumables')(groupPresets('consumables')(presets, host)[0], host);
		expect(player.getConsumes()).toMatchObject({ flaskId: 0, foodId: FOOD, swapMhImbueId: 6 });
	});
});
