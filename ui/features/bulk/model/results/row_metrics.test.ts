import { DistributionMetrics } from '@generated/proto/api';
import type { TopGearResult } from '@sim/bulk/types';
import { Gear } from '@sim/proto/gear';
import { ROUND_Z95 } from '@sim/wasm/rounds_constants_auto_gen';
import { describe, expect, it } from 'vitest';

import { baselineGap, bulkRowMetrics, gainPct } from './row_metrics';

const DROPS_CURRENT_DPS = 750;
const DROPS_ITERATIONS = 10_000;
const dropsMetrics = (avg: number, n = DROPS_ITERATIONS) => DistributionMetrics.create({ avg, stdev: 100, aggregatorData: { n, sumSq: 0 } });

const GEAR = new Gear({});
const BASELINE: TopGearResult = { gear: GEAR, dpsMetrics: dropsMetrics(DROPS_CURRENT_DPS) };
const RESULTS = { originalGearResults: BASELINE, iterations: DROPS_ITERATIONS };

// A row paired with the baseline at an error of `error`, its paired difference the gap to the baseline's DPS.
const paired = (avg: number, extra: Partial<TopGearResult> = {}, error = 1): TopGearResult => ({
	gear: GEAR,
	dpsMetrics: dropsMetrics(avg),
	pairedErrorToBaseline: error,
	pairedDiffToBaseline: avg - DROPS_CURRENT_DPS,
	...extra,
});

describe('baselineGap', () => {
	it('takes the paired difference, not the gap between the averages', () => {
		expect(baselineGap(paired(748, { pairedDiffToBaseline: 5 }), BASELINE)).toBe(5);
	});

	it('measures a row with a paired error but no paired difference by the averages', () => {
		// A decoded response holds 0 for a difference the backend never set.
		expect(baselineGap(paired(760, { pairedDiffToBaseline: 0 }), BASELINE)).toBe(10);
	});

	it('levels a row that sims as the baseline, at another count, whatever its average reads', () => {
		expect(baselineGap(paired(753, { dpsMetrics: dropsMetrics(753, 1_000), pairedDiffToBaseline: 0 }, 0), BASELINE)).toBe(0);
	});
});

describe('bulkRowMetrics', () => {
	it('shows a paired Drops row at the baseline’s DPS plus its paired difference, ± its paired error at 95%', () => {
		expect(bulkRowMetrics(paired(749, { pairedDiffToBaseline: 3 }, 2), RESULTS, { drops: true })).toMatchObject({
			avg: 753,
			plusMinus: ROUND_Z95 * 2,
			diff: 3,
		});
	});

	it('shows the baseline and a Drops row with no paired difference at their own mean and ±', () => {
		// 1.96 * 100 / sqrt(2,500), and / sqrt(10,000).
		const unpaired = bulkRowMetrics(paired(760, { dpsMetrics: dropsMetrics(760, 2_500), pairedDiffToBaseline: 0 }), RESULTS, { drops: true });
		const baseline = bulkRowMetrics(BASELINE, RESULTS, { drops: true });
		expect([unpaired.avg, unpaired.diff, baseline.avg, baseline.diff]).toEqual([760, 10, DROPS_CURRENT_DPS, 0]);
		expect(unpaired.plusMinus).toBeCloseTo(ROUND_Z95 * 2);
		expect(baseline.plusMinus).toBeCloseTo(ROUND_Z95);
	});

	it('shows a Gear row at its own mean and ±, with the gap between the means, whatever its paired difference', () => {
		const metrics = bulkRowMetrics(paired(749, { pairedDiffToBaseline: 3 }, 2), RESULTS);
		expect([metrics.avg, metrics.diff]).toEqual([749, -1]);
		expect(metrics.plusMinus).toBeCloseTo(ROUND_Z95);
	});

	it('tests a row against the baseline by its paired error in every mode, and a row with none by the unpaired test', () => {
		// 2 DPS above at a paired error of 0.5 is z = 4. The unpaired test at ±1.41 reads the same 2 DPS as z ≈ 1.41.
		const row = paired(752, {}, 0.5);
		expect(bulkRowMetrics(row, RESULTS).significance).toEqual({ z: 4, isDiff: true });
		expect(bulkRowMetrics(row, RESULTS, { drops: true }).significance).toEqual({ z: 4, isDiff: true });
		const unpaired = bulkRowMetrics({ gear: GEAR, dpsMetrics: dropsMetrics(752) }, RESULTS).significance;
		expect([unpaired.isDiff, unpaired.z]).toEqual([false, expect.closeTo(Math.SQRT2, 3)]);
	});
});

describe('gainPct', () => {
	it('reads a gain in percent of the baseline, and as 0% over a baseline of 0', () => {
		expect([gainPct(15, 750), gainPct(15, 0), gainPct(0, 0)]).toEqual([2, 0, 0]);
	});

	it('keeps the gain’s sign over a negative baseline, as TMI can read', () => {
		expect([gainPct(-5, -50), gainPct(5, -50)]).toEqual([-10, 10]);
	});
});
