import { type ItemSlot, ItemSpec } from '@generated/proto/common';
import { BULK_SIM_ITEM_SLOT_TO_ITEM_SLOT_PAIRS, ITEM_SLOT_TO_BULK_SIM_ITEM_SLOT } from '@sim/bulk/utils';

// The rings and the trinkets: two slots whose items can change places. The weapons compare hand by hand, since a
// weapon's hand changes its damage.
const getSwappableItemSlotPair = (slot: ItemSlot): [ItemSlot, ItemSlot] | undefined =>
	BULK_SIM_ITEM_SLOT_TO_ITEM_SLOT_PAIRS.get(ITEM_SLOT_TO_BULK_SIM_ITEM_SLOT.get(slot)!);

const itemSpecPairsEqualUnordered = (resultItems: readonly ItemSpec[], originalItems: readonly ItemSpec[], [slot1, slot2]: [ItemSlot, ItemSlot]): boolean =>
	(ItemSpec.equals(resultItems[slot1], originalItems[slot1]) && ItemSpec.equals(resultItems[slot2], originalItems[slot2])) ||
	(ItemSpec.equals(resultItems[slot1], originalItems[slot2]) && ItemSpec.equals(resultItems[slot2], originalItems[slot1]));

// A slot is unchanged when its item is the one worn there, or when its pair's two items only changed places.
export const itemSlotUnchanged = (items: readonly ItemSpec[], worn: readonly ItemSpec[], slot: ItemSlot): boolean => {
	const pair = getSwappableItemSlotPair(slot);
	return ItemSpec.equals(items[slot], worn[slot]) || (pair !== undefined && itemSpecPairsEqualUnordered(items, worn, pair));
};
