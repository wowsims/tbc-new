import { describe, expect, it } from 'vitest';

import { applyScreenRule, pairedSe } from './set-screen';

describe('pairedSe', () => {
	it('pairedSe is sd(a_i − b_i)/√N on values that spread', async () => {
		expect(pairedSe([10, 12, 14, 20], [9, 10, 13, 16], 4)).toBeCloseTo(Math.SQRT2 / 2, 12);
		expect(pairedSe([100, 200, 300], [90, 190, 290], 3)).toBe(0);
		expect(pairedSe([1, 2, 3], [1, 2], 3)).toBeUndefined();
		expect(pairedSe([1], [2], 1)).toBeUndefined();
		expect(pairedSe(undefined, [1, 2], 2)).toBeUndefined();
	});
});

describe('applyScreenRule', () => {
	it('the rule keeps and drops sets in order, ties included', async () => {
		const verdicts = (
			sets: ReadonlyArray<{
				setId: number;
				pairDps?: number;
				measure?: number;
			}>,
			sigma: number | undefined,
		) => [...applyScreenRule(sets, sigma).entries()].sort((a, b) => a[0] - b[0]).map(([setId, v]) => [setId, v.kept, v.reason]);

		expect(
			verdicts(
				[
					{ setId: 101, pairDps: 1, measure: 40 },
					{ setId: 103, pairDps: 1, measure: 25 },
					{ setId: 102, pairDps: 1, measure: 25 },
				],
				2,
			),
		).toEqual([
			[101, true, 'top-k'],
			[102, true, 'top-k'],
			[103, true, 'band'],
		]);
		const edge = 10 - 2 * Math.SQRT2;
		expect(
			verdicts(
				[
					{ setId: 201, pairDps: 1, measure: 20 },
					{ setId: 202, pairDps: 1, measure: 10 },
					{ setId: 203, pairDps: 1, measure: edge },
					{ setId: 204, pairDps: 1, measure: edge - 1e-9 },
				],
				2,
			),
		).toEqual([
			[201, true, 'top-k'],
			[202, true, 'top-k'],
			[203, true, 'band'],
			[204, false, 'outside-band'],
		]);
		expect(
			verdicts(
				[
					{ setId: 301, pairDps: 0 },
					{ setId: 302, pairDps: 5 },
					{ setId: 303, pairDps: -1, measure: -5 },
					{ setId: 304, pairDps: 1, measure: -3.5 },
					{ setId: 305, pairDps: 0, measure: 50 },
				],
				2,
			),
		).toEqual([
			[301, false, 'exact-zero'],
			[302, true, 'readings-absent'],
			[303, false, 'below-zero'],
			[304, true, 'top-k'],
			[305, false, 'exact-zero'],
		]);
		const noSigma = [
			{ setId: 401, pairDps: 0, measure: 7 },
			{ setId: 402, pairDps: 3, measure: 10 },
			{ setId: 403, pairDps: -1, measure: -50 },
		];
		const noSigmaVerdicts = [
			[401, false, 'exact-zero'],
			[402, true, 'readings-absent'],
			[403, true, 'readings-absent'],
		];
		expect(verdicts(noSigma, undefined)).toEqual(noSigmaVerdicts);
		expect(verdicts(noSigma, Number.NaN)).toEqual(noSigmaVerdicts);
		expect(verdicts([{ setId: 501, pairDps: 2, measure: 1 }], 2)).toEqual([[501, true, 'top-k']]);
	});
});
