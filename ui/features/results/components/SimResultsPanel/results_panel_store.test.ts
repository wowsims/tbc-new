import { ProgressMetrics } from '@generated/proto/api';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ResultsPanelStore } from './results_panel_store';

const tick = (completed: number) => ProgressMetrics.create({ dps: completed, hps: 0, completedIterations: completed, totalIterations: 100 });

let store: ResultsPanelStore;

describe('ResultsPanelStore', () => {
	beforeEach(() => {
		store = new ResultsPanelStore();
	});

	it('notifies on a stage change and on the button zone, but never on a progress tick', () => {
		const listener = vi.fn();
		store.subscribe(listener);

		store.setPending();
		store.setProgress(tick(1));
		const afterFirstTick = listener.mock.calls.length;
		store.setProgress(tick(2));
		store.setProgress(tick(3));

		expect(afterFirstTick).toBe(2);
		expect(listener.mock.calls.length).toBe(afterFirstTick);

		store.addAbortButton(() => {});
		store.removeAbortButton();
		expect(listener.mock.calls.length).toBe(afterFirstTick + 2);
	});

	it('holds the latest tick outside the snapshot, and forgets it when a new run starts', () => {
		store.setPending();
		store.setProgress(tick(1));
		store.setProgress(tick(7));
		expect(store.latestProgress?.completedIterations).toBe(7);

		// Otherwise the next run's block would mount showing the previous run's numbers.
		store.setPending();
		expect(store.latestProgress).toBeNull();
	});

	it('sends ticks to the listener only once one is registered, and stops on unsubscribe', () => {
		const written: Array<number> = [];
		store.setPending();
		// The tick that moves the stage lands before any listener exists. The mounting component reads
		// `latestProgress` for it instead.
		store.setProgress(tick(1));
		expect(written).toEqual([]);

		const unsubscribe = store.onProgress(progress => written.push(progress.completedIterations));
		store.setProgress(tick(2));
		unsubscribe();
		store.setProgress(tick(3));

		expect(written).toEqual([2]);
		expect(store.latestProgress?.completedIterations).toBe(3);
	});

	it('estimates the time left from the pace since the first tick after the presim, and starts over with each run', () => {
		vi.useFakeTimers();
		try {
			const presim = ProgressMetrics.create({ presimRunning: true, totalIterations: 100 });
			store.setPending();
			store.setProgress(presim);
			vi.advanceTimersByTime(5000);
			store.setProgress(tick(10));
			expect(store.secondsRemaining(tick(10))).toBeUndefined();

			vi.advanceTimersByTime(1000);
			// 10 iterations in 1s since the first counted tick, 80 to go.
			expect(store.secondsRemaining(tick(20))).toBe(8);
			expect(store.secondsRemaining(presim)).toBeUndefined();

			store.setPending();
			expect(store.secondsRemaining(tick(20))).toBeUndefined();
		} finally {
			vi.useRealTimers();
		}
	});

	it('gives a Target ± run no estimate before its first ±, whose count runs against the cap, and measures from that ±', () => {
		vi.useFakeTimers();
		try {
			const at = (completed: number, total: number, precisionError = 0) =>
				ProgressMetrics.create({ completedIterations: completed, totalIterations: total, precisionError, precisionTarget: 0.2 });
			store.setPending();
			store.setProgress(at(100, 100_000));
			vi.advanceTimersByTime(1000);
			store.setProgress(at(400, 100_000));
			expect(store.secondsRemaining(at(400, 100_000))).toBeUndefined();

			vi.advanceTimersByTime(1000);
			store.setProgress(at(800, 3600, 0.4));
			expect(store.secondsRemaining(at(800, 3600, 0.4))).toBeUndefined();
			vi.advanceTimersByTime(1000);
			// 400 iterations in 1s since the first ±, not 1,100 in 3s since the first count: 7s for the other 2,800.
			expect(store.secondsRemaining(at(1200, 4000, 0.3))).toBe(7);
		} finally {
			vi.useRealTimers();
		}
	});

	it('starts the estimate again from a count that steps back under where it started', () => {
		vi.useFakeTimers();
		try {
			const at = (completed: number, total: number) => ProgressMetrics.create({ completedIterations: completed, totalIterations: total });
			store.setPending();
			store.setProgress(at(1600, 1800));
			vi.advanceTimersByTime(1000);
			store.setProgress(at(1400, 1500));
			vi.advanceTimersByTime(1000);
			// 50 iterations in 1s since the count stepped back, 50 to go.
			expect(store.secondsRemaining(at(1450, 1500))).toBe(1);
		} finally {
			vi.useRealTimers();
		}
	});

	it('hides the button zone without removing the button, the way an aborted run does', () => {
		store.addAbortButton(() => {});
		store.hideAll();

		expect(store.getButtonsVisible()).toBe(false);
		expect(store.getAbortHandler()).not.toBeNull();

		store.removeAbortButton();
		expect(store.getAbortHandler()).toBeNull();
	});
});
