import { savedGroupStorageKey, type SettingsGroup } from '@features/settings/model/settings_groups';
import {
	ConsumesSpec,
	Debuffs,
	HealingModel,
	IndividualBuffs,
	ItemSpec,
	ItemSwap,
	PartyBuffs,
	Profession,
	Race,
	RaidBuffs,
	Stat,
	TristateEffect,
} from '@generated/proto/common';
import { SavedSettings } from '@generated/proto/ui';
import { Stats } from '@sim/proto/stats';
import type { IndividualSimHost } from '@sim/sim_host';
import { makeBulkPlayer } from '@testing/sim/bulk_player';
import { describe, expect, it, vi } from 'vitest';

import { pickableBulkSettings, settingsContentKey } from './settings_entries';

// The stub host has none of the getters the live settings are read from, so an item swap preset reads them as the
// defaults.
vi.mock('@features/settings/model/saved_settings', async importOriginal => {
	const { SavedSettings: Settings } = await import('@generated/proto/ui');
	return { ...(await importOriginal<object>()), readSavedSettings: () => Settings.create() };
});

const HEALER = SavedSettings.create({ race: Race.RaceDwarf, reactionTimeMs: 250 });
const LIVE = SavedSettings.create({ race: Race.RaceOrc, professions: [Profession.Alchemy, Profession.Herbalism] });
const SWAP = ItemSwap.create({ items: [ItemSpec.create({ id: 19019 })] });
const FLASKS = ConsumesSpec.create({ flaskId: 13510 });

// A preset settings entry "Tank" stating a character, one "Flasks" stating consumables, a preset item swap "Thunderfury",
// and each group's saved entries given.
const hostWith = (saved: Partial<Record<SettingsGroup, Record<string, unknown>>> = { character: { Healer: SavedSettings.toJson(HEALER) } }) => {
	const player = makeBulkPlayer();
	const host = {
		player,
		sim: player.sim,
		individualConfig: {
			presets: {
				settings: [
					{ name: 'Tank', race: Race.RaceHuman, playerOptions: { inFrontOfTarget: true } },
					{ name: 'Flasks', consumables: FLASKS },
				],
				itemSwaps: [{ name: 'Thunderfury', itemSwap: SWAP }],
			},
		},
		getStorageKey: (key: string) => `test-${key}`,
	} as unknown as IndividualSimHost<any>;
	for (const [group, record] of Object.entries(saved)) {
		player.sim.env.storage.setItem(savedGroupStorageKey(host, group as SettingsGroup), JSON.stringify(record));
	}
	return host;
};

// HEALER as the Settings tab reads live settings: every message set and the item swap's slots all empty.
const HEALER_AS_READ = SavedSettings.create({
	...HEALER,
	raidBuffs: RaidBuffs.create(),
	partyBuffs: PartyBuffs.create(),
	playerBuffs: IndividualBuffs.create(),
	debuffs: Debuffs.create(),
	consumables: ConsumesSpec.create(),
	healingModel: HealingModel.create(),
	itemSwap: ItemSwap.create({ items: [ItemSpec.create(), ItemSpec.create()], prepullBonusStats: new Stats().toProto() }),
});

describe('settings entries', () => {
	it('lists the Character card’s settings and item swap presets, then its saved entries', () => {
		const entries = pickableBulkSettings(hostWith(), 'character');

		expect(entries.map(entry => [entry.name, entry.ref.name, entry.ref.preset])).toEqual([
			['Tank', 'Tank', true],
			['Thunderfury', 'Thunderfury', true],
			['Healer', 'Healer', false],
		]);
		expect(entries[0].settings).toEqual(expect.objectContaining({ race: Race.RaceHuman, inFrontOfTarget: true }));
		expect(entries[1].settings).toEqual(expect.objectContaining({ enableItemSwap: true, itemSwap: SWAP }));
		expect(entries[2].settings).toEqual(HEALER);
	});

	it('lists each group’s own presets, cut to that group, and its own saved entries', () => {
		const cheap = SavedSettings.create({ consumables: ConsumesSpec.create({ foodId: 20452 }) });
		const host = hostWith({ character: { Healer: SavedSettings.toJson(HEALER) }, consumables: { Cheap: SavedSettings.toJson(cheap) } });
		const entries = pickableBulkSettings(host, 'consumables');

		expect(entries.map(entry => [entry.name, entry.ref.preset])).toEqual([
			['Flasks', true],
			['Cheap', false],
		]);
		expect(entries[0].settings).toEqual(SavedSettings.create({ consumables: FLASKS }));
		expect(entries[1].settings).toEqual(cheap);
		expect(pickableBulkSettings(host, 'buffs')).toEqual([]);
	});

	it('compares two entries by what the sim reads, not by their names', () => {
		expect(settingsContentKey(HEALER_AS_READ)).toBe(settingsContentKey(HEALER));
		expect(settingsContentKey(SavedSettings.create({ ...LIVE, darkIntentUptime: 50, challengeMode: true }))).toBe(settingsContentKey(LIVE));
		expect(settingsContentKey(SavedSettings.create({ ...LIVE, healingModel: HealingModel.create({ hps: 500 }) }))).not.toBe(settingsContentKey(LIVE));
		expect(settingsContentKey(HEALER)).not.toBe(settingsContentKey(LIVE));
	});

	it('reads an item swap that is off as none, so live settings holding swap items match an entry without them', () => {
		const swapItems = ItemSwap.create({
			items: [ItemSpec.create({ id: 19019 })],
			prepullBonusStats: new Stats().withStat(Stat.StatStrength, 20).toProto(),
		});
		const live = (enableItemSwap: boolean) => SavedSettings.create({ ...LIVE, enableItemSwap, itemSwap: swapItems });
		const defaults = SavedSettings.create({ ...LIVE, darkIntentUptime: 50 });

		expect([false, true].map(on => settingsContentKey(live(on)) === settingsContentKey(defaults))).toEqual([true, false]);
	});

	// What a build between the split and settings version 17 stored.
	it("brings the consumables of an old entry of a group's list to today's fields", () => {
		const host = hostWith({
			character: { Old: { consumables: { swapMhImbueId: 34340 } } },
			consumables: { Old: { consumables: { potId: 22832, explosiveId: 30217, scrollStr: true } } },
		});
		const consumablesOf = (group: SettingsGroup) => pickableBulkSettings(host, group).find(({ name }) => name === 'Old')?.settings.consumables;

		expect(consumablesOf('character')).toEqual(ConsumesSpec.create({ swapMhImbueId: 28421 }));
		expect(consumablesOf('consumables')).toEqual(ConsumesSpec.create({ resourcePotId: 22832, explosiveId: 23737, extraIds: [27503] }));
	});

	it('reads a saved entry as its panel reads it, an old Improved Seal of the Crusader bool included', () => {
		const settings = pickableBulkSettings(hostWith({ buffs: { Healer: { debuffs: { improvedSealOfTheCrusader: true }, retiredField: 3 } } }), 'buffs');

		expect(settings.find(entry => entry.name === 'Healer')?.settings.debuffs?.improvedSealOfTheCrusader).toBe(TristateEffect.TristateEffectImproved);
	});
});
