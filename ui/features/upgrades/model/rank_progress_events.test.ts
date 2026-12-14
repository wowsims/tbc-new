import { beforeAll, describe, expect, it, vi } from 'vitest';

import { statsOnlyItemEp, zeroHitStats } from '../testing/engine_fakes';
import { RecordedGearSource } from '../testing/recorded_gear_source';
import {
	BASE_DPS,
	equippedIds,
	FERAL_CHAR,
	feralSkeleton,
	feralWeights,
	MALORNE,
	NEUTRAL,
	SET_BONUSES,
	SIM_VERSION,
	THUNDERHEART,
	withValues,
} from '../testing/set_bonus_scenario';
import { getItem } from './engine/items';
import type { ItemSlot, PoolEntry } from './engine/pool';
import { type Deps, type Progress, type RankInput, rankUpgrades } from './engine/rank';
import { PAIRED_REPLICATE_TOP_N } from './engine/se';
import type { RaidSimRequest, SimObservation, SimRunner } from './engine/seams/sim-runner';
import { MemoryStore } from './engine/seams/store';
import { SIM_ORDER, type SimOrderName } from './engine/slots';
import { doneAtLastCandidateFor, type RunActivity, RunProgressTracker, TAB_REPLICATE_SEED_COUNT } from './run_progress';

vi.mock('@sim/proto/database', importOriginal => import('../testing/database_mock').then(m => m.withTestDatabase(importOriginal)));

const topN = PAIRED_REPLICATE_TOP_N;

const EXTRA = [
	{ itemId: 34444, slot: 'wrist' },
	{ itemId: 34556, slot: 'waist' },
	{ itemId: 34573, slot: 'feet' },
	{ itemId: 29527, slot: 'wrist' },
	{ itemId: 29526, slot: 'waist' },
] as const;

const ITEM_VALUE = withValues(EXTRA.map(p => [p.itemId, 100] as const));

type PoolSlot = { itemId: number; slot: ItemSlot };

const SMALL_POOL: readonly PoolSlot[] = [
	...(['head', 'shoulder', 'chest', 'hands', 'legs'] as const).map(slot => ({
		itemId: THUNDERHEART[slot],
		slot,
	})),
	{ itemId: NEUTRAL.hands[0], slot: 'hands' },
	{ itemId: NEUTRAL.legs[0], slot: 'legs' },
];
const LARGE_POOL: readonly PoolSlot[] = [...SMALL_POOL, ...EXTRA];
const TWO_SLOT: readonly PoolSlot[] = [
	{ itemId: 30834, slot: 'finger' },
	{ itemId: 28649, slot: 'finger' },
	{ itemId: 28830, slot: 'trinket' },
	{ itemId: 29383, slot: 'trinket' },
];
const MIXED_POOL: readonly PoolSlot[] = [...TWO_SLOT, ...SMALL_POOL];
const MIXED_VALUE = new Map<number, number>([...ITEM_VALUE, ...TWO_SLOT.map(p => [p.itemId, 100] as const)]);

type RecordedEvent = { progress: Progress; simCallsSoFar: number };

function feralRun(
	poolSlots: readonly PoolSlot[],
	candidateCap = 100,
): {
	input: RankInput;
	deps: Omit<Deps, 'sim' | 'store'>;
	dpsOf: (req: RaidSimRequest, value: ReadonlyMap<number, number>) => number;
} {
	const worn: Partial<Record<SimOrderName, number>> = {
		hands: MALORNE.hands,
		legs: MALORNE.legs,
	};
	const gearSource = new RecordedGearSource({
		gear: new Map([
			[
				'feral',
				{
					items: SIM_ORDER.map(slot => ({
						id: worn[slot] ?? 0,
						slot,
						gems: [],
					})),
				},
			],
		]),
	});

	const pool: PoolEntry[] = poolSlots.map(p => ({
		...p,
		name: `item ${p.itemId}`,
		phase: 1,
		source: { kind: 'badge' as const, cost: 1 },
	}));

	const dpsOf = (req: RaidSimRequest, value: ReadonlyMap<number, number>) => {
		let dps = BASE_DPS;
		const setCounts = new Map<number, number>();
		for (const id of equippedIds(req)) {
			if (!id) continue;
			dps += value.get(id) ?? 0;
			const setId = getItem(id)?.setId;
			if (setId != null) setCounts.set(setId, (setCounts.get(setId) ?? 0) + 1);
		}
		for (const [setId, count] of setCounts) {
			const bonus = SET_BONUSES[setId];
			if (!bonus) continue;
			if (count >= 2) dps += bonus.b2;
			if (count >= 4) dps += bonus.b4;
		}
		return dps;
	};

	return {
		input: {
			character: FERAL_CHAR,
			spec: 'feral',
			maxPhase: 5,
			iterations: 3000,
			candidateCap,
		},
		deps: {
			gear: gearSource,
			clock: () => new Date('2026-10-03T12:00:00.000Z'),
			raidSimSkeleton: feralSkeleton(),
			epWeights: feralWeights,
			itemEp: statsOnlyItemEp(feralWeights),
			pool,
		},
		dpsOf,
	};
}

async function recordRun(
	candidateValue: ReadonlyMap<number, number> = ITEM_VALUE,
	poolSlots: readonly PoolSlot[] = SMALL_POOL,
	{ candidateCap = 100, store }: { candidateCap?: number; store?: MemoryStore } = {},
): Promise<RecordedEvent[]> {
	const run = feralRun(poolSlots, candidateCap);
	let simCalls = 0;
	const fakeSim: SimRunner = {
		version: () => Promise.resolve(SIM_VERSION),
		computeStats: zeroHitStats,
		run: (req, opts) => {
			simCalls += 1;
			return Promise.resolve({
				dps: run.dpsOf(req, candidateValue),
				stdev: 30,
				iterationsDone: opts.iterations,
				simVersion: SIM_VERSION,
			});
		},
	};

	const events: RecordedEvent[] = [];
	await rankUpgrades(run.input, { ...run.deps, sim: fakeSim, store: store ?? new MemoryStore() }, progress =>
		events.push({ progress, simCallsSoFar: simCalls }),
	);
	return events;
}

describe('run progress event order', () => {
	const recordings: Record<'seven' | 'twelve', RecordedEvent[]> = {
		seven: [],
		twelve: [],
	};
	const pools = ['seven', 'twelve'] as const;
	let zeroQualifyEvents: RecordedEvent[];
	const CAPPED_CANDIDATES = 4;
	let cappedEvents: RecordedEvent[];
	let mixedEvents: RecordedEvent[];
	let storedEvents: RecordedEvent[];

	beforeAll(async () => {
		recordings.seven = await recordRun();
		recordings.twelve = await recordRun(ITEM_VALUE, LARGE_POOL);
		zeroQualifyEvents = await recordRun(new Map([...ITEM_VALUE.keys()].map(id => [id, -50] as const)));
		cappedEvents = await recordRun(new Map([...ITEM_VALUE, [THUNDERHEART.chest, -50]]), LARGE_POOL, { candidateCap: CAPPED_CANDIDATES });
		mixedEvents = await recordRun(MIXED_VALUE, MIXED_POOL);
		const store = new MemoryStore();
		await recordRun(MIXED_VALUE, SMALL_POOL, { store });
		storedEvents = await recordRun(MIXED_VALUE, MIXED_POOL, { store });
	});

	const stageEvents = (from: RecordedEvent[]) =>
		from.filter(
			(
				e,
			): e is RecordedEvent & {
				progress: Exclude<Progress, { kind: 'row' }>;
			} => !('kind' in e.progress),
		);
	const rankingIndex = (from: RecordedEvent[]) => stageEvents(from).findIndex(e => e.progress.stage === 'ranking');
	const simmingAfterRanking = (from: RecordedEvent[]) =>
		stageEvents(from)
			.slice(rankingIndex(from) + 1)
			.filter(e => e.progress.stage === 'simming');
	const simmingBeforeRanking = (from: RecordedEvent[]) =>
		stageEvents(from)
			.slice(0, rankingIndex(from))
			.filter(e => e.progress.stage === 'simming');
	const landedRows = (from: RecordedEvent[]) =>
		from
			.map(e => e.progress)
			.filter((p): p is Extract<Progress, { kind: 'row' }> => 'kind' in p && p.kind === 'row')
			.map(p => p.row as { belowCutoff?: boolean; simmed?: boolean; owned?: boolean });
	const replicableRowCount = (from: RecordedEvent[]) => landedRows(from).filter(r => r.belowCutoff === false && r.simmed !== false).length;

	const replay = (from: RecordedEvent[]) => {
		const tracker = new RunProgressTracker();
		tracker.setConcurrency(1);
		const activities: RunActivity[] = [tracker.view().activity];
		from.forEach((e, i) => {
			tracker.observe(e.progress, (i + 1) * 100);
			const activity = tracker.view().activity;
			if (activities[activities.length - 1] !== activity) activities.push(activity);
		});
		return { tracker, activities };
	};

	it('records one pool within top-N and one past it, with more rows above the cutoff than top-N', () => {
		expect(simmingBeforeRanking(recordings.seven).length - 1).toBeLessThanOrEqual(topN);
		expect(simmingBeforeRanking(recordings.twelve).length - 1).toBeGreaterThan(topN);
		const aboveCutoff = landedRows(recordings.twelve).filter(r => r.belowCutoff === false && r.simmed !== false);
		expect(aboveCutoff.length).toBeGreaterThan(topN);
	});

	it.each(pools)("solves the set-phase boundary from the engine's first total with the tab's seed count (%s candidates)", name => {
		const from = recordings[name];
		expect(rankingIndex(from)).toBeGreaterThan(0);
		const sims = simmingBeforeRanking(from);
		const first = sims[0]!.progress as { done: number; total: number };
		const last = sims[sims.length - 1]!.progress as { done: number };
		const candidates = sims.length - 1;
		expect(candidates).toBeGreaterThan(0);
		expect(doneAtLastCandidateFor(first.total, TAB_REPLICATE_SEED_COUNT, topN)).toBe(last.done);
		expect(last.done).toBe(1 + candidates);
	});

	it('runs set-phase sims between the last candidate event and ranking', () => {
		const from = recordings.seven;
		const sims = simmingBeforeRanking(from);
		const lastCandidate = sims[sims.length - 1]!;
		const ranking = stageEvents(from)[rankingIndex(from)]!;
		expect(ranking.simCallsSoFar).toBeGreaterThan(lastCandidate.simCallsSoFar);
	});

	it.each(pools)('counts replication sims after ranking, above the boundary (%s candidates)', name => {
		const from = recordings[name];
		const sims = simmingBeforeRanking(from);
		const first = sims[0]!.progress as { total: number };
		const boundary = (sims[sims.length - 1]!.progress as { done: number }).done;
		const after = simmingAfterRanking(from).map(e => e.progress as { done: number; total: number });
		expect(after.length).toBeGreaterThan(1);
		const [restated, ...replicas] = after;
		expect(restated!.done).toBe(boundary);
		expect(restated!.total).toBe(after[after.length - 1]!.done);
		for (const p of replicas) {
			expect(p.done).toBeGreaterThan(boundary);
			expect(p.done).toBeLessThanOrEqual(first.total);
		}
	});

	it.each(pools)('gives the tracker the activities preparing, candidates, set bonuses, replication, ranking (%s candidates)', name => {
		expect(replay(recordings[name]).activities).toEqual(['preparing', 'candidates', 'set-bonuses', 'replication', 'ranking']);
	});

	it.each(pools)('re-sims the baseline and each row the tracker counts, at most top-N (%s candidates)', name => {
		const from = recordings[name];
		const q = replay(from).tracker.view().replicableRowCount;
		expect(q).toBeGreaterThan(0);
		expect(simmingAfterRanking(from).slice(1)).toHaveLength((TAB_REPLICATE_SEED_COUNT - 1) * (1 + Math.min(topN, q)));
	});

	it('runs no replication when no row qualifies, and the tracker expects none', () => {
		const landed = landedRows(zeroQualifyEvents);
		expect(landed.length).toBeGreaterThan(0);
		for (const r of landed) expect(r.belowCutoff).toBe(true);
		expect(rankingIndex(zeroQualifyEvents)).toBeGreaterThan(0);
		const before = simmingBeforeRanking(zeroQualifyEvents);
		const boundary = (before[before.length - 1]!.progress as { done: number }).done;
		const after = simmingAfterRanking(zeroQualifyEvents);
		expect(after.map(e => e.progress)).toEqual([{ stage: 'simming', done: boundary, total: boundary }]);
		const ranking = stageEvents(zeroQualifyEvents)[rankingIndex(zeroQualifyEvents)]!;
		expect(zeroQualifyEvents[zeroQualifyEvents.length - 1]!.simCallsSoFar).toBe(ranking.simCallsSoFar);

		const { tracker, activities } = replay(zeroQualifyEvents);
		expect(activities).toEqual(['preparing', 'candidates', 'set-bonuses', 'ranking']);
		expect(tracker.view().remainingMs).toBeUndefined();
	});

	it('caps the candidates and has fewer rows above the cutoff than the cap', () => {
		const candidates = simmingBeforeRanking(cappedEvents).length - 1;
		const owned = landedRows(cappedEvents).filter(r => r.owned).length;
		expect(candidates).toBe(CAPPED_CANDIDATES + owned);
		const q = replicableRowCount(cappedEvents);
		expect(q).toBeGreaterThan(0);
		expect(q).toBeLessThan(CAPPED_CANDIDATES);
		expect(q).toBeLessThan(topN);
	});

	it.each([
		['seven', () => recordings.seven],
		['twelve', () => recordings.twelve],
		['zero-qualify', () => zeroQualifyEvents],
		['capped', () => cappedEvents],
		['rings and trinkets', () => mixedEvents],
		['rings and trinkets, the rest from the store', () => storedEvents],
	] as const)("sends the candidates' sims with each of the candidates' events, ending on the sims the runner ran for them (%s)", (_name, from) => {
		const events = from();
		const candidates = simmingBeforeRanking(events);
		const first = candidates[0]!;
		const last = candidates[candidates.length - 1]!;
		const sims = (e: RecordedEvent) => (e.progress as { candidateSims?: number }).candidateSims;
		for (const e of candidates) expect(sims(e)).toEqual(expect.any(Number));
		expect(sims(last)).toBe(last.simCallsSoFar - first.simCallsSoFar);
	});

	it('plans one sim per slot of a ring or trinket, and takes out the sims the store answers', () => {
		const sims = (from: RecordedEvent[]) => simmingBeforeRanking(from).map(e => (e.progress as { candidateSims: number }).candidateSims);
		expect(sims(mixedEvents)[0]).toBe(15);
		expect(sims(mixedEvents).at(-1)).toBe(14);
		expect(sims(storedEvents)[0]).toBe(15);
		expect(sims(storedEvents).at(-1)).toBe(8);
	});

	it("prices the candidates by the runner's own sims, so a ring's or trinket's first sim keeps its credit", async () => {
		const CONCURRENCY = 4;
		const SIM_MS = 1_000;
		const STEP_MS = 100;
		const run = feralRun(MIXED_POOL);
		const tracker = new RunProgressTracker();
		tracker.setConcurrency(CONCURRENCY);
		let now = 0;
		type Running = {
			id: string;
			startedAt: number;
			iterations: number;
			end: () => void;
		};
		const running: Running[] = [];
		const runnerSims: Array<{ startedAt: number; endedAt?: number }> = [];
		let simCount = 0;
		let inCandidates = false;
		let planned: number | undefined;
		let latest: number | undefined;
		const fakeSim: SimRunner = {
			version: () => Promise.resolve(SIM_VERSION),
			computeStats: zeroHitStats,
			run: (req, opts) =>
				new Promise<SimObservation>(resolve => {
					const id = `sim${simCount++}`;
					const sim: { startedAt: number; endedAt?: number } = {
						startedAt: now,
					};
					if (inCandidates) runnerSims.push(sim);
					tracker.observeIterations(id, 0, opts.iterations, now);
					running.push({
						id,
						startedAt: now,
						iterations: opts.iterations,
						end: () => {
							sim.endedAt = now;
							resolve({
								dps: run.dpsOf(req, MIXED_VALUE),
								stdev: 30,
								iterationsDone: opts.iterations,
								simVersion: SIM_VERSION,
							});
						},
					});
				}),
		};
		const onProgress = (p: Progress) => {
			tracker.observe(p, now);
			if ('kind' in p || p.stage !== 'simming') return;
			if (planned === undefined) {
				planned = p.candidateSims;
				inCandidates = true;
			} else if (p.done === 1 + MIXED_POOL.length) inCandidates = false;
			if (inCandidates) latest = p.candidateSims;
		};

		const settle = () => new Promise<void>(r => setImmediate(r));
		let finished = false;
		const ranking = rankUpgrades(
			run.input,
			{
				...run.deps,
				sim: fakeSim,
				store: new MemoryStore(),
				concurrency: CONCURRENCY,
			},
			onProgress,
		).finally(() => {
			finished = true;
		});
		await settle();
		const samples: Array<{
			now: number;
			shown: number | undefined;
			size: number;
		}> = [];
		for (let guard = 0; !finished; guard++) {
			if (guard > 10_000) throw new Error('the run did not end');
			now += STEP_MS;
			const due = running.filter(r => now - r.startedAt >= SIM_MS);
			for (const r of running) {
				if (!due.includes(r)) tracker.observeIterations(r.id, ((now - r.startedAt) / SIM_MS) * r.iterations, r.iterations, now);
			}
			for (const r of due) {
				running.splice(running.indexOf(r), 1);
				tracker.observeIterations(r.id, r.iterations, r.iterations, now);
				tracker.observeIterations(r.id, r.iterations, r.iterations, now);
				r.end();
			}
			await settle();
			if (inCandidates)
				samples.push({
					now,
					shown: tracker.view().remainingMs,
					size: latest!,
				});
		}
		await ranking;

		expect(planned).toBe(15);
		expect(runnerSims).toHaveLength(14);
		expect(samples.at(-1)!.size).toBe(14);
		const startedAt = runnerSims[0]!.startedAt;
		const rule = (at: number, size: number) => {
			const done = runnerSims.reduce(
				(sum, s) => sum + (s.endedAt !== undefined && s.endedAt <= at ? 1 : Math.max(0, Math.min(1, (at - s.startedAt) / SIM_MS))),
				0,
			);
			return ((at - startedAt) / done) * (size - done);
		};
		const [first, ...rest] = samples;
		expect(first!.now).toBe(startedAt);
		expect(first!.shown).toBeUndefined();
		expect(rest.length).toBeGreaterThan(10);
		for (const s of rest) {
			expect(s.shown).toBeDefined();
			expect(s.shown!).toBeCloseTo(rule(s.now, s.size), 3);
		}
		for (let i = 1; i < rest.length; i++) expect(rest[i]!.shown!).toBeLessThanOrEqual(rest[i - 1]!.shown! + 1e-6);
	});

	it.each([
		['seven', () => recordings.seven],
		['twelve', () => recordings.twelve],
		['zero-qualify', () => zeroQualifyEvents],
		['capped', () => cappedEvents],
	] as const)('ends with done equal to total (%s)', (_name, from) => {
		const events = from();
		const sims = stageEvents(events)
			.filter(e => e.progress.stage === 'simming')
			.map(e => e.progress as { done: number; total: number });
		const last = sims[sims.length - 1]!;
		expect(last.done).toBe(last.total);
		const candidates = simmingBeforeRanking(events).length - 1;
		const rows = Math.min(topN, replicableRowCount(events));
		expect(last.total).toBe(1 + candidates + (rows === 0 ? 0 : (TAB_REPLICATE_SEED_COUNT - 1) * (1 + rows)));
	});
});
