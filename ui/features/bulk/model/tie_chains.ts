import type { TopGearResult } from '@sim/bulk/types';
import { zTest } from '@sim/utils/math';
import { ROUND_Z95 } from '@sim/wasm/rounds_constants_auto_gen';

/** A row's own iteration count, or `fallback` for a result that carries none. */
export const rowIterations = (result: TopGearResult, fallback: number): number => result.dpsMetrics.aggregatorData?.n || fallback;

/**
 * Whether a row ties with the first row of its chain, which decides where the results table draws a "tied" box.
 *
 * Two rows that both carry the backend's tie group tie when the groups match. Against the baseline the backend returns
 * a *paired* error, the error of the difference between two runs that shared their random seeds, which the Z95 test
 * reads. Anywhere else, or where the backend returned no paired error, this falls back to an unpaired two-sample z-test
 * on the two means.
 */
const pairTied = (first: TopGearResult, row: TopGearResult, baseline: TopGearResult | null, iterations: number): boolean => {
	let pairedError: number | undefined;
	if (first === baseline) {
		pairedError = row.pairedErrorToBaseline;
	} else if (row === baseline) {
		pairedError = first.pairedErrorToBaseline;
	} else if (first.tieGroup && row.tieGroup) {
		return first.tieGroup === row.tieGroup;
	}
	if (pairedError) {
		return Math.abs(first.dpsMetrics.avg - row.dpsMetrics.avg) <= ROUND_Z95 * pairedError;
	}
	return !zTest(
		rowIterations(first, iterations),
		first.dpsMetrics.avg,
		first.dpsMetrics.stdev,
		rowIterations(row, iterations),
		row.dpsMetrics.avg,
		row.dpsMetrics.stdev,
	).isDiff;
};

/**
 * Whether the row at `index` is the baseline and the first row below it with a tie group shares the chain's first row's
 * group. Its mean lies between two rows the backend tied, so it ties with the first row too.
 */
const baselineInsideTie = (results: readonly TopGearResult[], index: number, first: TopGearResult, baseline: TopGearResult | null): boolean =>
	!!baseline && results[index] === baseline && !!first.tieGroup && results.slice(index + 1).find(row => row.tieGroup)?.tieGroup === first.tieGroup;

/**
 * The results split into runs of rows that cannot be told apart from each run's first row. A row joins a run only
 * while it ties with that first row, so two neighbours across a run's edge can still tie with each other, and a row
 * that heads a run, the baseline above a tie group for one, can split that group.
 */
export const buildTieChains = <T extends TopGearResult>(results: readonly T[], baseline: T | null, iterations: number): T[][] => {
	const chains: T[][] = [];
	results.forEach((result, index) => {
		const chain = chains.at(-1);
		if (chain && (baselineInsideTie(results, index, chain[0], baseline) || pairTied(chain[0], result, baseline, iterations))) {
			chain.push(result);
		} else {
			chains.push([result]);
		}
	});
	return chains;
};
