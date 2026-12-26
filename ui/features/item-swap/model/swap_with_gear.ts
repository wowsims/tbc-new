import { type ConsumesSpec, ItemSlot, Spec } from '@generated/proto/common';
import type { Player } from '@sim/player/player';
import { batch } from '@sim/state/batch';

const IMBUE_FIELDS: Partial<Record<ItemSlot, ['mhImbueId' | 'ohImbueId', 'swapMhImbueId' | 'swapOhImbueId']>> = {
	[ItemSlot.ItemSlotMainHand]: ['mhImbueId', 'swapMhImbueId'],
	[ItemSlot.ItemSlotOffHand]: ['ohImbueId', 'swapOhImbueId'],
};

/** Exchanges the shaman's own imbues of the worn and the swap weapons in `itemSlots`. */
const swapShamanImbues = (player: Player<Spec.SpecEnhancementShaman>, itemSlots: ReadonlyArray<ItemSlot>) => {
	const options = player.getSpecOptions();
	const { classOptions } = options;
	if (classOptions && itemSlots.includes(ItemSlot.ItemSlotMainHand)) {
		[classOptions.imbueMh, classOptions.imbueMhSwap] = [classOptions.imbueMhSwap, classOptions.imbueMh];
	}
	if (itemSlots.includes(ItemSlot.ItemSlotOffHand)) {
		[options.imbueOh, options.imbueOhSwap] = [options.imbueOhSwap, options.imbueOh];
	}
	player.setSpecOptions(options);
};

/** Exchanges the equipped item and the swap item in each of `itemSlots`, with a weapon's imbues, in one batch so the writes land as a single notification. */
export const swapWithGear = <SpecType extends Spec>(player: Player<SpecType>, itemSlots: ReadonlyArray<ItemSlot>): void => {
	let newGear = player.getGear();
	let newSwapGear = player.itemSwapSettings.getGear();
	const newConsumes: ConsumesSpec = player.getConsumes();

	for (const slot of itemSlots) {
		const gearItem = player.getGear().getEquippedItem(slot);
		const swapItem = player.itemSwapSettings.getGear().getEquippedItem(slot);
		// The sim swaps the items with their gems, whatever the other slots hold.
		newGear = newGear.withEquippedItem(slot, swapItem, true);
		newSwapGear = newSwapGear.withEquippedItem(slot, gearItem, true);
		const imbueFields = IMBUE_FIELDS[slot];
		if (imbueFields) {
			const [field, swapField] = imbueFields;
			[newConsumes[field], newConsumes[swapField]] = [newConsumes[swapField], newConsumes[field]];
		}
	}

	batch(() => {
		player.setGear(newGear);
		player.itemSwapSettings.setGear(newSwapGear);
		player.setConsumes(newConsumes);
		if (player.isSpec(Spec.SpecEnhancementShaman)) swapShamanImbues(player, itemSlots);
	});
};
