import { EquipmentSpec, ItemSlot, ItemSpec } from '@generated/proto/common';
import { describe, expect, it } from 'vitest';

import { getReforgeCacheGearKey, getSuggestGemsCacheGearKey } from './items';

const gear = (wristGem: number, handsGem: number) => {
	const items = Array.from({ length: 17 }, () => ItemSpec.create());
	items[ItemSlot.ItemSlotWrist] = ItemSpec.create({ id: 28174, gems: [wristGem] });
	items[ItemSlot.ItemSlotHands] = ItemSpec.create({ id: 32278, gems: [handsGem] });
	return EquipmentSpec.create({ items });
};

describe('getSuggestGemsCacheGearKey', () => {
	it('tells two orders of the same gems apart, which the shared key does not', () => {
		expect(getReforgeCacheGearKey(gear(24027, 24028))).toBe(getReforgeCacheGearKey(gear(24028, 24027)));
		expect(getSuggestGemsCacheGearKey(gear(24027, 24028))).not.toBe(getSuggestGemsCacheGearKey(gear(24028, 24027)));
		expect(getSuggestGemsCacheGearKey(gear(24027, 24028))).toBe(getSuggestGemsCacheGearKey(gear(24027, 24028)));
	});

	it('tells two rings worn the other way round apart', () => {
		const rings = (first: number, second: number) => {
			const items = Array.from({ length: 17 }, () => ItemSpec.create());
			items[ItemSlot.ItemSlotFinger1] = ItemSpec.create({ id: first, gems: [24027] });
			items[ItemSlot.ItemSlotFinger2] = ItemSpec.create({ id: second, gems: [24028] });
			return EquipmentSpec.create({ items });
		};
		expect(getSuggestGemsCacheGearKey(rings(1, 2))).not.toBe(getSuggestGemsCacheGearKey(rings(2, 1)));
	});
});
