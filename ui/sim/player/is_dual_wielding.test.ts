import { ItemSlot } from '@generated/proto/common';
import { describe, expect, it } from 'vitest';

import { Player } from './player';

const isDualWielding = (offHand: { weaponSpeed: number } | null) =>
	Player.prototype.isDualWielding.call({
		getGear: () => ({ getEquippedItem: (slot: ItemSlot) => (slot === ItemSlot.ItemSlotOffHand && offHand ? { item: offHand } : null) }),
	} as unknown as Player<any>);

describe('isDualWielding', () => {
	it.each([
		['a weapon', true, { weaponSpeed: 1.8 }],
		['a shield or a held item, which has no speed', false, { weaponSpeed: 0 }],
		['nothing', false, null],
	])('with %s in the off hand is %s', (_name, expected, offHand) => {
		expect(isDualWielding(offHand)).toBe(expected);
	});
});
