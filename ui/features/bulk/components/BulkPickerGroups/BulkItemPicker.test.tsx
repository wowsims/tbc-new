import { OpenSelectorModalContext, type SelectorModalState, useSelectorModalState } from '@features/gear/hooks/useSelectorModal';
import { SelectorModalTabs } from '@features/gear/types';
import { ItemSlot, ItemSpec } from '@generated/proto/common';
import { BulkSimItemSlot } from '@sim/bulk/constants_auto_gen';
import { SimHostProvider } from '@sim/context/SimHostContext';
import type { Player } from '@sim/player/player';
import type { EquippedItem } from '@sim/proto/equipped_item';
import { bulkState, seedBulkSettings } from '@sim/settings/bulk_settings';
import { createSimStore, PLAYER_FIELDS, seedKeyed, zeroVersions } from '@sim/state/sim_store';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@features/gear/components/ItemCell', () => ({
	ItemDetailCell: ({ className, action, testId, onOpen }: { className?: unknown; action?: unknown; testId?: string; onOpen?: (tab: number) => void }) => (
		<div data-testid={testId} className={String(className)} onClick={() => onOpen?.(0)}>
			{action as never}
		</div>
	),
}));

vi.mock('@sim/proto/items', async () => {
	const actual = await vi.importActual<typeof import('@sim/proto/items')>('@sim/proto/items');
	return { ...actual, getEligibleItemSlots: () => [ItemSlot.ItemSlotFinger1], canEquipItem: () => true };
});

const hands = vi.hoisted(() => ({ splitsOffHand: false }));
vi.mock('@sim/bulk/utils', async () => {
	const actual = await vi.importActual<typeof import('@sim/bulk/utils')>('@sim/bulk/utils');
	return { ...actual, getBulkPlayerHands: () => ({ canDualWield: true, splitsOffHand: hands.splitsOffHand }) };
});

const { BulkPickerGroups } = await import('./BulkPickerGroups');
const { createBulkGearData } = await import('../../model/gear/gear_data');
const { addBulkItems, hasBulkItem, loadEquippedBulkItems, seedBulkPickerGroups } = await import('../../model/gear/items');

const STORE_KEY = 7;

const fakeItem = (id: number, name: string, enchant = 0, limitCategory = 1, randomSuffix = 0): EquippedItem => {
	const item = {
		id,
		item: { id, name, unique: false },
		_item: { id, name, unique: false, limitCategory },
		_randomSuffix: randomSuffix ? { id: randomSuffix } : null,
		asSpec: () => ItemSpec.create({ id, enchant, randomSuffix }),
		equals: (other: EquippedItem | null) => !!other && other.id === id,
		withDynamicStats: () => item as unknown as EquippedItem,
	};
	return item as unknown as EquippedItem;
};

const BATCHED = fakeItem(1, 'Batched Ring');
const WORN = fakeItem(2, 'Worn Ring');
const PICKED = fakeItem(3, 'Picked Ring');
const ENCHANTED = fakeItem(4, 'Enchanted Ring', 2928);
const STACKABLE_WORN = fakeItem(5, 'Stackable Worn Ring', 0, 0);
const SUFFIXED_WORN = fakeItem(6, 'Suffixed Ring of Agility', 0, 0, 100);
const SUFFIXED_PICK = fakeItem(6, 'Suffixed Ring of Intellect', 0, 0, 200);
const KNOWN_ITEMS = [BATCHED, WORN, PICKED, ENCHANTED, STACKABLE_WORN, SUFFIXED_WORN, SUFFIXED_PICK];

const mount = (wornRing?: EquippedItem) => {
	const store = createSimStore();
	const worn: Array<EquippedItem> = [];
	if (wornRing) worn[ItemSlot.ItemSlotFinger1] = wornRing;
	const gear = { getEquippedItem: (slot: ItemSlot) => worn[slot] ?? null, getEquippedItems: () => worn };
	seedKeyed(store, 'players', STORE_KEY, { gear, v: zeroVersions(PLAYER_FIELDS) } as never);

	const db = {
		lookupItemSpec: (spec: ItemSpec) => KNOWN_ITEMS.find(item => item.id === spec.id && item.asSpec().randomSuffix === spec.randomSuffix) ?? null,
	};
	const player = {
		sim: { store, db, isNative: false },
		storeKey: STORE_KEY,
		getGear: () => gear,
		getEquippedItems: () => worn,
		getSpec: () => 0,
		getPlayerSpec: () => ({ friendlyName: 'test' }),
	} as unknown as Player<any>;

	seedBulkSettings(player);
	seedBulkPickerGroups(player);
	loadEquippedBulkItems(player);
	addBulkItems(player, [BATCHED.asSpec()], true);

	let modal: SelectorModalState | null = null;
	const Harness = () => {
		modal = useSelectorModalState();
		return (
			<OpenSelectorModalContext value={modal.openTab}>
				<BulkPickerGroups />
			</OpenSelectorModalContext>
		);
	};

	const host = { player, sim: player.sim } as never;
	const { container } = render(
		<SimHostProvider host={host}>
			<Harness />
		</SimHostProvider>,
	);

	const cell = (row = 0) => container.querySelectorAll<HTMLElement>('[data-testid="bulk-item-picker"]')[row]!;
	return {
		player,
		cell,
		modal: () => modal!,
		clickAdd: (group: string) =>
			fireEvent.click(
				within(container.querySelector<HTMLElement>(`[data-gear-group="${group}"]`)!).getByRole('button', { name: 'bulk_tab.picker.add_items_to' }),
			),
	};
};

const WORN_WEAPON = fakeItem(11, 'Worn Axe');

const mountWornWeapon = () => {
	const store = createSimStore();
	const worn: Array<EquippedItem> = [];
	worn[ItemSlot.ItemSlotMainHand] = WORN_WEAPON;
	const gear = { getEquippedItem: (slot: ItemSlot) => worn[slot] ?? null, getEquippedItems: () => worn };
	seedKeyed(store, 'players', STORE_KEY, { gear, v: zeroVersions(PLAYER_FIELDS) } as never);

	const player = {
		sim: { store, db: { lookupItemSpec: () => null }, isNative: false },
		storeKey: STORE_KEY,
		getGear: () => gear,
		getEquippedItems: () => worn,
		getSpec: () => 0,
		getPlayerSpec: () => ({ friendlyName: 'test' }),
	} as unknown as Player<any>;

	seedBulkSettings(player);
	seedBulkPickerGroups(player);
	loadEquippedBulkItems(player);

	render(
		<SimHostProvider host={{ player, sim: player.sim } as never}>
			<BulkPickerGroups />
		</SimHostProvider>,
	);
	return player;
};

describe('BulkItemPicker when the batch entry is swapped', () => {
	it('seeds one cell for the batched ring', () => {
		const h = mount();
		expect(bulkState(h.player).pickerGroups.get(BulkSimItemSlot.ItemSlotFinger)).toEqual([{ index: 0, item: BATCHED }]);
		expect(screen.getAllByTestId('bulk-item-picker')).toHaveLength(1);
	});

	it('replaces the entry item in the store while keeping the same mounted instance', () => {
		const h = mount();
		const before = h.cell();

		act(() => createBulkGearData(h.player, BulkSimItemSlot.ItemSlotFinger, 0).equipItem(PICKED));

		expect(bulkState(h.player).pickerGroups.get(BulkSimItemSlot.ItemSlotFinger)).toEqual([{ index: 0, item: PICKED }]);
		expect(h.cell()).toBe(before);
	});

	it('keeps the batched ring when the swap is to the worn ring', () => {
		const h = mount(WORN);
		const rings = [
			{ index: -1, item: WORN },
			{ index: 0, item: BATCHED },
		];

		act(() => createBulkGearData(h.player, BulkSimItemSlot.ItemSlotFinger, 0).equipItem(WORN));

		expect(bulkState(h.player).pickerGroups.get(BulkSimItemSlot.ItemSlotFinger)).toEqual(rings);
		expect(screen.getAllByTestId('bulk-item-picker')).toHaveLength(1);
	});
});

describe('BulkItemPicker for a copy of a worn ring', () => {
	it('adds a row for a second copy of a ring both ring slots can hold', () => {
		const h = mount(STACKABLE_WORN);

		act(() => addBulkItems(h.player, [STACKABLE_WORN.asSpec()], true));

		expect(bulkState(h.player).items).toEqual([BATCHED.asSpec(), STACKABLE_WORN.asSpec()]);
		expect(screen.getAllByTestId('bulk-item-picker')).toHaveLength(2);
	});

	it('adds a row for the same ring under another suffix', () => {
		const h = mount(SUFFIXED_WORN);

		act(() => addBulkItems(h.player, [SUFFIXED_PICK.asSpec()], true));

		expect(bulkState(h.player).items).toEqual([BATCHED.asSpec(), SUFFIXED_PICK.asSpec()]);
		expect(screen.getAllByTestId('bulk-item-picker')).toHaveLength(2);
	});
});

describe('BulkItemPickerGroup add button', () => {
	afterEach(() => {
		hands.splitsOffHand = false;
	});

	it.each([
		['rings', [ItemSlot.ItemSlotFinger1]],
		['weapons', [ItemSlot.ItemSlotMainHand, ItemSlot.ItemSlotOffHand]],
		['head', [ItemSlot.ItemSlotHead]],
	])('opens the item list for the %s group on its slots', (group, itemSlots) => {
		const h = mount();

		h.clickAdd(group);

		expect(h.modal().open).toBe(true);
		expect(h.modal().request).toMatchObject({ slot: itemSlots[0], tab: SelectorModalTabs.Items });
		expect(h.modal().request!.gearData.itemSlots).toEqual(itemSlots);
		expect(h.modal().request!.gearData.getEquippedItem()).toBeNull();
	});

	it.each([
		['weapons', [ItemSlot.ItemSlotMainHand]],
		['off-hand', [ItemSlot.ItemSlotOffHand]],
	])('opens the item list for the %s group on its own hand where the off hand splits', (group, itemSlots) => {
		hands.splitsOffHand = true;
		const h = mount();

		h.clickAdd(group);

		expect(h.modal().request).toMatchObject({ slot: itemSlots[0], tab: SelectorModalTabs.Items });
		expect(h.modal().request!.gearData.itemSlots).toEqual(itemSlots);
	});

	it('adds each picked item to the group and leaves the modal open', () => {
		const h = mount();
		h.clickAdd('rings');
		const { gearData } = h.modal().request!;

		act(() => gearData.equipItem(PICKED));
		act(() => gearData.equipItem(ENCHANTED));

		const rings = bulkState(h.player).pickerGroups.get(BulkSimItemSlot.ItemSlotFinger)!;
		expect(rings.map(entry => entry.item)).toEqual([BATCHED, PICKED, ENCHANTED]);
		expect(screen.getAllByTestId('bulk-item-picker')).toHaveLength(3);
		expect(h.modal().open).toBe(true);
		expect(gearData.getEquippedItem()).toBeNull();
	});

	it("adds an enchanted pick in the shape the list's in-batch mark looks for", () => {
		const h = mount();
		h.clickAdd('rings');

		act(() => h.modal().request!.gearData.equipItem(ENCHANTED));

		expect(hasBulkItem(h.player, ItemSpec.create({ id: ENCHANTED.id }))).toBe(true);
	});
});

describe('BulkItemPickerGroup on a slot whose item is worn', () => {
	it('shows no row for the worn item, and ends every group with the row that adds items', () => {
		const player = mountWornWeapon();
		const groups = bulkState(player).pickerGroups;

		expect(groups.get(BulkSimItemSlot.ItemSlotHandWeapon)).toEqual([{ index: -1, item: WORN_WEAPON }]);
		expect(screen.queryAllByTestId('bulk-item-picker')).toHaveLength(0);
		expect(screen.getAllByTestId('bulk-add-items')).toHaveLength(groups.size);
	});
});
