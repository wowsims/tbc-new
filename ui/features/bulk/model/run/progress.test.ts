import { BulkRankingStep, type ProgressMetrics } from '@generated/proto/api';
import { describe, expect, it } from 'vitest';

import { candidateGearProgress, simProgress } from './progress';

const metrics = (fields: Partial<ProgressMetrics>) =>
	({
		completedIterations: 0,
		totalIterations: 0,
		projectedIterations: 0,
		completedSims: 0,
		totalSims: 0,
		precisionError: 0,
		precisionTarget: 0,
		settledPairs: 0,
		totalPairs: 0,
		rankingStep: BulkRankingStep.BulkRankingStepUnknown,
		...fields,
	}) as ProgressMetrics;

describe('candidateGearProgress', () => {
	it('reports the stage and title alone until it can be measured', () => {
		expect(candidateGearProgress({ now: 1000 })).toEqual({ stage: 'preparing', title: expect.any(String) });
	});

	it('estimates the time left from the rate so far', () => {
		const progress = candidateGearProgress({ completed: 25, total: 100, startedAt: 0, now: 10_000 });
		// 10s for 25 of 100, so 30s for the remaining 75.
		expect(progress.secondsRemaining).toBe(30);
		expect(progress).toMatchObject({ current: 25, total: 100 });
	});

	it('leaves the estimate off before the first candidate lands, so it cannot divide by zero', () => {
		expect(candidateGearProgress({ completed: 0, total: 100, startedAt: 0, now: 10_000 }).secondsRemaining).toBeUndefined();
	});
});

describe('simProgress', () => {
	it('names the reforge step off the proto', () => {
		const progress = simProgress(
			metrics({ rankingStep: BulkRankingStep.BulkRankingStepReforge, totalIterations: 10, completedIterations: 5 }),
			'title',
			0,
			1000,
			true,
		);
		expect(progress?.stage).toBe('reforging');
	});

	it('fills the bar with the run’s iterations and reads the time left off the projection', () => {
		const progress = simProgress(
			metrics({ rankingStep: BulkRankingStep.BulkRankingStepNarrow, totalIterations: 1000, completedIterations: 400, projectedIterations: 2000 }),
			'title',
			0,
			10_000,
			true,
		);
		expect(progress).toMatchObject({ stage: 'sim', title: 'title', current: 400, total: 1000, iterations: { completed: 400, total: 1000 } });
		// 10s for 400 iterations, so 40s for the 1,600 the projection still expects.
		expect(progress?.secondsRemaining).toBe(40);
	});

	it('reads the time left off the total when the projection is behind it', () => {
		const progress = simProgress(metrics({ totalIterations: 1000, completedIterations: 500, projectedIterations: 0 }), 'title', 0, 10_000, true);
		expect(progress?.secondsRemaining).toBe(10);
	});

	it('carries the ±, then the settled pairs once the ranking counts them', () => {
		const running = simProgress(
			metrics({ totalIterations: 100, completedIterations: 50, precisionError: 0.3, precisionTarget: 0.2 }),
			'title',
			0,
			1000,
			true,
		);
		expect(running?.precision).toEqual(expect.any(String));
		const ordering = simProgress(
			metrics({ totalIterations: 100, completedIterations: 50, precisionError: 0.1, precisionTarget: 0.2, settledPairs: 1, totalPairs: 3 }),
			'title',
			0,
			1000,
			true,
		);
		expect(ordering?.precision).not.toBe(running?.precision);
		expect(simProgress(metrics({ totalIterations: 100, completedIterations: 50 }), 'title', 0, 1000, true)?.precision).toBeUndefined();
	});

	it('carries neither the iterations nor the ± without power tools, but still fills the bar and reads the time left', () => {
		const progress = simProgress(
			metrics({ totalIterations: 1000, completedIterations: 400, precisionError: 0.3, precisionTarget: 0.2 }),
			'title',
			0,
			10_000,
			false,
		);
		expect(progress).toMatchObject({ current: 400, total: 1000, secondsRemaining: 15 });
		expect([progress?.iterations, progress?.precision]).toEqual([undefined, undefined]);
	});

	it('returns null on an unusable estimate, so the last frame stays up', () => {
		expect(simProgress(metrics({ totalIterations: 100, completedIterations: 50 }), 'title', NaN, 1000, true)).toBeNull();
	});
});
