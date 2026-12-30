import { PrecisionMetric } from '@generated/proto/api';
import type { TopGearResult } from '@sim/bulk/types';

import { baselineSignificance, hasPairedDiffToBaseline, pairedMargin95, rowConf95, simsAsBaseline } from './tie_chains';

/** A gain in percent of the baseline's value, signed as the gain, 0 over a baseline of 0. */
export const gainPct = (gain: number, baseline: number): number => (baseline ? (gain / Math.abs(baseline)) * 100 : 0);

/** DTPS and TMI rank the lowest mean first, as lowerFirst in sim/core/bulk/ranking.go. */
export const lowerIsBetter = (metric: PrecisionMetric): boolean =>
	metric === PrecisionMetric.PrecisionMetricDtps || metric === PrecisionMetric.PrecisionMetricTmi;

/**
 * How far a difference to the baseline puts a row ahead of it in the metric's order, as lead in sim/core/bulk/ranking.go:
 * the difference, negated for a metric that ranks the lowest mean first. Every order and upgrade test reads it, and every
 * shown difference stays the row minus the baseline.
 */
export const metricLead = (diff: number, metric: PrecisionMetric): number => (lowerIsBetter(metric) ? -diff : diff);

/**
 * The ranked metric over the baseline's. On a row with a paired difference it is that difference, which may come from a
 * run the cache stored or end at another count than the baseline's, so the averages never decide it. It is 0 on a row
 * that sims as the baseline, and the gap between the averages on any other row.
 */
export const baselineGap = (row: TopGearResult, baseline: TopGearResult): number => {
	if (hasPairedDiffToBaseline(row)) return row.pairedDiffToBaseline;
	return simsAsBaseline(row, baseline) ? 0 : row.dpsMetrics.avg - baseline.dpsMetrics.avg;
};

/** Largest `metricLead` of `baselineGap` first. Equal gains keep their order. */
export const byGain = <T extends TopGearResult>(rows: readonly T[], baseline: TopGearResult, metric: PrecisionMetric): T[] =>
	[...rows].sort((a, b) => metricLead(baselineGap(b, baseline), metric) - metricLead(baselineGap(a, baseline), metric));

export interface BulkRowMetrics {
	avg: number;
	/** The 95% margin of `avg`. Zero leaves it out. */
	plusMinus: number;
	/** The row's value over the baseline's. */
	diff: number;
	/** Whether `diff` tells the row apart from the baseline, and by how many errors. */
	significance: { z: number; isDiff: boolean };
}

/**
 * What a result row shows against the run's baseline. In every mode the significance is `baselineSignificance`, the
 * paired test where the row carries one, so a delta's colour, a Drops upgrade and the baseline's tie box follow one rule.
 * - Gear and Builds show the row's own mean, ± the unpaired error of that mean, and the gap between the means.
 * - Drops shows a row paired with the baseline, or one that sims as it, at the baseline's value plus `baselineGap`, ± its
 *   paired error at 95%, so it reads its paired gain at whatever count it ended on. Any other Drops row shows its own
 *   mean and ±. The diff is `baselineGap`.
 */
export const bulkRowMetrics = (
	row: TopGearResult,
	{ originalGearResults: baseline, iterations }: { originalGearResults: TopGearResult; iterations: number },
	{ drops = false }: { drops?: boolean } = {},
): BulkRowMetrics => {
	const significance = baselineSignificance(row, baseline, iterations);
	const own = { avg: row.dpsMetrics.avg, plusMinus: rowConf95(row, iterations) };
	if (!drops) return { ...own, diff: row.dpsMetrics.avg - baseline.dpsMetrics.avg, significance };
	const diff = baselineGap(row, baseline);
	const paired = hasPairedDiffToBaseline(row) || simsAsBaseline(row, baseline);
	return { ...(paired ? { avg: baseline.dpsMetrics.avg + diff, plusMinus: pairedMargin95(row) } : own), diff, significance };
};

const rowInMetric = ({ gear, otherMetrics }: TopGearResult, metric: PrecisionMetric): TopGearResult | null => {
	const other = otherMetrics?.find(result => result.metric === metric);
	if (!other?.distribution) return null;
	const { distribution, pairedErrorToBaseline, pairedDiffToBaseline } = other;
	return { gear, dpsMetrics: distribution, pairedErrorToBaseline, pairedDiffToBaseline };
};

export interface BulkOtherRowMetrics extends BulkRowMetrics {
	metric: PrecisionMetric;
	/** The baseline's value in the metric. */
	baselineAvg: number;
}

/**
 * `bulkRowMetrics` in each of `metrics`, none of them the ranked one. It leaves out a metric the row or the baseline does
 * not hold, and one the baseline reads 0 in, such as the DTPS of a tank nothing hits.
 */
export const otherRowMetrics = (
	row: TopGearResult,
	{ originalGearResults, iterations }: { originalGearResults: TopGearResult; iterations: number },
	metrics: readonly PrecisionMetric[],
	options: { drops?: boolean } = {},
): BulkOtherRowMetrics[] =>
	metrics.flatMap(metric => {
		const own = rowInMetric(row, metric);
		const baseline = rowInMetric(originalGearResults, metric);
		if (!own || !baseline?.dpsMetrics.avg) return [];
		return [{ metric, baselineAvg: baseline.dpsMetrics.avg, ...bulkRowMetrics(own, { originalGearResults: baseline, iterations }, options) }];
	});
