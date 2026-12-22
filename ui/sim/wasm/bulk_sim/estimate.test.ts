import { describe, expect, it } from 'vitest';

import { BULK_RANKING_TOP_RESULT_ITERATIONS } from './constants_auto_gen';
import { estimateBulkSimIterations, estimateRankToBaselineIterations } from './estimate';

describe('estimateBulkSimIterations', () => {
	it('gives the three values sim/core/bulk pins', () => {
		expect(estimateBulkSimIterations(1000, 5)).toBe(438_100);
		expect(estimateBulkSimIterations(60, 60)).toBe(610_000);
		expect(estimateBulkSimIterations(100, 5)).toBe(93_600);
	});

	it('shows no more rows than there are candidates', () => {
		expect(estimateBulkSimIterations(3, 5)).toBe(estimateBulkSimIterations(3, 3));
	});

	it('runs a lone baseline to the shown iterations', () => {
		expect(estimateBulkSimIterations(0, 5)).toBe(BULK_RANKING_TOP_RESULT_ITERATIONS);
	});
});

describe('estimateRankToBaselineIterations', () => {
	it('gives the value sim/core/bulk pins', () => {
		expect(estimateRankToBaselineIterations(60)).toBe(70_000);
	});
});
