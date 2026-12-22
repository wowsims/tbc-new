import type { TopGearResult } from '@sim/bulk/types';
import { stDevToConf95, zTest } from '@sim/utils/math';
import { ROUND_Z95 } from '@sim/wasm/rounds_constants_auto_gen';

/** A row's own iteration count, or `fallback` for a result that carries none. */
export const rowIterations = (result: TopGearResult, fallback: number): number => result.dpsMetrics.aggregatorData?.n || fallback;

/** The 95% confidence interval of a row's own mean, at its own iteration count. */
export const rowConf95 = (row: TopGearResult, iterations: number): number => stDevToConf95(row.dpsMetrics.stdev, rowIterations(row, iterations));

/** The 95% margin of a row's paired difference to the baseline, or 0 on a row with no paired error. */
export const pairedMargin95 = (row: TopGearResult): number => ROUND_Z95 * (row.pairedErrorToBaseline ?? 0);

/** The unpaired two-sample z-test on two rows' means, each at its own iteration count. */
export const rowsZTest = (a: TopGearResult, b: TopGearResult, iterations: number): { z: number; isDiff: boolean } =>
	zTest(rowIterations(a, iterations), a.dpsMetrics.avg, a.dpsMetrics.stdev, rowIterations(b, iterations), b.dpsMetrics.avg, b.dpsMetrics.stdev);

/** A paired error > 0 and a paired difference other than 0: a decoded response holds 0 for a difference the backend never set. */
export const hasPairedDiffToBaseline = (row: TopGearResult): row is TopGearResult & { pairedErrorToBaseline: number; pairedDiffToBaseline: number } =>
	!!row.pairedErrorToBaseline && !!row.pairedDiffToBaseline;

/**
 * A row other than the baseline whose paired error to it is 0, at another iteration count than the baseline's: its
 * paired difference has no spread, as when it sims as the baseline does in every iteration both ran, so it reads as
 * level with the baseline, whatever the means over their own counts read. A row that never paired with the baseline,
 * such as a Builds row of another request, carries no paired error and is not one.
 */
export const simsAsBaseline = (row: TopGearResult, baseline: TopGearResult): boolean =>
	row !== baseline && row.pairedErrorToBaseline === 0 && row.dpsMetrics.aggregatorData?.n !== baseline.dpsMetrics.aggregatorData?.n;

/** How far a row sits from the baseline in errors, and whether that tells them apart. A paired row reads its own paired
 * difference, which a cached row keeps from the run that stored it, and never the shown baseline's mean. */
export const baselineSignificance = (row: TopGearResult, baseline: TopGearResult, iterations: number): { z: number; isDiff: boolean } => {
	if (hasPairedDiffToBaseline(row)) {
		const gap = Math.abs(row.pairedDiffToBaseline);
		return { z: gap / row.pairedErrorToBaseline, isDiff: gap > pairedMargin95(row) };
	}
	if (simsAsBaseline(row, baseline)) return { z: 0, isDiff: false };
	return rowsZTest(row, baseline, iterations);
};

/** Whether `baselineSignificance` cannot tell the row apart from the baseline. */
export const isTiedWithBaseline = (row: TopGearResult, baseline: TopGearResult, iterations: number): boolean =>
	!baselineSignificance(row, baseline, iterations).isDiff;

/**
 * Whether two rows cannot be told apart, which decides where the results table draws a "tied" box.
 *
 * A pair with the baseline ties by `isTiedWithBaseline`, the rule that decides a delta's colour and a Drops upgrade. Two
 * other rows that both carry the backend's tie group tie when the groups match. Any other pair falls back to an
 * unpaired two-sample z-test on the two means.
 */
export const rowsTied = (first: TopGearResult, row: TopGearResult, baseline: TopGearResult | null, iterations: number): boolean => {
	if (baseline && (first === baseline || row === baseline)) return isTiedWithBaseline(first === baseline ? row : first, baseline, iterations);
	if (first.tieGroup && row.tieGroup) return first.tieGroup === row.tieGroup;
	return !rowsZTest(first, row, iterations).isDiff;
};

/**
 * The results split into runs of rows that cannot be told apart from each run's first row. A row joins a run only
 * while it ties with that first row, so two neighbours across a run's edge can still tie with each other, and a row
 * that heads a run, the baseline above a tie group for one, can split that group. The baseline never shares a run with
 * a row it is told apart from, so it splits a tie group whose rows it sits between and differs from.
 */
export const buildTieChains = <T extends TopGearResult>(results: readonly T[], baseline: T | null, iterations: number): T[][] => {
	const chains: T[][] = [];
	const apart = (a: T, b: T) => !!baseline && (a === baseline || b === baseline) && !rowsTied(a, b, baseline, iterations);
	results.forEach(result => {
		const chain = chains.at(-1);
		if (chain && rowsTied(chain[0], result, baseline, iterations) && !chain.some(row => apart(row, result))) {
			chain.push(result);
		} else {
			chains.push([result]);
		}
	});
	return chains;
};
