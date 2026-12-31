import type { SpecPresets } from '@features/hooks/useSavedPanel';
import { ConsumesSpec, HealingModel, IndividualBuffs, ItemSwap, Race, RaidBuffs } from '@generated/proto/common';
import { BulkBuildBundle, BulkBuildBundles, BulkGearSetRef, BulkSettingsRef, SavedSettings } from '@generated/proto/ui';
import type { JsonObject, JsonValue } from '@protobuf-ts/runtime';
import type { Player } from '@sim/player/player';
import { PlayerSpecs } from '@sim/player/specs';
import { loadStoredBulkBundles } from '@sim/settings/bulk_settings';
import { specStorageKey } from '@sim/state/storage_keys';
import { fakeHost } from '@testing/sim/fake_host';
import { memoryEnv } from '@testing/sim/memory_env';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { savedGroupStorageKey, SETTINGS_GROUPS, type SettingsGroup } from './settings_groups';
import { splitSavedSettingsOnce } from './settings_split';

const key = (part: string) => specStorageKey(PlayerSpecs.DpsWarrior, part);
const OLD_KEY = key('__savedSettings__');
const MARKER_KEY = key('__savedSettingsSplit__');
const OLD_BUNDLES_KEY = key('bulk-build-bundles.v1');

const PRESETS: SpecPresets = {
	epWeights: [],
	gear: [],
	talents: [],
	rotations: [],
	settings: [
		{ name: 'Raid food', consumables: ConsumesSpec.create({ foodId: 1 }), raidBuffs: RaidBuffs.create() },
		{ name: 'Orc', race: Race.RaceOrc },
		{ name: 'Swap oil', consumables: ConsumesSpec.create({ foodId: 1, swapMhImbueId: 2 }) },
	],
	itemSwaps: [{ name: 'Swap', itemSwap: ItemSwap.create() }],
};

const RAID_NIGHT = SavedSettings.create({
	race: Race.RaceOrc,
	reactionTimeMs: 150,
	consumables: ConsumesSpec.create({ flaskId: 13510 }),
	raidBuffs: RaidBuffs.create(),
	playerBuffs: IndividualBuffs.create(),
	healingModel: HealingModel.create({ hps: 800 }),
});
const SOLO_FARM = SavedSettings.create({ race: Race.RaceTroll, consumables: ConsumesSpec.create({ foodId: 7 }) });

const oldList = (extra: Record<string, JsonValue> = {}) =>
	JSON.stringify({ 'Raid night': SavedSettings.toJson(RAID_NIGHT), 'Solo farm': SavedSettings.toJson(SOLO_FARM), ...extra });

let env = memoryEnv();
let host = fakeHost();
beforeEach(() => {
	env = memoryEnv();
	host = fakeHost({
		player: { sim: { env }, getPlayerSpec: () => PlayerSpecs.DpsWarrior },
		sim: { env },
		individualConfig: { presets: PRESETS },
		getStorageKey: key,
		getSavedSettingsStorageKey: () => OLD_KEY,
	});
});
afterEach(() => void vi.restoreAllMocks());

const run = () => splitSavedSettingsOnce(host);
const stored = (group: SettingsGroup): JsonObject => JSON.parse(env.storage.getItem(savedGroupStorageKey(host, group)) ?? '{}');
const names = (group: SettingsGroup) => Object.keys(stored(group));
const seedBundles = (bundles: BulkBuildBundle[], currentUnchecked = false) =>
	env.storage.setItem(OLD_BUNDLES_KEY, BulkBuildBundles.toJsonString(BulkBuildBundles.create({ bundles, currentUnchecked }), { enumAsInteger: true }));
const bundleOn = (name: string, preset: boolean) =>
	BulkBuildBundle.create({ gearSet: BulkGearSetRef.create({ name: 'P1' }), settings: BulkSettingsRef.create({ name, preset }), checked: true });
const picks = () =>
	loadStoredBulkBundles(host.player as Player<any>)?.bundles.map(({ settings, character, consumables, buffs }) => ({
		settings: settings?.name,
		character: character?.name,
		consumables: consumables?.name,
		buffs: buffs?.name,
	}));

describe('the saved settings lists', () => {
	it('splits each old entry into the three lists under its name', () => {
		env.storage.setItem(OLD_KEY, oldList());

		run();

		for (const group of SETTINGS_GROUPS) expect(names(group)).toEqual(['Raid night', 'Solo farm']);
		expect(stored('character')['Solo farm']).toEqual({ race: 'RaceTroll' });
		expect(stored('consumables')['Raid night']).toEqual({ consumables: { flaskId: 13510 } });
		expect(stored('buffs')['Raid night']).toEqual({ raidBuffs: {}, playerBuffs: {} });
	});

	it("puts an old entry's swap imbues in the Character list and its other consumables in the Consumables list", () => {
		const entry = SavedSettings.create({ race: Race.RaceOrc, consumables: ConsumesSpec.create({ flaskId: 13510, swapMhImbueId: 12404 }) });
		env.storage.setItem(OLD_KEY, JSON.stringify({ 'Swap night': SavedSettings.toJson(entry) }));

		run();

		expect(stored('character')['Swap night']).toEqual({ race: 'RaceOrc', consumables: { swapMhImbueId: 12404 } });
		expect(stored('consumables')['Swap night']).toEqual({ consumables: { flaskId: 13510 } });
	});

	it('leaves the old list as stored', () => {
		const list = `${oldList()} `;
		env.storage.setItem(OLD_KEY, list);

		run();

		expect(env.storage.getItem(OLD_KEY)).toBe(list);
	});

	it('drops the healing model', () => {
		env.storage.setItem(OLD_KEY, oldList());

		run();

		for (const group of SETTINGS_GROUPS) expect(stored(group)['Raid night']).not.toHaveProperty('healingModel');
	});

	it('runs once', () => {
		env.storage.setItem(OLD_KEY, oldList());
		run();
		const { 'Raid night': _removed, ...rest } = stored('buffs');
		env.storage.setItem(savedGroupStorageKey(host, 'buffs'), JSON.stringify(rest));

		run();

		expect(names('buffs')).toEqual(['Solo farm']);
	});

	it('keeps a name a new list already holds', () => {
		env.storage.setItem(OLD_KEY, oldList());
		const held = { debuffs: {} };
		env.storage.setItem(savedGroupStorageKey(host, 'buffs'), JSON.stringify({ 'Raid night': held }));

		run();

		expect(stored('buffs')['Raid night']).toEqual(held);
		expect(names('buffs')).toEqual(['Raid night', 'Solo farm']);
	});

	it('writes the marker and nothing else for a browser with no old list', () => {
		const setItem = vi.spyOn(env.storage, 'setItem');

		run();

		expect(setItem.mock.calls).toEqual([[MARKER_KEY, '1']]);
	});

	it.each(['[1,2]', '"text"', 'null', '{'])('reads a stored value that is not an object as no entries: %s', value => {
		env.storage.setItem(OLD_KEY, value);

		run();

		expect(env.storage.getItem(MARKER_KEY)).toBe('1');
		for (const group of SETTINGS_GROUPS) expect(env.storage.getItem(savedGroupStorageKey(host, group))).toBeNull();
	});

	it('splits an entry named __proto__, one named constructor and one 200 characters long', () => {
		const long = 'x'.repeat(200);
		const entry = JSON.stringify(SavedSettings.toJson(RAID_NIGHT));
		env.storage.setItem(OLD_KEY, `{"__proto__":${entry},"constructor":${entry},"${long}":${entry}}`);

		run();

		for (const group of SETTINGS_GROUPS) expect(names(group)).toEqual(['__proto__', 'constructor', long]);
	});

	it('skips an entry the codec rejects and splits the rest', () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		env.storage.setItem(OLD_KEY, oldList({ Broken: 5 }));

		run();

		for (const group of SETTINGS_GROUPS) expect(names(group)).toEqual(['Raid night', 'Solo farm']);
		expect(warn).toHaveBeenCalledOnce();
		expect(env.storage.getItem(MARKER_KEY)).toBe('1');
	});

	// One write per list, one for the bundles, one for the marker.
	it.each([1, 2, 3, 4, 5])('leaves the marker unwritten when storage refuses write %i, and finishes on the next run', refused => {
		env.storage.setItem(OLD_KEY, oldList());
		seedBundles([bundleOn('Raid night', false)]);
		const write = env.storage.setItem;
		let writes = 0;
		const setItem = vi.spyOn(env.storage, 'setItem').mockImplementation((...args) => {
			if (++writes === refused) throw new DOMException('full', 'QuotaExceededError');
			write(...args);
		});

		run();

		expect(setItem).toHaveBeenCalledTimes(refused);
		expect(env.storage.getItem(MARKER_KEY)).toBeNull();

		run();

		expect(env.storage.getItem(MARKER_KEY)).toBe('1');
		for (const group of SETTINGS_GROUPS) expect(names(group)).toEqual(['Raid night', 'Solo farm']);
		expect(picks()).toEqual([{ settings: undefined, character: 'Raid night', consumables: 'Raid night', buffs: 'Raid night' }]);
	});
});

describe('the stored Builds bundles', () => {
	beforeEach(() => env.storage.setItem(OLD_KEY, oldList()));

	it('converts a bundle on a saved entry to three refs', () => {
		seedBundles([bundleOn('Raid night', false)]);

		run();

		expect(picks()).toEqual([{ settings: undefined, character: 'Raid night', consumables: 'Raid night', buffs: 'Raid night' }]);
	});

	it('gives a settings preset ref to the groups the preset states', () => {
		seedBundles([bundleOn('Raid food', true), bundleOn('Orc', true), bundleOn('Swap oil', true)]);

		run();

		expect(picks()).toEqual([
			{ settings: undefined, character: undefined, consumables: 'Raid food', buffs: 'Raid food' },
			{ settings: undefined, character: 'Orc', consumables: undefined, buffs: undefined },
			{ settings: undefined, character: 'Swap oil', consumables: 'Swap oil', buffs: undefined },
		]);
	});

	it('gives an item swap preset ref to Character alone', () => {
		seedBundles([bundleOn('Swap', true)]);

		run();

		expect(picks()).toEqual([{ settings: undefined, character: 'Swap', consumables: undefined, buffs: undefined }]);
	});

	it('gives a ref no list holds to Character, a saved ref with a preset name and a preset ref with a saved name included', () => {
		seedBundles([bundleOn('Gone', false), bundleOn('Raid food', false), bundleOn('Raid night', true)]);

		run();

		expect(picks()).toEqual(
			['Gone', 'Raid food', 'Raid night'].map(name => ({ settings: undefined, character: name, consumables: undefined, buffs: undefined })),
		);
	});

	it('leaves bulk-build-bundles.v1 as stored', () => {
		seedBundles([bundleOn('Raid night', false)], true);
		const before = env.storage.getItem(OLD_BUNDLES_KEY);

		run();

		expect(env.storage.getItem(OLD_BUNDLES_KEY)).toBe(before);
	});
});
