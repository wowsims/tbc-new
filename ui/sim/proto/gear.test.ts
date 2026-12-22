import { ItemSlot, ItemType } from '@generated/proto/common';
import { UIEnchant as Enchant, UIItem as Item } from '@generated/proto/ui';
import { describe, expect, it } from 'vitest';

import { EquippedItem } from './equipped_item';
import { Gear } from './gear';

const ring = (id: number) =>
	new EquippedItem({
		item: Item.create({ id, type: ItemType.ItemTypeFinger, limitCategory: 1 }),
		enchant: Enchant.create({ effectId: 2929, type: ItemType.ItemTypeFinger }),
	});

describe('Gear.withoutEnchanting', () => {
	it('drops the ring enchants and keeps both rings of one limit category', () => {
		const gear = new Gear({ [ItemSlot.ItemSlotFinger1]: ring(1), [ItemSlot.ItemSlotFinger2]: ring(2) }).withoutEnchanting();
		const rings = [ItemSlot.ItemSlotFinger1, ItemSlot.ItemSlotFinger2].map(slot => gear.getEquippedItem(slot));
		expect(rings.map(item => [item?.id, item?.enchant])).toEqual([
			[1, null],
			[2, null],
		]);
	});

	it('returns the same gear when no ring is enchanted', () => {
		const gear = new Gear({});
		expect(gear.withoutEnchanting()).toBe(gear);
	});
});
