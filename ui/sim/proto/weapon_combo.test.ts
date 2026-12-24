import { HandType, ItemSlot, ItemType } from '@generated/proto/common';
import { UIItem as Item } from '@generated/proto/ui';
import { describe, expect, it } from 'vitest';

import { EquippedItem } from './equipped_item';
import { Gear, ItemSwapGear } from './gear';

const { ItemSlotMainHand: mainHand, ItemSlotOffHand: offHand } = ItemSlot;
const weapon = (id: number, handType: HandType) => new EquippedItem({ item: Item.create({ id, type: ItemType.ItemTypeWeapon, handType }) });
const staff = weapon(1, HandType.HandTypeTwoHand);
const sword = weapon(2, HandType.HandTypeOneHand);
const mace = weapon(3, HandType.HandTypeOneHand);

describe.each([
	['worn gear', new Gear({})],
	['item swap gear', new ItemSwapGear({})],
])('the weapons of %s', (_, empty) => {
	const ids = (gear: Gear | ItemSwapGear) => [mainHand, offHand].map(slot => gear.getEquippedItem(slot)?.id);

	// The item swap's Swap button writes the main hand, then the off hand.
	it('keep a two-hander when the off hand is emptied after it', () => {
		const swords = empty.withEquippedItem(mainHand, sword).withEquippedItem(offHand, mace);
		expect(ids(swords.withEquippedItem(mainHand, staff).withEquippedItem(offHand, null))).toEqual([1, undefined]);
	});

	it('are a two-hander or one for each hand', () => {
		const twoHander = empty.withEquippedItem(mainHand, sword).withEquippedItem(offHand, mace).withEquippedItem(mainHand, staff);
		expect(ids(twoHander)).toEqual([1, undefined]);
		expect(ids(twoHander.withEquippedItem(offHand, mace))).toEqual([undefined, 3]);
		expect(ids(twoHander.withEquippedItem(mainHand, sword).withEquippedItem(offHand, mace))).toEqual([2, 3]);
	});
});
