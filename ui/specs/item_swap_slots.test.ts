import { ItemSlot } from '@generated/proto/common';
import type { IndividualSimUIConfig } from '@sim/spec_config';
import { expect, it } from 'vitest';

const SPECS = import.meta.glob<Record<string, IndividualSimUIConfig<any>>>('./*/*/spec.ts', { eager: true });
const HANDS = [ItemSlot.ItemSlotMainHand, ItemSlot.ItemSlotOffHand];

// A two-hander empties the off hand, so the Swap button needs both hands to move the weapons whole.
it('lets a spec swap both hands or neither', () => {
	const hands = Object.entries(SPECS).flatMap(([file, exports]) =>
		Object.values(exports).map(({ itemSwapSlots = [] }) => [file, HANDS.filter(hand => itemSwapSlots.includes(hand)).length]),
	);

	expect(hands.length).toBeGreaterThan(0);
	expect(hands.filter(([, count]) => count === 1)).toEqual([]);
});
