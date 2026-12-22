import { BulkStatConstraintOp, PrecisionMetric } from '@generated/proto/api';
import { ArmorType, Class, ItemSlot, ItemType, Spec, Stat, WeaponType } from '@generated/proto/common';
import { UIItem as Item } from '@generated/proto/ui';
import { BulkSimItemSlot } from '@sim/bulk/constants_auto_gen';
import { PlayerSpecs } from '@sim/player/specs';
import type { EquippedItem } from '@sim/proto/equipped_item';
import { bulkState } from '@sim/settings/bulk_settings';
import type { IndividualSimHost } from '@sim/sim_host';
import { specStorageKey } from '@sim/state/storage_keys';
import { describe, expect, it, vi } from 'vitest';

import { makeBulkPlayer } from '../../../testing/sim/bulk_player';
import { memoryEnv } from '../../../testing/sim/memory_env';
import { initBulk } from './init';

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
		'{"bundles":[{"gearSet":{"name":"P2","preset":true,"group":"BiS","phase":2},"talents":{"name":"Fury","preset":true},"rotation":{},"settings":{},"checked":true,"name":"Tier 5"}],"currentUnchecked":true}',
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
	initBulk({ sim: player.sim, player } as unknown as IndividualSimHost<any>);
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
});
