import type { BulkSlice } from '@sim/state/sim_store';
import { estimateBulkSimIterations, estimateRankToBaselineIterations } from '@sim/wasm/bulk_sim/estimate';

import type { BulkBuildsCount } from './builds/builds';
import type { TooManyCandidates } from './builds/gear_setups';
import { bulkCombinationsLimit, bulkIterationsLimit } from './run/limits';

/**
 * The run button's limits. The iterations gate needs power tools, which hold the Top results control that lowers it.
 * Without them Gear and Drops gate on the combinations limit alone, and past the iterations limit the run card only warns.
 */
export const bulkRunLimits = (isNative: boolean | undefined, powerTools: boolean): { combinations: number; iterations: number } => ({
	combinations: bulkCombinationsLimit(isNative),
	iterations: powerTools ? bulkIterationsLimit(isNative) : Number.POSITIVE_INFINITY,
});

/** The Gear run's minimum iterations at its top results (0 for All), or 0 while the count reports an error. */
export const bulkGearIterations = (slice: BulkSlice, topResults: number): number =>
	slice.combinationsError ? 0 : estimateBulkSimIterations(slice.combinations, topResults || slice.combinations);

/**
 * `iterations` is the run's estimate (`bulkGearIterations`, `bulkDropsIterations`). `minCombinations` is 2 for Gear, whose
 * count includes the current gear, and 1 for Drops, whose count leaves it out.
 */
export const canRunBatch = (slice: BulkSlice, combinationsLimit: number, iterationsLimit: number, iterations: number, minCombinations = 2): boolean =>
	!slice.combinationsPending &&
	!slice.isRunning &&
	slice.combinations >= minCombinations &&
	slice.combinations <= combinationsLimit &&
	iterations <= iterationsLimit;

// The requests run one at a time, so the iterations limit is per request.
export const canRunBuildsBatch = (isRunning: boolean, count: BulkBuildsCount, combinationsLimit: number, iterationsLimit: number): boolean =>
	!isRunning && count.builds > 1 && count.largestRequestCandidates <= combinationsLimit && count.largestRequestIterations <= iterationsLimit;

/**
 * Whether a Builds request with this many candidates is over a limit at every Top results. One shown row takes the fewest
 * iterations, so what is over at 1 never passes `canRunBuildsBatch`.
 */
export const bulkTooManyCandidates = (isNative: boolean | undefined): TooManyCandidates => {
	const { combinations, iterations } = bulkRunLimits(isNative, true);
	return candidates => candidates > combinations || estimateBulkSimIterations(candidates, 1) > iterations;
};

/**
 * Whether the count request's number is still to come: one in flight, or the sim not ready, before which none is sent
 * and the Drops selection cannot be read.
 */
export const bulkCountPending = (slice: Pick<BulkSlice, 'combinationsPending'>, ready: boolean): boolean => slice.combinationsPending || !ready;

/** Every candidate of the Drops selection, the ones the cache holds too. `combinations` counts the uncached ones. */
export const bulkDropsCandidates = (slice: Pick<BulkSlice, 'combinations' | 'dropsCached'>): number => slice.combinations + slice.dropsCached;

/**
 * The Drops run's estimated iterations, which ranks every candidate against the baseline. It counts the candidates the
 * cache holds too, so the estimate stays the same after a run. It is 0 while the count reports an error.
 */
export const bulkDropsIterations = (slice: BulkSlice): number => (slice.combinationsError ? 0 : estimateRankToBaselineIterations(bulkDropsCandidates(slice)));

// One uncached candidate is enough to run, and none while the cache holds a row. Every selected item worn counts 0.
export const canRunDropsBatch = (slice: BulkSlice, selected: number, combinationsLimit: number, iterationsLimit: number): boolean =>
	selected > 0 &&
	!slice.combinationsError &&
	canRunBatch(slice, combinationsLimit, iterationsLimit, bulkDropsIterations(slice), slice.dropsCached > 0 ? 0 : 1);
