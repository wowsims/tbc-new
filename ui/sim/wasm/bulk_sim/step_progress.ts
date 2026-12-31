import { BulkRankingStep, ProgressMetrics } from '@generated/proto/api';

import { WorkerProgressCallback } from '../../workers/worker_pool';

// Throttled to the same 100ms window the Go backend uses (bulk.BulkSimProgressThrottle): unthrottled per-candidate
// emits each allocate a ProgressMetrics and force a DOM rerender. A report that completes the step always emits.
const BULK_SIM_PROGRESS_THROTTLE_MS = 100;

/** The progress of a pre-pass that runs before the ranking opens, the gem optimizer's or the stat constraint check's. */
export const makeBulkSimStepProgressEmitter = (
	onProgress: WorkerProgressCallback,
	rankingStep: BulkRankingStep,
	totalSims: number,
	totalIterations: number,
) => {
	let lastEmitAt = 0;
	return {
		report: (completedSims: number, completedIterations: number) => {
			const now = performance.now();
			if (completedSims < totalSims && now - lastEmitAt < BULK_SIM_PROGRESS_THROTTLE_MS) return;
			lastEmitAt = now;
			onProgress(ProgressMetrics.create({ rankingStep, completedSims, totalSims, completedIterations, totalIterations }));
		},
	};
};
