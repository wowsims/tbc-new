import { ItemSlot, ItemSpec } from '@generated/proto/common';
import i18n from '@i18n/config';
import type { BulkPickerEntry } from '@sim/bulk/types';
import { type BulkHands, BulkSimItemSlot, compareBulkSlots, getBulkItemSlot, getBulkPlayerHands } from '@sim/bulk/utils';
import type { Player } from '@sim/player/player';
import type { EquippedItem } from '@sim/proto/equipped_item';
import { canEquipItem, getEligibleItemSlots, isSecondaryItemSlot } from '@sim/proto/items';
import { bulkState, patchBulkState } from '@sim/settings/bulk_settings';
import { getEnumValues } from '@sim/utils/collections';
import { toastManager } from '@ui-kit/Toast';

import { addPickerEntry, pickerEntryAt, redundantAddedIndices, removePickerEntry, updatePickerEntry } from './picker_groups';

type PickerGroups = Map<BulkSimItemSlot, readonly BulkPickerEntry[]>;

// Return whether or not the slot is considered secondary and the item should be grouped
const isSecondaryBulkSlot = (slot: ItemSlot, bulkSlot: BulkSimItemSlot) =>
	isSecondaryItemSlot(slot) || (bulkSlot === BulkSimItemSlot.ItemSlotHandWeapon && slot === ItemSlot.ItemSlotOffHand);

const lookupItem = (player: Player<any>, item: ItemSpec): EquippedItem | null => player.sim.db.lookupItemSpec(item)?.withDynamicStats() ?? null;

/**
 * The bulk slots an item can be batched into, one entry each. Finger1/Finger2, and both hands
 * for a dual-wielder, share a bulk slot, so dedupe on the bulk slot instead of skipping the
 * secondary physical slot: an off-hand-only item has no other eligible slot.
 */
const eligibleBulkSlots = (player: Player<any>, equippedItem: EquippedItem, hands: BulkHands): BulkSimItemSlot[] => {
	const bulkSlots: BulkSimItemSlot[] = [];
	getEligibleItemSlots(equippedItem.item).forEach(slot => {
		if (!canEquipItem(equippedItem.item, player.getPlayerSpec(), slot)) return;

		const bulkSlot = getBulkItemSlot(equippedItem.item, slot, hands);
		if (!bulkSlots.includes(bulkSlot)) bulkSlots.push(bulkSlot);
	});
	return bulkSlots;
};

// A worn item has no row in its slot group, so the message says the item is worn when no pick holds it.
const toastRefusedItem = (entries: readonly BulkPickerEntry[], item: EquippedItem) => {
	const worn = !entries.some(entry => entry.index >= 0 && entry.item.id === item.id);
	toastManager.add({
		delay: 1000,
		variant: 'error',
		body: i18n.t(worn ? 'bulk_tab.search.item_equipped' : 'bulk_tab.search.item_unique', { itemName: item._item.name }),
	});
};

const addToGroup = (groups: PickerGroups, bulkSlot: BulkSimItemSlot, idx: number, item: EquippedItem, silent: boolean): boolean => {
	const next = addPickerEntry(bulkSlot, groups.get(bulkSlot)!, idx, item);
	if (next === 'duplicate') {
		if (!silent) toastRefusedItem(groups.get(bulkSlot)!, item);
		return false;
	}
	groups.set(bulkSlot, next);
	if (!silent) toastManager.add({ delay: 1000, variant: 'success', body: i18n.t('bulk_tab.search.item_added', { itemName: item._item.name }) });
	return true;
};

// The groups a batch offers: one per bulk slot the player can actually fill, so a dual-wield spec
// pools its weapons into one group, a split off hand keeps an Off Hand group beside it, and everyone
// else keeps main hand and off hand apart.
export const seedBulkPickerGroups = (player: Player<any>) => {
	const hands = getBulkPlayerHands(player);
	const bulkSlots = getEnumValues<BulkSimItemSlot>(BulkSimItemSlot)
		.filter(
			bulkSlot =>
				!(hands.canDualWield && bulkSlot === BulkSimItemSlot.ItemSlotMainHand) &&
				!(hands.canDualWield && !hands.splitsOffHand && bulkSlot === BulkSimItemSlot.ItemSlotOffHand) &&
				!(!hands.canDualWield && bulkSlot === BulkSimItemSlot.ItemSlotHandWeapon),
		)
		.sort(compareBulkSlots(hands));
	patchBulkState(player, { pickerGroups: new Map<BulkSimItemSlot, readonly BulkPickerEntry[]>(bulkSlots.map(bulkSlot => [bulkSlot, []])) });
};

// Add items to their eligible bulk sim item slot(s). Mainly used for importing and search. Returns how many of them the
// player cannot wear or the database does not hold.
export const addBulkItems = (player: Player<any>, items: ItemSpec[], silent = false): number => {
	const hands = getBulkPlayerHands(player);
	const batch = bulkState(player).items.slice();
	const groups = new Map(bulkState(player).pickerGroups);
	let unwearable = 0;
	items.forEach(item => {
		const equippedItem = lookupItem(player, item);
		const bulkSlots = equippedItem ? eligibleBulkSlots(player, equippedItem, hands) : [];
		if (!equippedItem || !bulkSlots.length) {
			unwearable++;
			return;
		}
		bulkSlots.forEach(bulkSlot => {
			if (addToGroup(groups, bulkSlot, batch.length, equippedItem, silent)) {
				batch.push(item);
			}
		});
	});

	patchBulkState(player, { items: batch, pickerGroups: groups }, ['items']);
	return unwearable;
};

export const addBulkItem = (player: Player<any>, item: ItemSpec) => addBulkItems(player, [item]);

export const updateBulkItem = (player: Player<any>, idx: number, newItem: ItemSpec) => {
	const equippedItem = lookupItem(player, newItem);
	if (!equippedItem) {
		patchBulkState(player, {}, ['items']);
		return;
	}

	const bulkSlots = eligibleBulkSlots(player, equippedItem, getBulkPlayerHands(player));
	const groups = new Map(bulkState(player).pickerGroups);
	// A swap is refused where adding the item would be, a copy of a worn item included.
	for (const bulkSlot of bulkSlots) {
		const others = removePickerEntry(groups.get(bulkSlot)!, idx);
		if (addPickerEntry(bulkSlot, others, idx, equippedItem) === 'duplicate') {
			toastRefusedItem(others, equippedItem);
			return;
		}
	}

	const batch = bulkState(player).items.slice();
	batch[idx] = newItem;
	bulkSlots.forEach(bulkSlot => {
		const next = updatePickerEntry(groups.get(bulkSlot)!, idx, equippedItem);
		if (next) {
			groups.set(bulkSlot, next);
		} else {
			toastManager.add({ variant: 'error', body: i18n.t('bulk_tab.picker.failed_update') });
		}
	});

	patchBulkState(player, { items: batch, pickerGroups: groups }, ['items']);
};

export const removeBulkItemByIndex = (player: Player<any>, idx: number, silent = false) => {
	const items = bulkState(player).items;
	if (idx < 0 || items.length < idx || !items[idx]) {
		if (!silent) {
			toastManager.add({
				variant: 'error',
				body: i18n.t('bulk_tab.notifications.failed_to_remove_item'),
			});
		}
		return;
	}

	const equippedItem = player.sim.db.lookupItemSpec(items[idx]!);
	if (equippedItem) {
		const hands = getBulkPlayerHands(player);
		const batch = items.slice();
		batch[idx] = null;
		const groups = new Map(bulkState(player).pickerGroups);

		// Try to find the matching item within its eligible groups
		getEligibleItemSlots(equippedItem.item).forEach(slot => {
			if (!canEquipItem(equippedItem.item, player.getPlayerSpec(), slot)) return;
			const bulkSlot = getBulkItemSlot(equippedItem.item, slot, hands);
			const entries = groups.get(bulkSlot)!;

			const removed = pickerEntryAt(entries, idx);
			groups.set(bulkSlot, removePickerEntry(entries, idx));
			if (removed && !silent) {
				toastManager.add({ delay: 1000, variant: 'success', body: i18n.t('bulk_tab.search.item_removed', { itemName: removed.item._item.name }) });
			}
		});
		patchBulkState(player, { items: batch, pickerGroups: groups }, ['items']);
	}
};

export const removeBulkItem = (player: Player<any>, item: ItemSpec) => {
	const idx = bulkState(player).items.findIndex(spec => !!spec && ItemSpec.equals(spec, item));
	if (idx >= 0) removeBulkItemByIndex(player, idx);
};

export const clearBulkItems = (player: Player<any>) => {
	for (let idx = 0; idx < bulkState(player).items.length; idx++) {
		removeBulkItemByIndex(player, idx, true);
	}
	patchBulkState(player, { items: [] }, ['items']);
};

export const hasBulkItem = (player: Player<any>, item: ItemSpec): boolean => bulkState(player).items.some(spec => !!spec && ItemSpec.equals(spec, item));

export const loadEquippedBulkItems = (player: Player<any>) => {
	if (bulkState(player).isRunning) {
		return;
	}

	const hands = getBulkPlayerHands(player);
	const groups = new Map(bulkState(player).pickerGroups);
	// Clear all previously equipped items from the pickers
	for (const [bulkSlot, entries] of groups) {
		groups.set(bulkSlot, removePickerEntry(removePickerEntry(entries, -1), -2));
	}

	const redundant = new Set<number>();
	player.getEquippedItems().forEach((equippedItem, slot) => {
		if (!equippedItem) return;
		const bulkSlot = getBulkItemSlot(equippedItem.item, slot, hands);
		const entries = groups.get(bulkSlot);
		if (!entries) return;
		const idx = isSecondaryBulkSlot(slot, bulkSlot) ? -2 : -1;
		redundantAddedIndices(bulkSlot, entries, equippedItem).forEach(index => redundant.add(index));
		const next = addPickerEntry(bulkSlot, entries, idx, equippedItem);
		if (next !== 'duplicate') groups.set(bulkSlot, next);
	});

	patchBulkState(player, { pickerGroups: groups }, ['items']);

	// The groups above dropped the redundant entries they render. The batch still holds their
	// specs, which autosave would re-persist. Removing by index also clears the other groups an
	// item is eligible for, which would otherwise point at a batch slot that no longer exists.
	redundant.forEach(idx => removeBulkItemByIndex(player, idx, true));
};
