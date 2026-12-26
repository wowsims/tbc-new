import { EquipmentSpec, ItemSlot, ItemSpec } from '@generated/proto/common';
import { describe, expect, it } from 'vitest';

import type { Gear } from '../proto/gear';
import { rowsBesideBaseline } from './utils';

// The filter reads a row's gear spec alone.
const gearOf = (chestGems: number[], chestId = 100): Gear => {
	const items = Array.from({ length: ItemSlot.ItemSlotChest + 1 }, () => ItemSpec.create());
	items[ItemSlot.ItemSlotChest] = ItemSpec.create({ id: chestId, gems: chestGems });
	const spec = EquipmentSpec.create({ items });
	return { asSpec: () => spec } as Gear;
};

describe('rowsBesideBaseline', () => {
	const baseGear = gearOf([1]);
	const regemmed = { gear: gearOf([2]), name: 'the equipped items with other gems' };
	const otherChest = { gear: gearOf([1], 101), name: 'another chest' };
	const sameGear = { gear: gearOf([1]), name: 'the baseline gear' };

	it('drops the rows in the equipped items whatever their gems without the gem optimizer', () => {
		expect(rowsBesideBaseline([regemmed, otherChest, sameGear], baseGear, false)).toEqual([otherChest]);
	});

	it('keeps the equipped items with other gems with the gem optimizer, a gear set of their own', () => {
		expect(rowsBesideBaseline([regemmed, otherChest, sameGear], baseGear, true)).toEqual([regemmed, otherChest]);
	});
});
