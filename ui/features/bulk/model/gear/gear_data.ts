import type { GearData } from '@features/gear/types';
import { ItemSlot, ItemSpec } from '@generated/proto/common';
import { BULK_SIM_ITEM_SLOT_TO_ITEM_SLOT_PAIRS, BULK_SIM_ITEM_SLOT_TO_SINGLE_ITEM_SLOT, BulkSimItemSlot } from '@sim/bulk/constants_auto_gen';
import { type BulkHands, getBulkItemSlot, getBulkPlayerHands } from '@sim/bulk/utils';
import type { Player } from '@sim/player/player';
import type { EquippedItem } from '@sim/proto/equipped_item';
import { bulkState } from '@sim/settings/bulk_settings';
import { Emitter } from '@sim/state/events';

import { addBulkItem, updateBulkItem } from './items';
import { pickerEntryAt } from './picker_groups';

/**
 * The selector modal's seam for a batch entry. The item is read out of the group each time, so a
 * modal left open on an entry that has just been replaced shows the replacement.
 */
export const createBulkGearData = (player: Player<any>, bulkSlot: BulkSimItemSlot, index: number): GearData => {
	const changeEvent = new Emitter<void>();
	return {
		equipItem: (newItem: EquippedItem | null) => {
			if (!newItem) return;
			updateBulkItem(player, index, newItem.asSpec());
			changeEvent.emit();
		},
		getEquippedItem: () => pickerEntryAt(bulkState(player).pickerGroups.get(bulkSlot) ?? [], index)?.item ?? null,
		subscribe: onChange => changeEvent.on(onChange),
		listsItem: bulkGroupListsItem(bulkSlot, getBulkPlayerHands(player)),
	};
};

/**
 * Where the off hand splits, Off Hand lists only the items the main hand cannot hold: a one-hander
 * the off hand slot's list offers too is one of Weapons'. Every other group lists its slots' items whole.
 */
export const bulkGroupListsItem = (bulkSlot: BulkSimItemSlot, hands: BulkHands): GearData['listsItem'] =>
	hands.splitsOffHand && bulkSlot === BulkSimItemSlot.ItemSlotOffHand
		? item => getBulkItemSlot(item, ItemSlot.ItemSlotOffHand, hands) === bulkSlot
		: undefined;

/**
 * The item slots whose lists a group's add picker merges. A paired group offers its first slot,
 * since both rings and both trinkets list the same items. A dual-wielder's weapons offer both hands:
 * the main hand's list leaves out the off-hand-only weapons. Where the off hand splits, those sit in
 * Off Hand, so Weapons offers the main hand alone.
 */
export const bulkGroupItemSlots = (bulkSlot: BulkSimItemSlot, hands: BulkHands): readonly ItemSlot[] => {
	const single = BULK_SIM_ITEM_SLOT_TO_SINGLE_ITEM_SLOT.get(bulkSlot);
	if (single !== undefined) return [single];
	const pair = BULK_SIM_ITEM_SLOT_TO_ITEM_SLOT_PAIRS.get(bulkSlot)!;
	return bulkSlot === BulkSimItemSlot.ItemSlotHandWeapon && !hands.splitsOffHand ? pair : [pair[0]];
};

/**
 * The selector modal's seam for adding to a group: a pick adds the item to the batch instead of
 * replacing anything, so nothing reads as equipped and each pick is one more entry. The spec is the
 * bare id, as the list's batch toggle writes it, so the toggle's in-batch match finds it.
 */
export const createBulkAddGearData = (player: Player<any>, itemSlots: readonly ItemSlot[], listsItem?: GearData['listsItem']): GearData => ({
	equipItem: (newItem: EquippedItem | null) => {
		if (newItem) addBulkItem(player, ItemSpec.create({ id: newItem.id }));
	},
	getEquippedItem: () => null,
	subscribe: () => () => undefined,
	addOnly: true,
	itemSlots,
	listsItem,
});
