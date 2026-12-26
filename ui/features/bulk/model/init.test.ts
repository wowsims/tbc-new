import { splitSavedSettingsOnce } from '@features/settings/model/settings_split';
import { BulkStatConstraintOp, PrecisionMetric } from '@generated/proto/api';
import { ArmorType, Class, ItemSlot, ItemType, Profession, Spec, Stat, WeaponType } from '@generated/proto/common';
import { UIItem as Item } from '@generated/proto/ui';
import { BulkSimItemSlot } from '@sim/bulk/constants_auto_gen';
import type { Player } from '@sim/player/player';
import { PlayerSpecs } from '@sim/player/specs';
import type { EquippedItem } from '@sim/proto/equipped_item';
import { bulkState } from '@sim/settings/bulk_settings';
import { ReforgeSettings } from '@sim/settings/reforge_settings';
import type { Sim } from '@sim/sim';
import type { IndividualSimHost } from '@sim/sim_host';
import type { BulkMode } from '@sim/state/sim_store';
import { SAVED_SETTINGS_STORAGE_KEY, specStorageKey } from '@sim/state/storage_keys';
import { makeBulkPlayer } from '@testing/sim/bulk_player';
import { makeIndividualSim, serveDatabase } from '@testing/sim/individual_sim';
import { memoryEnv } from '@testing/sim/memory_env';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { initBulk } from './init';
import { setBulkMode } from './mode';
import { refreshBulkCombinations } from './run/run';

vi.mock('@sim/workers/worker_pool', async () => (await import('@testing/sim/worker_pool')).idleWorkerPool());
vi.mock('./run/run', () => ({ refreshBulkCombinations: vi.fn() }));

const HELM_ID = 1000;
const RING_ID = 2000;
const fakeItem = (id: number, type: ItemType): EquippedItem => {
	const item = { id, item: Item.create({ id, type, armorType: ArmorType.ArmorTypePlate }), _item: { id, name: `Item ${id}` }, withDynamicStats: () => item };
	return item as unknown as EquippedItem;
};
const helm = fakeItem(HELM_ID, ItemType.ItemTypeHead);
const wornRing = fakeItem(RING_ID, ItemType.ItemTypeFinger);

// Every key and value here is as a release before Upgrades wrote it, so these literals do not follow the code.
const OLD_STORAGE = {
	'bulk-settings.v2':
		'{"items":[{"id":1000,"enchant":3002,"gems":[32409,24030]}],"iterationsPerCombo":500,"useLegacyBulkSim":true,"freezeRingSlot":10,' +
		'"freezeWeaponSlot":15,"freezeOffhandWeaponSlots":[7],"statConstraints":[{"stat":2,"op":1,"value":900}]}',
	'bulk-top-results.v1': '{"gear":25,"builds":10}',
	'bulk-build-bundles.v1':
		'{"bundles":[{"gearSet":{"name":"P2","preset":true,"group":"BiS","phase":2},"talents":{"name":"Fury","preset":true},"rotation":{},"settings":{"name":"Tank"},"checked":true,"name":"Tier 5"}],"currentUnchecked":true}',
	'bulk-encounters.v1': '{"encounters":[{},{"name":"Magtheridon","preset":true}]}',
	'bulk-mode.v1': 'builds',
};

const loadBulk = async (stored: Record<string, string>) => {
	const { storage } = memoryEnv();
	Object.entries(stored).forEach(([key, value]) => storage.setItem(specStorageKey(PlayerSpecs.DpsWarrior, key), value));
	const equipped = new Map([[ItemSlot.ItemSlotFinger1, wornRing]]);
	const player = makeBulkPlayer({
		sim: {
			env: { storage },
			db: { lookupItemSpec: ({ id }: { id: number }) => [helm, wornRing].find(item => item.id === id) ?? null },
			waitForInit: () => Promise.resolve(),
		},
		getSpec: () => Spec.SpecDpsWarrior,
		getClass: () => Class.ClassWarrior,
		getEquippedItems: () => equipped,
		getGear: () => ({ getEquippedItem: (slot: ItemSlot) => equipped.get(slot) ?? null }),
	});
	const host = {
		sim: player.sim,
		player,
		individualConfig: { presets: {} },
		getStorageKey: (key: string) => specStorageKey(PlayerSpecs.DpsWarrior, key),
		getSavedSettingsStorageKey: () => specStorageKey(PlayerSpecs.DpsWarrior, SAVED_SETTINGS_STORAGE_KEY),
	} as unknown as IndividualSimHost<any>;
	// As the page does before it loads the batch.
	splitSavedSettingsOnce(host);
	initBulk(host);
	await vi.waitFor(() => expect(bulkState(player).pickerGroups.get(BulkSimItemSlot.ItemSlotFinger)).toHaveLength(1));
	return bulkState(player);
};

describe('initBulk', () => {
	it('loads what a release before Upgrades stored, with the fields it did not know at their defaults', async () => {
		const state = await loadBulk(OLD_STORAGE);

		expect(state.items).toEqual([expect.objectContaining({ id: HELM_ID, enchant: 3002, gems: [32409, 24030] })]);
		expect(state.pickerGroups.get(BulkSimItemSlot.ItemSlotHead)!.map(entry => entry.item)).toEqual([helm]);
		expect(state.frozenItems.get(BulkSimItemSlot.ItemSlotFinger)).toBe(wornRing);
		expect(state.frozenWeaponSlot).toBe(ItemSlot.ItemSlotOffHand);
		expect(state.statConstraints).toEqual([
			{ unitStat: { oneofKind: 'stat', stat: Stat.StatStamina }, op: BulkStatConstraintOp.BulkStatConstraintOpGreaterThanOrEqual, value: 900 },
		]);
		expect(state.gearTopResults).toBe(25);
		expect(state.buildsTopResults).toBe(10);
		expect(state.bundles).toHaveLength(1);
		expect(state.bundles[0]).toMatchObject({ name: 'Tier 5', checked: true, gearSet: { name: 'P2', preset: true, group: 'BiS', phase: 2 } });
		// No list holds the settings it picked, so Character shows it missing.
		expect(state.bundles[0].character).toEqual({ name: 'Tank', preset: false });
		expect(state.currentBundleChecked).toBe(false);
		expect(state.encounters).toEqual([
			{ name: '', preset: false },
			{ name: 'Magtheridon', preset: true },
		]);
		expect(state.mode).toBe('builds');

		expect(state).toMatchObject({
			enchantPresets: [],
			buildEnchantPresets: [],
			dropsSources: [],
			dropsExcluded: [],
			dropsFilters: null,
			gearMetric: PrecisionMetric.PrecisionMetricDps,
			buildsMetric: PrecisionMetric.PrecisionMetricDps,
			dropsMetric: PrecisionMetric.PrecisionMetricDps,
		});
	});

	it('loads the weapon types stored for a hand that is not frozen', async () => {
		const state = await loadBulk({ 'bulk-settings.v2': '{"freezeMainhandWeaponSlots":[1,4],"freezeOffhandWeaponSlots":[2]}' });

		expect(state.frozenWeaponSlot).toBeUndefined();
		expect(state.weaponTypeFilters.get(ItemSlot.ItemSlotMainHand)).toEqual([WeaponType.WeaponTypeAxe, WeaponType.WeaponTypeMace]);
		expect(state.weaponTypeFilters.get(ItemSlot.ItemSlotOffHand)).toEqual([WeaponType.WeaponTypeDagger]);
	});

	it('loads the enchant presets, the Drops selection and the ranking metrics Upgrades stored', async () => {
		const state = await loadBulk({
			'bulk-enchant-presets.v1': '{"presets":[{"name":"Undead","slots":[{"slot":3,"effectIds":[849]}],"checked":true}]}',
			'bulk-build-enchant-presets.v1': '{"names":["Undead"]}',
			'bulk-drops.v1': '{"sources":["heroic:3849:19220"],"excluded":[7]}',
			'bulk-ranking-metrics.v1': `{"gear":${PrecisionMetric.PrecisionMetricTps},"builds":${PrecisionMetric.PrecisionMetricHps}}`,
		});

		expect(state.enchantPresets).toEqual([expect.objectContaining({ name: 'Undead', checked: true })]);
		expect(state.buildEnchantPresets).toEqual(['Undead']);
		expect(state).toMatchObject({
			dropsSources: ['heroic:3849:19220'],
			dropsExcluded: [7],
			gearMetric: PrecisionMetric.PrecisionMetricTps,
			buildsMetric: PrecisionMetric.PrecisionMetricHps,
		});
	});
});

describe('the recount', () => {
	beforeAll(() => serveDatabase());

	const recounts = async (mode: BulkMode) => {
		const { sim, player, host } = await makeIndividualSim();
		const settings = new ReforgeSettings(player, {});
		initBulk(Object.assign(host, { reforger: { settings } }));
		await sim.waitForInit();
		setBulkMode(player, mode);
		return (change: (parts: { sim: Sim; player: Player<any>; settings: ReforgeSettings }) => void) => {
			vi.mocked(refreshBulkCombinations).mockClear();
			change({ sim, player, settings });
			return vi.mocked(refreshBulkCombinations).mock.calls.length > 0;
		};
	};

	it.each<[BulkMode, boolean]>([
		['drops', true],
		['gear', false],
	])('in %s follows the encounter and the gem optimizer’s settings: %s', async (mode, expected) => {
		const recounted = await recounts(mode);
		expect(recounted(({ sim }) => sim.encounter.setDuration(sim.encounter.getDuration() + 60))).toBe(expected);
		expect(recounted(({ settings }) => settings.setFreezeItemSlots(true))).toBe(expected);
	});

	it.each<BulkMode>(['drops', 'gear'])('in %s follows the professions, which decide the enchants of the pool', async mode => {
		expect((await recounts(mode))(({ player }) => player.setProfession1(Profession.Enchanting))).toBe(true);
	});
});
