import { DistributionMetrics } from '@generated/proto/api';
import { TopGearResult } from '@sim/bulk/types';
import { ROUND_Z95 } from '@sim/wasm/rounds_constants_auto_gen';
import { describe, expect, it } from 'vitest';

import { buildTieChains, isTiedWithBaseline, pairedMargin95, rowConf95, rowsZTest } from './tie_chains';

const result = (avg: number, stdev: number, overrides: Partial<TopGearResult> = {}): TopGearResult =>
	({ gear: null, dpsMetrics: { avg, stdev } as DistributionMetrics, ...overrides }) as TopGearResult;

const shape = (chains: TopGearResult[][]) => chains.map(chain => chain.map(entry => entry.dpsMetrics.avg));

describe('buildTieChains', () => {
	it('keeps every result, in order, exactly once', () => {
		const results = [result(300, 1), result(200, 1), result(100, 1)];
		expect(shape(buildTieChains(results, null, 100))).toEqual([[300], [200], [100]]);
	});

	it('groups rows the unpaired z-test cannot separate', () => {
		// stdev 500 over 100 iterations is an error of 50 apiece, so a 10 DPS gap is noise and a
		// 1000 DPS gap is not.
		const results = [result(1010, 500), result(1000, 500), result(0, 500)];
		expect(shape(buildTieChains(results, null, 100))).toEqual([[1010, 1000], [0]]);
	});

	it('takes the tighter paired error against the baseline when the backend supplied one', () => {
		// Unpaired, these two are indistinguishable. The paired error of 1 says the difference is real.
		const baseline = result(1000, 500);
		const candidate = result(1010, 500, { pairedErrorToBaseline: 1, pairedDiffToBaseline: 10 });
		expect(shape(buildTieChains([candidate, baseline], baseline, 100))).toEqual([[1010], [1000]]);
	});

	it("ties the backend's rows by their tie group, whatever their gap", () => {
		// Unpaired, a stdev of 1 separates the first pair and a stdev of 500 ties the second.
		const rows = [result(1010, 1, { tieGroup: 1 }), result(1000, 1, { tieGroup: 1 }), result(990, 500, { tieGroup: 2 }), result(980, 500, { tieGroup: 3 })];
		expect(shape(buildTieChains(rows, null, 100))).toEqual([[1010, 1000], [990], [980]]);
	});

	it('keeps a tie group together when a row of it is not shown', () => {
		// Group 1's first row is missing: its second and third rows each tied with it, 10 apart, which the unpaired test separates.
		const rows = [result(1005, 1, { tieGroup: 1 }), result(995, 1, { tieGroup: 1 }), result(990, 1, { tieGroup: 2 })];
		expect(shape(buildTieChains(rows, null, 100))).toEqual([[1005, 995], [990]]);
	});

	it('never boxes the baseline with a row it is told apart from, inside a tie group or at its edge', () => {
		// The paired errors against the baseline separate it from both rows, which share a tie group around it.
		const baseline = result(1005, 500);
		const upper = result(1010, 500, { pairedErrorToBaseline: 1, pairedDiffToBaseline: 5, tieGroup: 1 });
		const lower = result(1000, 500, { pairedErrorToBaseline: 1, pairedDiffToBaseline: -5, tieGroup: 1 });
		expect(shape(buildTieChains([upper, baseline, lower], baseline, 100))).toEqual([[1010], [1005], [1000]]);

		// The baseline ties with the box's wide first row, and the box holds a tight row it is told apart from.
		const current = result(750, 500);
		const wide = result(760, 500, { pairedErrorToBaseline: 10, pairedDiffToBaseline: 10, tieGroup: 1 });
		const tight = result(755, 500, { pairedErrorToBaseline: 1, pairedDiffToBaseline: 5, tieGroup: 1 });
		expect(shape(buildTieChains([wide, tight, current], current, 100))).toEqual([[760, 755], [750]]);

		// Below the group's last row the baseline joins when it ties with every row of the group.
		const edge = (pairedErrorToBaseline: number) => {
			const baseline = result(1000, 1);
			const first = result(1010, 1, { pairedErrorToBaseline, pairedDiffToBaseline: 10, tieGroup: 1 });
			const second = result(1005, 1, { pairedErrorToBaseline: 100, pairedDiffToBaseline: 5, tieGroup: 1 });
			return shape(buildTieChains([first, second, baseline], baseline, 100));
		};
		expect(edge(10)).toEqual([[1010, 1005, 1000]]);
		expect(edge(1)).toEqual([[1010, 1005], [1000]]);
	});

	it('splits a tie group under a baseline above it that ties with its first row alone, the box the baseline heads', () => {
		const baseline = result(1015, 1);
		const first = result(1010, 1, { pairedErrorToBaseline: 10, pairedDiffToBaseline: -5, tieGroup: 1 });
		const second = result(1005, 1, { pairedErrorToBaseline: 1, pairedDiffToBaseline: -10, tieGroup: 1 });
		expect(shape(buildTieChains([baseline, first, second], baseline, 100))).toEqual([[1015, 1010], [1005]]);
	});

	it('tests rows without a tie group against the first row of the chain, not their neighbour', () => {
		// stdev 500 over 100 iterations: 70 DPS apart is noise, 140 is not.
		const results = [result(200, 500), result(130, 500), result(60, 500)];
		expect(shape(buildTieChains(results, null, 100))).toEqual([[200, 130], [60]]);

		// A row of another request between two of the backend's rows of one tie group.
		const mixed = [result(1010, 1, { tieGroup: 1 }), result(1005, 500), result(1000, 1, { tieGroup: 1 })];
		expect(shape(buildTieChains(mixed, null, 100))).toEqual([[1010, 1005, 1000]]);
	});

	it('judges a paired row by its paired difference to the baseline it ran with, not by the two means', () => {
		// The rows' means sit against this run's baseline at 1000. Their paired differences are against the baseline of the run that stored them.
		const baseline = result(1000, 500);
		const closeMeanClearlyBelow = result(1001, 500, { pairedErrorToBaseline: 1, pairedDiffToBaseline: -10 });
		const farMeanLevel = result(980, 500, { pairedErrorToBaseline: 1, pairedDiffToBaseline: -0.5 });
		expect(isTiedWithBaseline(closeMeanClearlyBelow, baseline, 100)).toBe(false);
		expect(isTiedWithBaseline(farMeanLevel, baseline, 100)).toBe(true);
	});

	it('judges a row with a paired error of 0 at the baseline’s count by the means, and one at another count as level with it', () => {
		// 30 DPS at stdev 500 is z ≈ 9.5 at 50,000 iterations each. At 1,000 iterations with a paired error of 0 the row sims
		// as the baseline does in every iteration both ran, so it ties with it however far its mean is.
		const at = (avg: number, n: number) =>
			result(avg, 500, { pairedErrorToBaseline: 0, dpsMetrics: { avg, stdev: 500, aggregatorData: { n, sumSq: 0 } } as DistributionMetrics });
		const baseline = result(1000, 500, { dpsMetrics: { avg: 1000, stdev: 500, aggregatorData: { n: 50000, sumSq: 0 } } as DistributionMetrics });
		expect(isTiedWithBaseline(at(1030, 50000), baseline, 100)).toBe(false);
		expect(isTiedWithBaseline(at(1300, 1000), baseline, 100)).toBe(true);
		expect(shape(buildTieChains([at(1300, 1000), baseline], baseline, 100))).toEqual([[1300, 1000]]);
	});

	it('tests a row that never paired with the baseline, such as a Builds row of another request, by the unpaired test at its own count', () => {
		// 300 DPS at stdev 10 over 1,000 iterations against 50,000 is far past Z95.
		const row = result(1300, 10, { dpsMetrics: { avg: 1300, stdev: 10, aggregatorData: { n: 1000, sumSq: 0 } } as DistributionMetrics });
		const baseline = result(1000, 10, { dpsMetrics: { avg: 1000, stdev: 10, aggregatorData: { n: 50000, sumSq: 0 } } as DistributionMetrics });
		expect(shape(buildTieChains([row, baseline], baseline, 100))).toEqual([[1300], [1000]]);
	});

	it('judges a row with a paired error but no paired difference by the averages', () => {
		// A decoded response holds 0 for a difference the backend never set. 30 DPS at stdev 500 and 50,000 iterations each is z ≈ 9.5.
		const at50k = (avg: number, overrides: Partial<TopGearResult> = {}) =>
			result(avg, 500, { dpsMetrics: { avg, stdev: 500, aggregatorData: { n: 50000, sumSq: 0 } } as DistributionMetrics, ...overrides });
		expect(isTiedWithBaseline(at50k(1030, { pairedErrorToBaseline: 1, pairedDiffToBaseline: 0 }), at50k(1000), 100)).toBe(false);
	});

	it('boxes a row with the baseline by the rule that decides its delta, on a row with a paired error but no paired difference', () => {
		// The averages decide: 5 DPS at stdev 1 over 100 iterations each is far past Z95, though its paired margin of 19.6 covers it.
		const baseline = result(1000, 1);
		const row = result(1005, 1, { pairedErrorToBaseline: 10 });
		expect(isTiedWithBaseline(row, baseline, 100)).toBe(false);
		expect(shape(buildTieChains([row, baseline], baseline, 100))).toEqual([[1005], [1000]]);
	});

	it('reads two rows with no paired error at each row’s own iteration count', () => {
		// 5 DPS at stdev 300: z ≈ 2.4 at 40,000 iterations each, ≈ 1.5 at 40,000 against a cached row's 10,000.
		const at = (avg: number, n: number) => result(avg, 300, { dpsMetrics: { avg, stdev: 300, aggregatorData: { n, sumSq: 0 } } as DistributionMetrics });
		expect(shape(buildTieChains([at(815, 40000), at(810, 10000)], null, 40000))).toEqual([[815, 810]]);
	});

	it('is empty for no results', () => {
		expect(buildTieChains([], null, 100)).toEqual([]);
	});
});

describe('rowConf95', () => {
	it('reads a row’s ± at its own iteration count, or at the run’s for a row that carries none', () => {
		const at2500 = result(800, 100, { dpsMetrics: { avg: 800, stdev: 100, aggregatorData: { n: 2500, sumSq: 0 } } as DistributionMetrics });
		// 1.96 * 100 / sqrt(2,500), and / sqrt(10,000).
		expect(rowConf95(at2500, 10_000)).toBeCloseTo(ROUND_Z95 * 2);
		expect(rowConf95(result(800, 100), 10_000)).toBeCloseTo(ROUND_Z95);
	});
});

describe('pairedMargin95', () => {
	it('is Z95 times the paired error, and 0 on a row with none', () => {
		expect(pairedMargin95(result(800, 100, { pairedErrorToBaseline: 2 }))).toBe(ROUND_Z95 * 2);
		expect(pairedMargin95(result(800, 100))).toBe(0);
	});
});

describe('rowsZTest', () => {
	it('tests the two means each at its own iteration count', () => {
		// 5 DPS at stdev 300: z ≈ 2.4 at 40,000 iterations each, ≈ 1.5 at 40,000 against 10,000.
		const at = (avg: number, n: number) => result(avg, 300, { dpsMetrics: { avg, stdev: 300, aggregatorData: { n, sumSq: 0 } } as DistributionMetrics });
		expect(rowsZTest(at(815, 40000), at(810, 40000), 100).isDiff).toBe(true);
		expect(rowsZTest(at(815, 40000), at(810, 10000), 100).isDiff).toBe(false);
	});

	it('reads two rows at 0 in every iteration, as a non-tank’s TMI, as level at z 0', () => {
		expect(rowsZTest(result(0, 0), result(0, 0), 100)).toEqual({ z: 0, isDiff: false });
	});
});
