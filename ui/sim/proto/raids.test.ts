import { RaidFilterOption } from '@generated/proto/ui';
import { describe, expect, it } from 'vitest';

import { hiddenRaidZoneIdsOf, isRaidZone } from './raids';

const ALL_RAIDS = [1, 2, 3, 4, 5, 6, 7, 8, 9] as RaidFilterOption[];

describe('hiddenRaidZoneIdsOf', () => {
	it('hides the raids an old filter list leaves out', () => {
		const listed = ALL_RAIDS.filter(raid => raid !== RaidFilterOption.RaidKara && raid !== RaidFilterOption.RaidSWP);
		expect(hiddenRaidZoneIdsOf(listed)).toEqual([3457, 4075]);
	});

	it('hides none for an empty or a full list', () => {
		expect(hiddenRaidZoneIdsOf([])).toEqual([]);
		expect(hiddenRaidZoneIdsOf(ALL_RAIDS)).toEqual([]);
	});
});

describe('isRaidZone', () => {
	it('tells a raid from a dungeon', () => {
		expect(isRaidZone(3457)).toBe(true);
		expect(isRaidZone(3562)).toBe(false);
	});
});
