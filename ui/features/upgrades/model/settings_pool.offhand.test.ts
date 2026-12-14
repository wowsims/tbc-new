import { describe, expect, it, vi } from 'vitest';

import { testItem } from '../testing/db_pool';
import { EMERALD_RIPPER_ONE_HANDER, NEXUS_KEY_TWO_HANDER, OFF_HAND_ONLY, OFFHAND_POOL, weapon } from '../testing/ui_offhand_pool';
import { eligibleCount } from './settings_pool';

vi.mock('@sim/proto/database', () => ({
	Database: { getSync: () => ({ getItemById: (id: number) => (id === RIFTMAKER_WITHOUT_HAND_TYPE ? { ...testItem(id)!, handType: 0 } : testItem(id)) }) },
}));

const RIFTMAKER_WITHOUT_HAND_TYPE = 29182;

describe('eligibleCount and the worn main hand', () => {
	it('leaves out the off-hand-only items and the one-hander while a two-hander is worn, as a run does', () => {
		expect(eligibleCount(OFFHAND_POOL, 3, { spec: 'mage', wornMainHandId: NEXUS_KEY_TWO_HANDER })).toBe(OFFHAND_POOL.length - OFF_HAND_ONLY.length - 1);
	});

	it('keeps a weapon with no hand type beside a two-hander', () => {
		const pool = [...OFFHAND_POOL, weapon(RIFTMAKER_WITHOUT_HAND_TYPE)];
		expect(eligibleCount(pool, 3, { spec: 'mage', wornMainHandId: NEXUS_KEY_TWO_HANDER })).toBe(pool.length - OFF_HAND_ONLY.length - 1);
	});

	it('counts them beside a one-hander or an empty main hand', () => {
		expect(eligibleCount(OFFHAND_POOL, 3, { spec: 'mage', wornMainHandId: EMERALD_RIPPER_ONE_HANDER })).toBe(OFFHAND_POOL.length);
		expect(eligibleCount(OFFHAND_POOL, 3, { spec: 'mage', wornMainHandId: undefined })).toBe(OFFHAND_POOL.length);
	});
});
