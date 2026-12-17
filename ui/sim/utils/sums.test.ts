import { describe, expect, it } from 'vitest';

import { halfWidth } from './math';
import { halfWidthOf, meanOf, stdevOf } from './sums';

describe('sums', () => {
	// 400 iterations at a mean of 1000 and a spread of 100.
	const sums = { n: 400, sum: 400 * 1000, sumSq: 400 * (100 * 100 + 1000 * 1000) };

	it('reads the mean, spread and 95 % half-width of the sums', () => {
		expect(meanOf(sums)).toBe(1000);
		expect(stdevOf(sums)).toBe(100);
		expect(halfWidthOf(1.96, sums)).toBe(halfWidth(1.96, 100, 400));
		expect(halfWidth(1.96, 100, 400)).toBeCloseTo(9.8);
	});

	it('floors the spread at 0 where the variance falls below it', () => {
		expect(stdevOf({ n: 1, sum: 1, sumSq: 0.5 })).toBe(0);
	});
});
