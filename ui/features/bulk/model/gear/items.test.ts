import { Class, ItemSlot, ItemSpec, ItemType, Spec } from '@generated/proto/common';
import { BulkSimItemSlot } from '@sim/bulk/constants_auto_gen';
import type { BulkPickerEntry } from '@sim/bulk/types';
import type { Player } from '@sim/player/player';
import { PlayerSpecs } from '@sim/player/specs';
import type { EquippedItem } from '@sim/proto/equipped_item';
import { bulkState, patchBulkState } from '@sim/settings/bulk_settings';
import { createSimStore, seedKeyed } from '@sim/state/sim_store';
import { toastManager } from '@ui-kit/Toast';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { addBulkItems, loadEquippedBulkItems, updateBulkItem } from './items';

// `loadEquippedBulkItems` runs the real slot-eligibility helpers, so the fake item has to be a
// real enough `Item`: only `type`, `id` and `classAllowlist` are read on this path.
const STORE_KEY = 0;
const HELM_ID = 1000;
const helmSpec = ItemSpec.create({ id: HELM_ID });
const helm = {
	id: HELM_ID,
	item: { id: HELM_ID, type: ItemType.ItemTypeHead, classAllowlist: [] },
	_item: { id: HELM_ID, name: 'Helm' },
} as unknown as EquippedItem;
const RING_ID = 2000;
const OTHER_RING_ID = 2001;
// Band of Devastation: a ring with no unique flag, so both finger slots can wear it.
const NON_UNIQUE_RING_ID = 32526;
const ringSpec = ItemSpec.create({ id: RING_ID });
const otherRingSpec = ItemSpec.create({ id: OTHER_RING_ID });
const nonUniqueRingSpec = ItemSpec.create({ id: NON_UNIQUE_RING_ID });
const fakeRing = (id: number, unique: boolean): EquippedItem => {
	const ring = {
		id,
		item: { id, type: ItemType.ItemTypeFinger, classAllowlist: [] },
		_item: { id, name: `Ring ${id}`, unique, limitCategory: 0 },
		withDynamicStats: () => ring,
	};
	return ring as unknown as EquippedItem;
};
const ring = fakeRing(RING_ID, true);
const otherRing = fakeRing(OTHER_RING_ID, true);
const nonUniqueRing = fakeRing(NON_UNIQUE_RING_ID, false);
const knownItems = [helm, ring, otherRing, nonUniqueRing];

let store: ReturnType<typeof createSimStore>;
let equipped: Map<ItemSlot, EquippedItem | null>;
let player: Player<any>;

beforeEach(() => {
	store = createSimStore();
	seedKeyed(store, 'bulk', STORE_KEY, {
		items: [],
		pickerGroups: new Map<BulkSimItemSlot, readonly BulkPickerEntry[]>([
			[BulkSimItemSlot.ItemSlotHead, []],
			[BulkSimItemSlot.ItemSlotFinger, []],
		]),
		isRunning: false,
		v: { settings: 0, items: 0 },
	} as never);
	equipped = new Map();
	player = {
		storeKey: STORE_KEY,
		sim: { store, db: { lookupItemSpec: (spec: ItemSpec) => knownItems.find(known => known.id === spec.id) ?? null } },
		getSpec: () => Spec.SpecDpsWarrior,
		getClass: () => Class.ClassWarrior,
		getPlayerSpec: () => PlayerSpecs.DpsWarrior,
		getEquippedItems: () => equipped,
	} as unknown as Player<any>;
});

afterEach(() => {
	vi.restoreAllMocks();
});

describe('loadEquippedBulkItems', () => {
	it('drops the batch spec of an item that has since been equipped, not just its picker entry', () => {
		patchBulkState(player, { items: [helmSpec], pickerGroups: new Map([[BulkSimItemSlot.ItemSlotHead, [{ index: 0, item: helm }]]]) });
		equipped.set(ItemSlot.ItemSlotHead, helm);

		loadEquippedBulkItems(player);

		expect(
			bulkState(player)
				.pickerGroups.get(BulkSimItemSlot.ItemSlotHead)
				?.map(entry => entry.index),
		).toEqual([-1]);
		// Left in the batch it would sim, count toward the combinations readout, and be re-persisted.
		expect(bulkState(player).items).toEqual([null]);
	});

	it('keeps a batch spec the equipped gear does not cover', () => {
		patchBulkState(player, { items: [helmSpec], pickerGroups: new Map([[BulkSimItemSlot.ItemSlotHead, [{ index: 0, item: helm }]]]) });

		loadEquippedBulkItems(player);

		expect(
			bulkState(player)
				.pickerGroups.get(BulkSimItemSlot.ItemSlotHead)
				?.map(entry => entry.index),
		).toEqual([0]);
		expect(bulkState(player).items).toEqual([helmSpec]);
	});

	it('drops the batch spec of a unique ring worn in one finger slot, so the group shows the two worn rings only', () => {
		patchBulkState(player, { items: [ringSpec], pickerGroups: new Map([[BulkSimItemSlot.ItemSlotFinger, [{ index: 0, item: ring }]]]) });
		equipped.set(ItemSlot.ItemSlotFinger1, ring);
		equipped.set(ItemSlot.ItemSlotFinger2, otherRing);

		loadEquippedBulkItems(player);

		expect(
			bulkState(player)
				.pickerGroups.get(BulkSimItemSlot.ItemSlotFinger)
				?.map(entry => entry.index),
		).toEqual([-2, -1]);
		expect(bulkState(player).items).toEqual([null]);
	});

	// The engine keeps a batch copy of a worn ring both finger slots can hold, which is how it tries the ring in both.
	it('keeps the batch spec of a non-unique ring worn in one finger slot', () => {
		patchBulkState(player, {
			items: [nonUniqueRingSpec],
			pickerGroups: new Map([[BulkSimItemSlot.ItemSlotFinger, [{ index: 0, item: nonUniqueRing }]]]),
		});
		equipped.set(ItemSlot.ItemSlotFinger1, nonUniqueRing);
		equipped.set(ItemSlot.ItemSlotFinger2, otherRing);

		loadEquippedBulkItems(player);

		expect(
			bulkState(player)
				.pickerGroups.get(BulkSimItemSlot.ItemSlotFinger)
				?.map(entry => entry.index),
		).toEqual([-2, -1, 0]);
		expect(bulkState(player).items).toEqual([nonUniqueRingSpec]);
	});
});

describe('addBulkItems', () => {
	it('adds a second copy of a worn non-unique ring, and refuses one of a worn unique ring', () => {
		equipped.set(ItemSlot.ItemSlotFinger1, nonUniqueRing);
		equipped.set(ItemSlot.ItemSlotFinger2, ring);
		loadEquippedBulkItems(player);

		const toast = vi.spyOn(toastManager, 'add').mockImplementation(() => '');

		addBulkItems(player, [nonUniqueRingSpec, ringSpec]);

		expect(toast.mock.calls.map(([options]) => options.variant)).toEqual(['success', 'error']);
		expect(bulkState(player).items).toEqual([nonUniqueRingSpec]);
		expect(bulkState(player).pickerGroups.get(BulkSimItemSlot.ItemSlotFinger)).toEqual([
			{ index: -2, item: ring },
			{ index: -1, item: nonUniqueRing },
			{ index: 0, item: nonUniqueRing },
		]);
	});
});

describe('updateBulkItem', () => {
	it('refuses to swap a batch entry to a worn unique ring and keeps the entry as it was', () => {
		patchBulkState(player, {
			items: [otherRingSpec],
			pickerGroups: new Map([[BulkSimItemSlot.ItemSlotFinger, [{ index: 0, item: otherRing }]]]),
		});
		equipped.set(ItemSlot.ItemSlotFinger1, ring);
		loadEquippedBulkItems(player);

		updateBulkItem(player, 0, ringSpec);

		expect(bulkState(player).pickerGroups.get(BulkSimItemSlot.ItemSlotFinger)).toEqual([
			{ index: -1, item: ring },
			{ index: 0, item: otherRing },
		]);
		expect(bulkState(player).items).toEqual([otherRingSpec]);
	});

	it('swaps a batch entry to a worn non-unique ring', () => {
		patchBulkState(player, {
			items: [otherRingSpec],
			pickerGroups: new Map([[BulkSimItemSlot.ItemSlotFinger, [{ index: 0, item: otherRing }]]]),
		});
		equipped.set(ItemSlot.ItemSlotFinger1, nonUniqueRing);
		loadEquippedBulkItems(player);

		updateBulkItem(player, 0, nonUniqueRingSpec);

		expect(bulkState(player).pickerGroups.get(BulkSimItemSlot.ItemSlotFinger)).toEqual([
			{ index: -1, item: nonUniqueRing },
			{ index: 0, item: nonUniqueRing },
		]);
		expect(bulkState(player).items).toEqual([nonUniqueRingSpec]);
	});
});
