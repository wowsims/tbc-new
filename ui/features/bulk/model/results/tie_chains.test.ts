import { DistributionMetrics } from '@generated/proto/api';
import { TopGearResult } from '@sim/bulk/types';
import { describe, expect, it } from 'vitest';

import { buildTieChains } from './tie_chains';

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
		const candidate = result(1010, 500, { pairedErrorToBaseline: 1 });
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

	it('ties the baseline with a tie group it sits inside, and at its edge by the paired error to the first row', () => {
		// The paired errors against the baseline alone separate it from both rows.
		const rows = (lowerGroup: number) => {
			const baseline = result(1005, 500);
			const upper = result(1010, 500, { pairedErrorToBaseline: 1, tieGroup: 1 });
			const lower = result(1000, 500, { pairedErrorToBaseline: 1, tieGroup: lowerGroup });
			return shape(buildTieChains([upper, baseline, lower], baseline, 100));
		};
		expect(rows(1)).toEqual([[1010, 1005, 1000]]);
		expect(rows(2)).toEqual([[1010], [1005], [1000]]);

		// Below the group's last row the baseline joins when it ties with the group's first row, 10 apart.
		const edge = (pairedErrorToBaseline: number) => {
			const baseline = result(1000, 1);
			const first = result(1010, 1, { pairedErrorToBaseline, tieGroup: 1 });
			const second = result(1005, 1, { pairedErrorToBaseline: 100, tieGroup: 1 });
			return shape(buildTieChains([first, second, baseline], baseline, 100));
		};
		expect(edge(10)).toEqual([[1010, 1005, 1000]]);
		expect(edge(1)).toEqual([[1010, 1005], [1000]]);
	});

	it('splits a tie group under a baseline above it that ties with its first row alone, the box the baseline heads', () => {
		const baseline = result(1015, 1);
		const first = result(1010, 1, { pairedErrorToBaseline: 10, tieGroup: 1 });
		const second = result(1005, 1, { pairedErrorToBaseline: 1, tieGroup: 1 });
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

	it('is empty for no results', () => {
		expect(buildTieChains([], null, 100)).toEqual([]);
	});
});
