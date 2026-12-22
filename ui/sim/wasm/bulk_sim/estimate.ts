import { ceilDiv } from '../../utils/sums';
import { ROUND_BLOCK_ITERATIONS } from '../rounds_constants_auto_gen';
import { BULK_RANKING_MIN_COMPARE_ITERATIONS, BULK_RANKING_RESULT_FLOOR_ITERATIONS, BULK_RANKING_TOP_RESULT_ITERATIONS } from './constants_auto_gen';

// L(n), the most candidates the ranking keeps live at n iterations. Before the first look it is every candidate.
const rankingCeiling = (candidateCount: number, topResults: number, iterations: number): number => {
	const least = topResults + Math.max(topResults, 5);
	if (iterations <= 0) return Math.max(least, candidateCount);
	return Math.max(least, ceilDiv(candidateCount * BULK_RANKING_MIN_COMPARE_ITERATIONS, iterations));
};

/**
 * The iterations a ranking of `candidateCount` candidates is expected to run when it shows `topResults` of them, every lane
 * together: the result floor's worth with only the ceiling dropping, then the shown rows and the baseline to
 * BULK_RANKING_TOP_RESULT_ITERATIONS. The integer formula of estimateBulkSimIterations in sim/core/bulk/estimate.go.
 */
export const estimateBulkSimIterations = (candidateCount: number, topResults: number): number => {
	const shown = Math.min(topResults, candidateCount);
	let iterations = 0;
	for (let n = 0; n < BULK_RANKING_RESULT_FLOOR_ITERATIONS; n += ROUND_BLOCK_ITERATIONS) {
		iterations += (Math.min(candidateCount, rankingCeiling(candidateCount, shown, n)) + 1) * ROUND_BLOCK_ITERATIONS;
	}
	return iterations + (shown + 1) * (BULK_RANKING_TOP_RESULT_ITERATIONS - BULK_RANKING_RESULT_FLOOR_ITERATIONS);
};

/**
 * The iterations a rank_to_baseline run of `candidateCount` candidates is expected to run, every lane together: every
 * candidate and the baseline to the result floor, and the baseline on to BULK_RANKING_TOP_RESULT_ITERATIONS. The formula
 * of estimateRankToBaselineIterations in sim/core/bulk/estimate.go.
 */
export const estimateRankToBaselineIterations = (candidateCount: number): number =>
	candidateCount * BULK_RANKING_RESULT_FLOOR_ITERATIONS + BULK_RANKING_TOP_RESULT_ITERATIONS;
