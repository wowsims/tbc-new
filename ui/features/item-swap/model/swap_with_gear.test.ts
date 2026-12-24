import { GemColor, HandType, ItemSlot, ItemType } from '@generated/proto/common';
import { UIGem as Gem, UIItem as Item } from '@generated/proto/ui';
import type { Player } from '@sim/player/player';
import { EquippedItem } from '@sim/proto/equipped_item';
import { Gear, ItemSwapGear } from '@sim/proto/gear';
import { expect, it } from 'vitest';

import { swapWithGear } from './swap_with_gear';

const { ItemSlotHead: head, ItemSlotMainHand: mainHand, ItemSlotOffHand: offHand } = ItemSlot;
const uniqueGem = Gem.create({ id: 9, unique: true, color: GemColor.GemColorRed });
const socketed = (id: number, type: ItemType) =>
	new EquippedItem({ item: Item.create({ id, type, handType: HandType.HandTypeOneHand, gemSockets: [GemColor.GemColorRed] }), gems: [uniqueGem] });

const makePlayer = (gear: Gear, swapGear: ItemSwapGear) =>
	({
		getGear: () => gear,
		setGear: (newGear: Gear) => (gear = newGear),
		itemSwapSettings: { getGear: () => swapGear, setGear: (newGear: ItemSwapGear) => (swapGear = newGear) },
	}) as unknown as Player<any>;

const itemsOf = (gear: Gear | ItemSwapGear) => [head, mainHand, offHand].map(slot => [gear.getEquippedItem(slot)?.id, gear.getEquippedItem(slot)?.gems[0]?.id]);

// The sim's own swap leaves the other slots alone too.
it("leaves the gem of a worn item that a swap weapon's unique gem matches, and swaps back to where it was", () => {
	const player = makePlayer(
		new Gear({ [head]: socketed(1, ItemType.ItemTypeHead), [offHand]: socketed(2, ItemType.ItemTypeWeapon).removeAllGems() }),
		new ItemSwapGear({ [mainHand]: socketed(3, ItemType.ItemTypeWeapon) }),
	);
	const sets = () => [itemsOf(player.getGear()), itemsOf(player.itemSwapSettings.getGear())];
	const before = sets();
	const [none, headItem] = [
		[undefined, undefined],
		[1, 9],
	];

	swapWithGear(player, [mainHand, offHand]);
	expect(sets()).toEqual([
		[headItem, [3, 9], none],
		[none, none, [2, undefined]],
	]);

	swapWithGear(player, [mainHand, offHand]);
	expect(sets()).toEqual(before);
});
