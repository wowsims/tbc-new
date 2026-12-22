import { BulkRankingStep, type ProgressMetrics } from '@generated/proto/api';
import { describe, expect, it } from 'vitest';

import { batchSecondsRemaining, candidateGearProgress, requestIterationsProgress, simProgress } from './progress';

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

	it('reads a run by its iterations, not by its lanes that left', () => {
		// The ranking's lanes leave long before its iterations are run: 91 of 97 gone at 15 % of the iterations.
		const progress = simProgress(
			metrics({ totalIterations: 100_000, completedIterations: 15_000, totalSims: 97, completedSims: 91 }),
			'narrow',
			0,
			30_000,
			true,
		);
		// 30 s for 15 %, so 170 s for the rest.
		expect(progress?.secondsRemaining).toBeCloseTo(170);
	});

	it('reads out the ranking’s ± against its target with power tools and the target alone before a ±, and nothing without power tools or with a count', () => {
		const at = (fields: Partial<ProgressMetrics>, powerTools = true) =>
			simProgress(
				metrics({ totalIterations: 100, completedIterations: 50, rankingStep: BulkRankingStep.BulkRankingStepSort, ...fields }),
				'title',
				0,
				1000,
				powerTools,
			);
		// The test i18n stub answers with the key.
		expect(at({ precisionError: 0.31, precisionTarget: 0.2 })?.precision).toBe('sidebar.precision.running');
		expect(at({ precisionTarget: 0.2 })?.precision).toBe('sidebar.precision.running_target');
		expect(at({})?.precision).toBeUndefined();

		// The bar's readout already shows how far the run is.
		expect(at({ precisionError: 0.31, precisionTarget: 0.2 }, false)?.precision).toBeUndefined();
		expect(at({}, false)?.precision).toBeUndefined();
		expect(at({}, false)?.iterations).toBeUndefined();
		expect(at({})?.iterations).toEqual({ completed: 50, total: 100 });
	});

	it('reads out the order’s settled pairs in place of the ± once the ranking counts them, and the ± while it counts none', () => {
		const at = (fields: Partial<ProgressMetrics>, powerTools = true) =>
			simProgress(metrics({ totalIterations: 100, completedIterations: 50, precisionTarget: 0.2, ...fields }), 'title', 0, 1000, powerTools);
		expect(at({ precisionError: 0.091, settledPairs: 15, totalPairs: 20 })?.precision).toBe('sidebar.precision.running_order');
		expect(at({ precisionError: 0.091, settledPairs: 20, totalPairs: 20 })?.precision).toBe('sidebar.precision.running_order');
		expect(at({ precisionError: 0.31, settledPairs: 0, totalPairs: 0 })?.precision).toBe('sidebar.precision.running');
		expect(at({ precisionError: 0.091, settledPairs: 15, totalPairs: 20 }, false)?.precision).toBeUndefined();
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

// Seconds per step of a real batch with the same plan for every step: four encounters (1:00, 1:00, 2:00, and 3:00 with
// two targets), each running bundle groups A, B and C.
const MEASURED = [5.7, 5.5, 20.8, 5.5, 5.7, 19.8, 5.5, 5.8, 19.3, 4.2, 4.3, 8.0];

// Replays `times` with each step's progress moving linearly in time: the estimate and the true time left at four points
// of every step.
const replay = (times: readonly number[], groupsPerEncounter: number) => {
	const groups = times.map((_, step) => step % groupsPerEncounter);
	const weights = times.map(() => 40_000);
	const total = times.reduce((sum, time) => sum + time, 0);
	const points: Array<{ running: number; estimate: number | undefined; truth: number }> = [];
	let elapsed = 0;
	for (let running = 0; running < times.length; running++) {
		for (const progress of [0, 0.25, 0.5, 0.75]) {
			const estimate = batchSecondsRemaining({ groups, weights, seconds: times.slice(0, running), running, progress, projectedProgress: progress });
			points.push({ running, estimate, truth: total - elapsed - times[running] * progress });
		}
		elapsed += times[running];
	}
	return points;
};

describe('batch time left', () => {
	it('shows nothing until every bundle group has finished once, which is after the first encounter', () => {
		const points = replay(MEASURED, 3);
		expect(points.filter(point => point.running < 3).every(point => point.estimate === undefined)).toBe(true);
		expect(points.filter(point => point.running >= 3).every(point => point.estimate !== undefined)).toBe(true);
	});

	it('predicts each step from its bundle group’s last step, within 25% while the encounters cost alike', () => {
		for (const { estimate, truth } of replay(MEASURED.slice(0, 9), 3).filter(point => point.running >= 3)) {
			expect(Math.abs(estimate! - truth) / truth).toBeLessThanOrEqual(0.25);
		}
	});

	// The last encounter costs half of what the earlier ones did, which nothing before it shows, so the estimate
	// runs over by up to 18 seconds there and its relative error grows as the time left shrinks.
	it('stays within 20 seconds on the measured batch', () => {
		for (const { estimate, truth } of replay(MEASURED, 3).filter(point => point.running >= 3)) {
			expect(Math.abs(estimate! - truth)).toBeLessThanOrEqual(20);
		}
	});

	it('scales a bundle group’s measured time by the planned iterations of the step it predicts', () => {
		expect(batchSecondsRemaining({ groups: [0, 0], weights: [10_000, 30_000], seconds: [4], running: 1, progress: 0.5, projectedProgress: 0.5 })).toBe(6);
	});

	it('reads the running step against its projection, not the fraction the bar holds', () => {
		// 12 s planned for the step, a quarter of it done against a projection that rose while the bar holds a half.
		expect(batchSecondsRemaining({ groups: [0, 0], weights: [10_000, 30_000], seconds: [4], running: 1, progress: 0.5, projectedProgress: 0.25 })).toBe(9);
	});

	it('shows nothing for a single encounter or a Gear-mode batch, where no bundle group finishes before the last step', () => {
		expect(replay(MEASURED.slice(0, 3), 3).every(point => point.estimate === undefined)).toBe(true);
		expect(replay([12], 1).every(point => point.estimate === undefined)).toBe(true);
	});
});

describe('requestIterationsProgress', () => {
	it('reads the run’s completed iterations over its total and never falls', () => {
		const request = { expected: 93_600, fraction: 0 };
		expect(requestIterationsProgress(request, metrics({ completedIterations: 300, totalIterations: 1200 }))).toBe(0.25);
		// A total raised to the count, as the runner reports it when the run passes its projection.
		expect(requestIterationsProgress(request, metrics({ completedIterations: 400, totalIterations: 2000 }))).toBe(0.25);
		expect(requestIterationsProgress(request, metrics({ completedIterations: 1500, totalIterations: 2000 }))).toBe(0.75);
		expect(requestIterationsProgress(request, metrics({ totalIterations: 0 }))).toBe(0.75);
		expect(requestIterationsProgress(request, metrics({ completedIterations: 2000, totalIterations: 2000 }))).toBe(1);
	});

	it('leaves a gem optimizer tick out, which counts gear sets', () => {
		const request = { expected: 93_600, fraction: 0 };
		const gems = metrics({ rankingStep: BulkRankingStep.BulkRankingStepReforge, completedIterations: 40, totalIterations: 40 });
		expect(requestIterationsProgress(request, gems)).toBe(0);
		expect(requestIterationsProgress(request, metrics({ completedIterations: 300, totalIterations: 1200 }))).toBe(0.25);
		expect(requestIterationsProgress(request, gems)).toBe(0.25);
	});
});
