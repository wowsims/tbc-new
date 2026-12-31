import { loadGroup } from '@features/settings/components/SavedSettings/utils';
import { ConsumesSpec, HandType, HealingModel, ItemType, Profession, Race, Spec, TristateEffect, WeaponType } from '@generated/proto/common';
import { SavedSettings, UIDatabase, UIItem } from '@generated/proto/ui';
import { PlayerSpecs } from '@sim/player/specs';
import { ADAMANTITE_SHARPENING_STONE_ID, ADAMANTITE_WEIGHTSTONE_ID } from '@sim/proto/utils';
import { SAVED_SETTINGS_STORAGE_KEY, specStorageKey } from '@sim/state/storage_keys';
import liveStorage from '@testing/fixtures/live_saved_storage.json';
import { makeIndividualSim, serveDatabase } from '@testing/sim/individual_sim';
import { memoryEnv } from '@testing/sim/memory_env';
import { swapSet } from '@testing/sim/weapons';
import { savedDataEntries } from '@ui-kit/hooks/useSavedData';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { applySavedSettings, readSavedSettings } from './saved_settings';
import { savedGroupCodec, savedSettingsCodec } from './saved_settings_codec';
import { groupOf, savedGroupStorageKey, SETTINGS_GROUPS, type SettingsGroup } from './settings_groups';
import { splitSavedSettingsOnce } from './settings_split';

vi.mock('@sim/workers/worker_pool', async () => (await import('@testing/sim/worker_pool')).idleWorkerPool());

// The storage the live site wrote at c5e0d1df22, before the lists were split. To make it again: export that commit's ui/,
// proto/, tools/vite/ and assets/, generate its protos, and in a vitest there set a real Player up on its own db.json,
// save it with its useSavedSettings and useSavedEncounter, and dump localStorage. It ran on this branch's node_modules
// and generated constants, with pako and uuid stubbed, which take no part in a save.
const LIVE: Record<string, Record<string, unknown>> = liveStorage;

// The entry's scrolls of Agility, Strength and Protection and its two sappers.
const RAID_NIGHT_EXTRAS = [27498, 27503, 27500, 23827, 10646];

const [SWAP_MAIN_HAND, SWAP_OFF_HAND] = [28439, 32262];
const oneHand = (id: number, weaponType: WeaponType) =>
	UIItem.create({ id, type: ItemType.ItemTypeWeapon, handType: HandType.HandTypeOneHand, weaponType, scalingOptions: { 0: { ilvl: 125 } } });

beforeAll(() =>
	serveDatabase(UIDatabase.create({ items: [oneHand(SWAP_MAIN_HAND, WeaponType.WeaponTypeMace), oneHand(SWAP_OFF_HAND, WeaponType.WeaponTypeMace)] })),
);

// A page of the spec on a browser that holds `stored` under the live site's key.
const openPage = async (spec: Spec, stored?: Record<string, unknown>) => {
	const env = memoryEnv();
	const keyOf = (part: string) => specStorageKey(PlayerSpecs.fromProto(spec), part);
	const oldKey = keyOf(SAVED_SETTINGS_STORAGE_KEY);
	const list = JSON.stringify(stored ?? LIVE[oldKey]);
	env.storage.setItem(oldKey, list);
	const { sim, player, host } = await makeIndividualSim({ spec, env });
	Object.assign(host, { getStorageKey: keyOf, getSavedSettingsStorageKey: () => oldKey });
	splitSavedSettingsOnce(host);
	expect(env.storage.getItem(oldKey)).toBe(list);

	const entries = (group: SettingsGroup) =>
		savedDataEntries(JSON.parse(env.storage.getItem(savedGroupStorageKey(host, group)) ?? '{}'), savedGroupCodec(group));
	const load = (group: SettingsGroup, name: string) =>
		loadGroup(group)(
			entries(group).find(entry => entry.name === name)!,
			host,
		);
	const whole = (name: string) => savedDataEntries(JSON.parse(list), savedSettingsCodec).find(entry => entry.name === name)!.data;
	return { sim, player, host, entries, load, whole };
};

const liveJson = (settings: SavedSettings) => SavedSettings.toJson({ ...settings, healingModel: undefined });

describe('settings saved on the live site', () => {
	it.each([
		[Spec.SpecDpsWarrior, ['Raid night', 'Farm']],
		[Spec.SpecProtectionWarrior, ['Tank']],
	])('show under their names in each of the three lists of spec %s', async (spec, names) => {
		const { entries } = await openPage(spec);

		for (const group of SETTINGS_GROUPS) expect(entries(group).map(entry => entry.name)).toEqual(names);
	});

	it.each([[['character', 'consumables', 'buffs']], [['buffs', 'consumables', 'character']]] as SettingsGroup[][][])(
		'load as the whole entry did when the three parts load in the order %s',
		async order => {
			for (const name of ['Raid night', 'Farm']) {
				const expected = await openPage(Spec.SpecDpsWarrior);
				applySavedSettings(expected.host, expected.whole(name));
				const page = await openPage(Spec.SpecDpsWarrior);
				for (const group of order) page.load(group, name);

				expect(liveJson(readSavedSettings(page.host))).toEqual(liveJson(readSavedSettings(expected.host)));
			}
		},
	);

	it('keep what the player picked', async () => {
		const { sim, player, load } = await openPage(Spec.SpecDpsWarrior);
		for (const group of SETTINGS_GROUPS) load(group, 'Raid night');

		expect(player.getRace()).toBe(Race.RaceOrc);
		expect(player.getProfessions()).toEqual([Profession.Engineering, Profession.Leatherworking]);
		expect(player.itemSwapSettings.getEnableItemSwap()).toBe(true);
		expect(player.itemSwapSettings.toProto().items.flatMap(({ id }) => (id ? [id] : []))).toEqual([SWAP_MAIN_HAND, SWAP_OFF_HAND]);
		expect([player.getReactionTime(), player.getReactionTimeMax(), player.getChannelClipDelay(), player.getChannelClipDelayMax()]).toEqual([
			120, 250, 40, 90,
		]);
		expect([player.getInFrontOfTarget(), player.getDistanceFromTarget()]).toEqual([true, 5]);
		expect(player.getConsumes()).toMatchObject({ flaskId: 22854, foodId: 27658, offensivePotId: 22838, extraIds: RAID_NIGHT_EXTRAS });
		expect(player.getBuffs()).toMatchObject({ blessingOfKings: true, shadowPriestDps: 800 });
		expect(player.getParty()!.getBuffs().battleShout).toBe(TristateEffect.TristateEffectImproved);
		expect(sim.raid.getBuffs()).toMatchObject({ bloodlust: true, giftOfTheWild: TristateEffect.TristateEffectImproved });
		expect(sim.raid.getDebuffs()).toMatchObject({ exposeWeaknessUptime: 0.9, exposeWeaknessHunterAgility: 1100 });
	});

	it('give the swap weapons the stones, which counted for both sets on the live site', async () => {
		const { player, load } = await openPage(Spec.SpecDpsWarrior);
		for (const group of SETTINGS_GROUPS) load(group, 'Raid night');

		// The entry names the sharpening stone, and the swap weapons are maces.
		expect(player.getConsumes()).toMatchObject({ swapMhImbueId: ADAMANTITE_WEIGHTSTONE_ID, swapOhImbueId: ADAMANTITE_WEIGHTSTONE_ID });
	});

	it('leave an entry without item swap without swap stones', async () => {
		const { whole } = await openPage(Spec.SpecDpsWarrior);

		expect(whole('Farm').consumables).toMatchObject({ swapMhImbueId: 0, swapOhImbueId: 0 });
	});

	it('keep the swap set’s stones a build after the live site saved, whichever part loads first', async () => {
		const consumables = { flaskId: 22854, swapMhImbueId: ADAMANTITE_WEIGHTSTONE_ID, swapOhImbueId: ADAMANTITE_WEIGHTSTONE_ID };
		const entry = SavedSettings.create({
			race: Race.RaceOrc,
			enableItemSwap: true,
			itemSwap: swapSet({ mainHand: SWAP_MAIN_HAND, offHand: SWAP_OFF_HAND }),
			consumables,
		});
		for (const order of [['character', 'consumables'] as const, ['consumables', 'character'] as const]) {
			const { player, load } = await openPage(Spec.SpecDpsWarrior, { Swap: SavedSettings.toJson(entry) });
			for (const group of order) load(group, 'Swap');

			expect(player.getConsumes()).toMatchObject(consumables);
		}
	});

	it('leave a tank’s live healing model alone, which now belongs to the encounter', async () => {
		const { player, load, whole } = await openPage(Spec.SpecProtectionWarrior);
		expect(whole('Tank').healingModel?.hps).toBe(900);
		player.setHealingModel(HealingModel.create({ hps: 550, cadenceSeconds: 1 }));

		for (const group of SETTINGS_GROUPS) load(group, 'Tank');

		expect(player.getHealingModel().hps).toBe(550);
	});

	it('keep an entry from before e4d97302e6, which wrote Improved Seal of the Crusader as a bool', async () => {
		const raidNight = LIVE[specStorageKey(PlayerSpecs.DpsWarrior, SAVED_SETTINGS_STORAGE_KEY)]['Raid night'] as { debuffs: object };
		const old = { ...raidNight, debuffs: { ...raidNight.debuffs, improvedSealOfTheCrusader: true } };
		const { sim, entries, load } = await openPage(Spec.SpecDpsWarrior, { Old: old });

		for (const group of SETTINGS_GROUPS) expect(entries(group).map(entry => entry.name)).toEqual(['Old']);
		load('buffs', 'Old');
		expect(sim.raid.getDebuffs()).toMatchObject({ improvedSealOfTheCrusader: TristateEffect.TristateEffectImproved, misery: true });
	});

	it('hold nothing of the live entry back but the healing model', async () => {
		const { entries, whole } = await openPage(Spec.SpecDpsWarrior);

		for (const group of SETTINGS_GROUPS) {
			const { data } = entries(group).find(entry => entry.name === 'Raid night')!;
			expect(SavedSettings.toJson(data)).toEqual(SavedSettings.toJson(groupOf(whole('Raid night'), group)));
		}
		expect(ConsumesSpec.toJson(entries('consumables')[0].data.consumables!)).toEqual({
			offensivePotId: 22838,
			flaskId: 22854,
			foodId: 27658,
			conjuredId: 7676,
			explosiveId: 23737,
			extraIds: RAID_NIGHT_EXTRAS,
			mhImbueId: ADAMANTITE_SHARPENING_STONE_ID,
			ohImbueId: ADAMANTITE_SHARPENING_STONE_ID,
			drumsId: 'GreaterDrumsOfBattle',
		});
		expect(ConsumesSpec.toJson(entries('character')[0].data.consumables!)).toEqual({
			swapMhImbueId: ADAMANTITE_SHARPENING_STONE_ID,
			swapOhImbueId: ADAMANTITE_SHARPENING_STONE_ID,
		});
	});
});
