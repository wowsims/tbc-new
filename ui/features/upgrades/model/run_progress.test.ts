import { describe, expect, it } from 'vitest';

import type { Progress, RankedItem } from './engine/rank';
import { doneAtLastCandidateFor, estimateRemainingMs, expectedFinalDone, RunProgressTracker, type RunTimeline } from './run_progress';

const sim = (done: number, total: number, candidateSims?: number): Progress => ({
	stage: 'simming',
	done,
	total,
	...(candidateSims === undefined ? {} : { candidateSims }),
});
const RANKING: Progress = { stage: 'ranking' };
const startClock = (t: RunProgressTracker, nowMs: number) => t.observeIterations('clock', 0, 1_000, nowMs);
const endSims = (t: RunProgressTracker, ids: readonly string[], nowMs: number) => {
	for (const id of ids) t.observeIterations(id, 1_000, 1_000, nowMs);
};
const ids = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix}${i}`);
const row = (belowCutoff: boolean, simmed?: false): Progress => ({
	kind: 'row',
	row: { belowCutoff, ...(simmed === undefined ? {} : { simmed }) } as RankedItem,
});

describe('run progress tracker, pure', () => {
	const tracker = (concurrency = 1): RunProgressTracker => {
		const t = new RunProgressTracker();
		t.setConcurrency(concurrency);
		return t;
	};

	describe('doneAtLastCandidateFor', () => {
		it.each([
			[0, 5, 1],
			[1, 10, 2],
			[5, 30, 6],
			[7, 40, 8],
			[8, 45, 9],
			[9, 46, 10],
			[240, 277, 241],
			[364, 401, 365],
		])('with %i candidates, total %i gives boundary %i', (_candidates, total, boundary) => {
			expect(doneAtLastCandidateFor(total, 5, 8)).toBe(boundary);
		});

		it('returns the total itself with a single seed', () => {
			expect(doneAtLastCandidateFor(57, 1, 8)).toBe(57);
		});

		it.each([7, 38])('returns null for total %i, which no c gives', total => {
			expect(doneAtLastCandidateFor(total, 5, 8)).toBeNull();
		});
	});

	describe("activities follow the engine's event order", () => {
		it('names each pre-sim stage as preparing', () => {
			const t = tracker();
			expect(t.view().activity).toBe('preparing');
			for (const stage of ['starting', 'reading-gear', 'composing', 'building-pool'] as const) {
				t.observe({ stage }, 10);
				expect(t.view()).toMatchObject({ activity: 'preparing', stage });
			}
			expect(t.view().done).toBeUndefined();
			expect(t.view().doneAtLastCandidate).toBeNull();
		});

		it('walks candidates, set bonuses, replication and ranking', () => {
			const t = tracker();
			t.observe({ stage: 'building-pool' }, 0);
			t.observe(sim(1, 57), 100);
			expect(t.view()).toMatchObject({
				activity: 'candidates',
				done: 1,
				total: 57,
				doneAtLastCandidate: 21,
			});
			t.observe(sim(20, 57), 200);
			expect(t.view().activity).toBe('candidates');
			for (let i = 0; i < 8; i++) t.observe(row(false), 210);
			expect(t.view()).toMatchObject({ activity: 'candidates', done: 20 });
			t.observe(sim(21, 57), 300);
			expect(t.view()).toMatchObject({ activity: 'set-bonuses', done: 21 });
			t.observe(RANKING, 400);
			expect(t.view()).toMatchObject({
				activity: 'replication',
				stage: 'ranking',
				done: 21,
			});
			t.observe(sim(21, 57), 450);
			expect(t.view()).toMatchObject({
				activity: 'replication',
				done: 21,
				total: 57,
			});
			t.observe(sim(40, 57), 500);
			expect(t.view().activity).toBe('replication');
			t.observe(sim(57, 57), 600);
			expect(t.view()).toMatchObject({ activity: 'ranking', done: 57 });
		});

		it('names a ranking with no sim count, a cached ranking, ranking', () => {
			const t = tracker();
			t.observe({ stage: 'starting' }, 0);
			t.observe(RANKING, 50);
			expect(t.view()).toMatchObject({ activity: 'ranking', stage: 'ranking' });
			expect(t.view().done).toBeUndefined();
		});

		it('names the ranking after a Stop ranking, not replication', () => {
			const t = tracker();
			t.observe(sim(1, 57), 100);
			t.observe(sim(8, 57), 200);
			t.noteStop();
			t.observe(sim(9, 57), 300);
			expect(t.view().activity).toBe('candidates');
			t.observe(RANKING, 400);
			expect(t.view()).toMatchObject({ activity: 'ranking', done: 9 });
		});

		it('drops the boundary when a candidate count passes it', () => {
			const t = tracker();
			t.observe(sim(1, 57), 100);
			t.observe(sim(22, 57), 200);
			expect(t.view()).toMatchObject({
				activity: 'candidates',
				doneAtLastCandidate: null,
			});
			t.observe(sim(21, 57), 250);
			expect(t.view()).toMatchObject({
				activity: 'candidates',
				doneAtLastCandidate: null,
			});
			t.observe(RANKING, 300);
			expect(t.view().activity).toBe('replication');
		});
	});

	describe("the stage's clock, from its first progress report", () => {
		it("starts the candidates' clock at their first report, with no figure at it", () => {
			const t = tracker(4);
			t.observe(sim(1, 57, 20), 1_000);
			for (const id of ['a', 'b', 'c', 'd']) t.observeIterations(id, 0, 1_000, 1_500);
			expect(t.view().remainingMs).toBeUndefined();
			for (const id of ['a', 'b', 'c', 'd']) t.observeIterations(id, 250, 1_000, 2_000);
			expect(t.view().remainingMs).toBe(9_500);
		});

		it("starts the re-sims' clock at their first report, not at the ranking event", () => {
			const t = tracker(4);
			t.observe(sim(1, 57), 1_000);
			for (let i = 0; i < 8; i++) t.observe(row(false), 1_500);
			t.observe(sim(21, 57), 3_000);
			t.observe(RANKING, 5_000);
			t.observe(sim(21, 57), 5_000);
			for (const id of ['a', 'b', 'c', 'd']) t.observeIterations(id, 0, 500, 5_400);
			expect(t.view().remainingMs).toBeUndefined();
			for (const id of ['a', 'b', 'c', 'd']) t.observeIterations(id, 250, 500, 7_400);
			expect(t.view().remainingMs).toBe(34_000);
		});

		it('starts the clock at a counted step when no sim reported before it', () => {
			const t = tracker(4);
			t.observe(sim(1, 57, 20), 1_000);
			t.observe(sim(2, 57, 19), 1_100);
			expect(t.view().remainingMs).toBeUndefined();
			for (const id of ['a', 'b', 'c', 'd']) t.observeIterations(id, 500, 1_000, 2_100);
			expect(t.view().remainingMs).toBe(8_500);
		});
	});

	describe('the time left of the stage under way', () => {
		it('prices the candidates left at the pace of the candidates so far, and no later stage', () => {
			const t = tracker(4);
			t.observe(sim(1, 57, 20), 1_000);
			startClock(t, 1_000);
			for (let i = 0; i < 8; i++) t.observe(row(false), 1_500);
			endSims(t, ids('s', 10), 2_000);
			t.observe(sim(11, 57, 20), 2_000);
			expect(t.view().remainingMs).toBe(1_000);
		});

		it('prices the re-sims left at the pace of the re-sims so far, from their first report', () => {
			const t = tracker(4);
			t.observe(sim(1, 57), 1_000);
			for (let i = 0; i < 8; i++) t.observe(row(false), 1_500);
			t.observe(sim(21, 57), 3_000);
			t.observe(RANKING, 5_000);
			t.observe(sim(21, 57), 5_000);
			startClock(t, 5_000);
			t.observe(sim(25, 57), 5_800);
			expect(t.view().remainingMs).toBe(6_400);
		});

		it('gives no time left in the set stage, which sends no count, nor before a re-sim is done', () => {
			const t = tracker(4);
			t.observe(sim(1, 57, 20), 1_000);
			startClock(t, 1_000);
			for (let i = 0; i < 8; i++) t.observe(row(false), 1_500);
			endSims(t, ids('s', 10), 2_000);
			t.observe(sim(11, 57, 20), 2_000);
			expect(t.view().remainingMs).toBeDefined();
			t.observe(sim(21, 57), 3_000);
			expect(t.view().activity).toBe('set-bonuses');
			expect(t.view().remainingMs).toBeUndefined();
			t.observe(row(false), 4_000);
			expect(t.view().remainingMs).toBeUndefined();
			t.observe(RANKING, 5_000);
			expect(t.view().remainingMs).toBeUndefined();
			t.observe(sim(21, 57), 5_000);
			expect(t.view().remainingMs).toBeUndefined();
		});

		it('shows the time left from the first candidate done, as the Bulk sim does from its first step', () => {
			const t = tracker(4);
			t.observe(sim(1, 57, 20), 1_000);
			startClock(t, 1_000);
			expect(t.view().remainingMs).toBeUndefined();
			endSims(t, ['a'], 1_100);
			t.observe(sim(2, 57, 20), 1_100);
			expect(t.view().remainingMs).toBe(1_900);
		});

		it('counts the candidates under way by their iterations done, so the figure moves between landings', () => {
			const t = tracker(4);
			t.observe(sim(1, 57, 20), 1_000);
			startClock(t, 1_000);
			for (const id of ['a', 'b', 'c', 'd']) t.observeIterations(id, 250, 1_000, 1_500);
			expect(t.view().remainingMs).toBe(9_500);
			for (const id of ['a', 'b', 'c', 'd']) t.observeIterations(id, 500, 1_000, 2_000);
			expect(t.view().remainingMs).toBe(9_000);
			t.observeIterations('a', 1_000, 1_000, 2_400);
			t.observe(sim(2, 57, 20), 2_400);
			expect(t.view().remainingMs).toBeCloseTo(9_800, 6);
		});

		it('counts the re-sims under way by their iterations, and no set-stage sim', () => {
			const t = tracker(4);
			t.observe(sim(1, 57), 1_000);
			for (let i = 0; i < 8; i++) t.observe(row(false), 1_500);
			t.observe(sim(21, 57), 3_000);
			t.observeIterations('set', 500, 1_000, 4_000);
			expect(t.view().remainingMs).toBeUndefined();
			t.observe(RANKING, 5_000);
			t.observe(sim(21, 57), 5_000);
			startClock(t, 5_000);
			for (const id of ['a', 'b', 'c', 'd']) t.observeIterations(id, 250, 500, 7_000);
			expect(t.view().remainingMs).toBe(34_000);
		});
	});

	describe("each stage's own count", () => {
		it("gives no time left once a candidate count passes the boundary, since the stage's size is then unknown", () => {
			const t = tracker(4);
			t.observe(sim(1, 57, 20), 1_000);
			startClock(t, 1_000);
			endSims(t, ids('s', 10), 2_000);
			t.observe(sim(11, 57, 20), 2_000);
			expect(t.view().remainingMs).toBeDefined();
			t.observe(sim(22, 57, 20), 3_100);
			expect(t.view()).toMatchObject({ doneAtLastCandidate: null });
			expect(t.view().remainingMs).toBeUndefined();
		});

		it("prices only the candidates left at half a steady run's candidates", () => {
			const steady = Array.from({ length: 51 }, (_, i) => ({
				t: 250 * i,
				done: i + 1,
				afterRanking: false,
			}));
			expect(
				estimateRemainingMs({
					sims: steady,
					rankingAt: undefined,
					total: 137,
					doneAtLastCandidate: 101,
					concurrency: 4,
					now: 12_500,
					replicableRowCount: 8,
					seedCount: 5,
					topN: 8,
					stageStartedAt: 0,
					candidateSims: 100,
					candidateSimsEnded: 50,
				}),
			).toBeCloseTo(12_500, 6);
		});
	});

	describe('the candidates, counted in sims', () => {
		it("keeps a finished sim's credit while its candidate's second slot runs, so the figure does not jump", () => {
			const t = tracker(4);
			t.observe(sim(1, 57, 26), 1_000);
			for (const id of ['a', 'b', 'c', 'd']) t.observeIterations(id, 0, 1_000, 1_000);
			for (const id of ['a', 'b', 'c', 'd']) t.observeIterations(id, 950, 1_000, 8_000);
			const before = t.view().remainingMs!;
			expect(before).toBeCloseTo((7_000 / 3.8) * 22.2, 6);
			t.observeIterations('a', 1_000, 1_000, 8_100);
			t.observe(sim(2, 57, 26), 8_100);
			t.observeIterations('b', 1_000, 1_000, 8_100);
			t.observe(sim(3, 57, 26), 8_100);
			t.observeIterations('c', 1_000, 1_000, 8_100);
			t.observeIterations('d', 1_000, 1_000, 8_100);
			for (const id of ['c2', 'd2', 'e', 'f']) t.observeIterations(id, 0, 1_000, 8_100);
			expect(t.view().remainingMs).toBeCloseTo((7_100 / 4) * 22, 6);
			expect(t.view().remainingMs!).toBeLessThan(before);
		});

		it("takes the sims the store answered out of the candidates' sims when their candidate lands", () => {
			const t = tracker(4);
			t.observe(sim(1, 57, 26), 1_000);
			startClock(t, 1_000);
			t.observe(sim(2, 57, 24), 1_000);
			for (const id of ['a', 'b', 'c', 'd']) t.observeIterations(id, 500, 1_000, 2_000);
			expect(t.view().remainingMs).toBe(11_000);
		});

		it("counts a sim's end once, though the runner may report it twice", () => {
			const t = tracker(4);
			t.observe(sim(1, 57, 26), 1_000);
			for (const id of ['a', 'b', 'c', 'd']) t.observeIterations(id, 0, 1_000, 1_000);
			t.observeIterations('a', 1_000, 1_000, 2_000);
			t.observeIterations('a', 1_000, 1_000, 2_000);
			for (const id of ['b', 'c', 'd']) t.observeIterations(id, 500, 1_000, 2_000);
			expect(t.view().remainingMs).toBeCloseTo(9_400, 6);
		});
	});

	describe('replication count from rows that clear the cutoff', () => {
		it('expects no replication when no row qualifies', () => {
			const t = tracker(4);
			t.observe(sim(1, 57), 1_000);
			for (let i = 0; i < 9; i++) t.observe(row(true), 1_500);
			t.observe(row(false, false), 1_500);
			expect(t.view().replicableRowCount).toBe(0);
			t.observe(sim(21, 57), 3_000);
			t.observe(RANKING, 5_000);
			expect(t.view().activity).toBe('ranking');
			expect(t.view().remainingMs).toBeUndefined();
		});

		it("names the re-sims at ranking and sizes their stage from the engine's restated total", () => {
			const t = tracker(4);
			t.observe(sim(1, 57), 1_000);
			for (let i = 0; i < 3; i++) t.observe(row(false), 1_500);
			for (let i = 0; i < 7; i++) t.observe(row(true), 1_500);
			t.observe(sim(21, 57), 3_000);
			t.observe(RANKING, 5_000);
			expect(t.view().activity).toBe('replication');
			t.observe(sim(21, 37), 5_000);
			startClock(t, 5_000);
			expect(t.view()).toMatchObject({ activity: 'replication', total: 37 });
			t.observe(sim(23, 37), 5_700);
			expect(t.view().remainingMs).toBeCloseTo(4_900, 6);
			t.observe(sim(37, 37), 9_000);
			expect(t.view().activity).toBe('ranking');
		});

		it("counts a row after the boundary event, then takes the engine's total", () => {
			const t = tracker(4);
			t.observe(sim(1, 57), 1_000);
			for (let i = 0; i < 10; i++) t.observe(row(true), 1_500);
			t.observe(sim(21, 57), 3_000);
			t.observe(row(false), 3_010);
			expect(t.view().replicableRowCount).toBe(1);
			t.observe(RANKING, 5_000);
			expect(t.view().activity).toBe('replication');
			t.observe(sim(21, 33), 5_000);
			startClock(t, 5_000);
			expect(t.view()).toMatchObject({ activity: 'replication', total: 33 });
			t.observe(sim(30, 33), 8_000);
			expect(t.view().activity).toBe('replication');
			expect(t.view().remainingMs).toBeCloseTo(1_000, 6);
			t.observe(sim(33, 33), 9_000);
			expect(t.view().activity).toBe('ranking');
		});

		const timeline = (over: Partial<RunTimeline>): RunTimeline => ({
			sims: [
				{ t: 1_000, done: 1, afterRanking: false },
				{ t: 3_000, done: 21, afterRanking: false },
				{ t: 8_000, done: 30, afterRanking: true },
			],
			rankingAt: 5_000,
			total: 57,
			doneAtLastCandidate: 21,
			concurrency: 4,
			now: 8_000,
			replicableRowCount: 1,
			seedCount: 5,
			topN: 8,
			...over,
		});

		it('uses total when a replication event passes the projection and no total was restated', () => {
			expect(expectedFinalDone(timeline({}))).toBe(57);
		});

		it('returns the restated total when there is one', () => {
			expect(expectedFinalDone(timeline({ finalTotal: 33 }))).toBe(33);
		});
	});

	describe('the time left shown, smoothed from the estimate', () => {
		it("shows the estimate a second after the stage's first one, then moves at most once a second", () => {
			const t = tracker(4);
			t.observe(sim(1, 57, 20), 1_000);
			for (const id of ['a', 'b', 'c', 'd']) t.observeIterations(id, 0, 1_000, 1_000);
			for (const id of ['a', 'b', 'c', 'd']) t.observeIterations(id, 50, 1_000, 1_100);
			expect(t.view().remainingMs).toBeDefined();
			expect(t.view().shownRemainingMs).toBeUndefined();
			t.observeIterations('a', 500, 1_000, 2_100);
			expect(t.view().shownRemainingMs).toBe(t.view().remainingMs);
			const first = t.view().shownRemainingMs!;
			for (const id of ['b', 'c', 'd']) t.observeIterations(id, 500, 1_000, 2_100);
			expect(t.view().remainingMs).not.toBe(first);
			expect(t.view().shownRemainingMs).toBe(first);
			for (const id of ['a', 'b', 'c', 'd']) t.observeIterations(id, 520, 1_000, 3_000);
			expect(t.view().shownRemainingMs).toBe(first);
			for (const id of ['a', 'b', 'c', 'd']) t.observeIterations(id, 600, 1_000, 3_100);
			expect(t.view().shownRemainingMs!).toBeLessThan(first);
		});

		it("starts the re-sims' figure afresh, not held at the candidates' figure", () => {
			const t = tracker(4);
			t.observe(sim(1, 57, 20), 1_000);
			startClock(t, 1_000);
			for (let i = 0; i < 8; i++) t.observe(row(false), 1_500);
			endSims(t, ids('s', 10), 2_000);
			t.observe(sim(11, 57, 20), 2_000);
			t.observeIterations('x', 500, 1_000, 3_000);
			const candidates = t.view().shownRemainingMs!;
			expect(candidates).toBeLessThan(2_000);
			t.observe(sim(21, 57), 3_000);
			expect(t.view().shownRemainingMs).toBeUndefined();
			t.observe(RANKING, 5_000);
			t.observe(sim(21, 57), 5_000);
			for (const id of ['a', 'b', 'c', 'd']) t.observeIterations(id, 0, 500, 5_400);
			for (const id of ['a', 'b', 'c', 'd']) t.observeIterations(id, 100, 500, 6_000);
			for (const id of ['a', 'b', 'c', 'd']) t.observeIterations(id, 250, 500, 7_400);
			expect(t.view().shownRemainingMs!).toBeGreaterThan(20 * candidates);
		});

		it('hides the estimate and the shown figure from a Stop on', () => {
			const t = tracker();
			t.observe(sim(1, 100, 63), 0);
			startClock(t, 0);
			endSims(t, ids('s', 19), 1_900);
			t.observe(sim(20, 100, 63), 1_900);
			expect(t.view().remainingMs).toBeDefined();
			t.observeIterations('x', 500, 1_000, 2_900);
			expect(t.view().shownRemainingMs).toBeDefined();
			t.noteStop();
			expect(t.view().remainingMs).toBeUndefined();
			expect(t.view().shownRemainingMs).toBeUndefined();
			t.observe(sim(21, 100), 3_000);
			t.observe(RANKING, 3_100);
			expect(t.view().remainingMs).toBeUndefined();
		});

		it('never goes up over a run of uneven sims, where the estimate goes up and down', () => {
			const t = tracker(4);
			const durations = [900, 2_600, 1_200, 3_100, 700, 1_800, 2_900, 1_000, 2_200, 600, 3_300, 1_400];
			const sims = 40;
			const running: Array<{ id: string; startedAt: number; ms: number }> = [];
			let started = 0;
			let ended = 0;
			const start = (now: number) => {
				while (running.length < 4 && started < sims) {
					running.push({ id: `s${started}`, startedAt: now, ms: durations[started % durations.length]! });
					started += 1;
				}
			};
			t.observe(sim(1, 57, sims), 0);
			start(0);
			const raw: number[] = [];
			const shown: Array<{ at: number; ms: number }> = [];
			for (let now = 100; ended < sims - 4; now += 100) {
				for (const r of [...running]) {
					if (now - r.startedAt >= r.ms) {
						running.splice(running.indexOf(r), 1);
						t.observeIterations(r.id, 1_000, 1_000, now);
						ended += 1;
						if (ended % 2 === 0) t.observe(sim(1 + ended / 2, 57, sims), now);
					} else {
						t.observeIterations(r.id, Math.floor(((now - r.startedAt) / r.ms) * 1_000), 1_000, now);
					}
					const view = t.view();
					if (view.remainingMs !== undefined) raw.push(view.remainingMs);
					if (view.shownRemainingMs !== undefined) shown.push({ at: now, ms: view.shownRemainingMs });
				}
				start(now);
			}
			const rawRises = raw.filter((ms, i) => i > 0 && ms > raw[i - 1]!).length;
			expect(rawRises).toBeGreaterThan(raw.length / 10);
			for (let i = 1; i < shown.length; i++) expect(shown[i]!.ms).toBeLessThanOrEqual(shown[i - 1]!.ms);
			const changes = shown.filter((s, i) => i > 0 && s.ms !== shown[i - 1]!.ms);
			for (let i = 1; i < changes.length; i++) expect(changes[i]!.at - changes[i - 1]!.at).toBeGreaterThanOrEqual(1_000);
		});
	});
});
