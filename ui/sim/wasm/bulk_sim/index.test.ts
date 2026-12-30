import {
	BulkGearCandidate,
	BulkRankingCloseRequest,
	BulkRankingDecideRequest,
	BulkRankingDecideResult,
	BulkRankingOpenRequest,
	BulkRankingOpenResult,
	BulkRankingStep,
	BulkSimRequest,
	BulkSimResult,
	BulkSimTimings,
	ErrorOutcome,
	ErrorOutcomeType,
	PrecisionMetric,
	ProgressMetrics,
	RaidSimRequest,
	RaidSimResult,
	ReforgeOptimizeRequest,
	SimOptions,
} from '@generated/proto/api';
import { ConsumesSpec, EquipmentSpec, ItemSlot, ItemSpec } from '@generated/proto/common';
import { advancingClock, heldBlockPool, roundOf } from '@testing/sim/held_blocks';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ADAMANTITE_SHARPENING_STONE_ID, ADAMANTITE_WEIGHTSTONE_ID, adjustWeaponImbueId } from '../../proto/utils';
import { newSignals, type SimSignals } from '../../sim_signal_manager';
import type { WorkerPool, WorkerProgressCallback } from '../../workers/worker_pool';
import { filterBulkSimCandidatesByConstraints } from './constraints';
import { laneRequestOf, runConcurrentBulkSim } from './index';
import { optimizeReforgeCandidates } from './reforge';

// The pre-passes are mocked: their own tests cover them, and these check what the run hands the ranking. Without a
// reforge request the gem pre-pass is not called, and without constraints the check passes every candidate on.
vi.mock('./reforge', () => ({ optimizeReforgeCandidates: vi.fn() }));
vi.mock('./constraints', () => ({ filterBulkSimCandidatesByConstraints: vi.fn() }));
beforeEach(() => {
	vi.mocked(filterBulkSimCandidatesByConstraints)
		.mockReset()
		.mockImplementation(async (_request, candidates) => ({ candidates, skipped: 0 }));
	vi.mocked(optimizeReforgeCandidates).mockReset();
});

// Weapon types without an item database: an off-hand item id of SWORD is a sharp weapon, one of MACE a blunt one. The
// imbue rule itself is the real one. Likewise a head gem of UNMET_META stands for a meta gem whose requirement the gear
// misses.
const SWORD = 100;
const MACE = 200;
const UNMET_META = 300;
vi.mock('../../proto/database', () => ({
	Database: {
		getSync: () => ({
			lookupEquipmentSpec: (gear: EquipmentSpec) => ({
				hasInactiveMetaGem: () => gear.items[ItemSlot.ItemSlotHead]?.gems.includes(UNMET_META) ?? false,
				adjustImbues: (consumes: ConsumesSpec) => {
					const offHand = gear.items[ItemSlot.ItemSlotOffHand]?.id;
					const ohImbueId = adjustWeaponImbueId(consumes.ohImbueId, offHand === SWORD, offHand === MACE);
					return ohImbueId === consumes.ohImbueId ? consumes : ConsumesSpec.clone({ ...consumes, ohImbueId });
				},
			}),
		}),
	},
}));

const SEED = 5000n;
const gearOf = (id: number) => EquipmentSpec.create({ items: [ItemSpec.create({ id })] });
// The baseline wears item 100 and candidate i item 101 + i, so a block's lane is its item id less 100.
const laneOf = (request: RaidSimRequest) => request.raid!.parties[0].players[0].equipment!.items[0].id - 100;
const valuesOf = (lane: number, round: number, iterations: number) => Array.from({ length: iterations }, (_, i) => lane * 1000 + round * 10 + i / 100);

const bulkRequest = (candidates: number, seed = SEED) =>
	BulkSimRequest.create({
		requestId: 'batch',
		baseRequest: RaidSimRequest.create({
			raid: { parties: [{ players: [{ class: 1, equipment: gearOf(100) }] }] },
			simOptions: SimOptions.create({ iterations: 12_500, randomSeed: seed, debug: true }),
		}),
		candidates: Array.from({ length: candidates }, (_, i) => ({ index: 40 + i, gear: gearOf(101 + i) })),
		topResults: 1,
	});

// The first player's metric `k` reads `k` · 100,000 above the raid's DPS, so each metric's values are its own.
const playerValuesOf = (raidValues: number[], k: number) => ({ allValues: raidValues.map(value => value + k * 100_000) });

// The metrics in PrecisionMetric order: the raid's DPS, then the first player's others.
const metricsOf = (lane: number, round: number) => {
	const raid = valuesOf(lane, round, 100);
	return [raid, ...[2, 3, 4, 5].map(k => playerValuesOf(raid, k).allValues)];
};

// A block's values name its lane and round.
const blockResult = (request: RaidSimRequest) => {
	const iterations = request.simOptions!.iterations;
	const values = valuesOf(laneOf(request), roundOf(request, SEED), iterations);
	return RaidSimResult.create({
		iterationsDone: iterations,
		raidMetrics: {
			dps: { avg: 1, allValues: values },
			parties: [
				{
					players: [
						{
							name: 'x',
							dps: playerValuesOf(values, 1),
							hps: playerValuesOf(values, 2),
							threat: playerValuesOf(values, 3),
							dtps: playerValuesOf(values, 4),
							tmi: playerValuesOf(values, 5),
						},
					],
				},
			],
		},
	});
};

// A pool whose blocks end on the next tick, or, with hold, only when aborted. Its session answers each round from the
// script.
const makePool = (
	workers: number,
	script: (decideRequest: BulkRankingDecideRequest) => Promise<Partial<BulkRankingDecideResult>> | Partial<BulkRankingDecideResult>,
	{ hold = false } = {},
) => {
	const {
		pool: blockPool,
		held: blocks,
		aborted,
		overlaps,
	} = heldBlockPool(workers, { result: blockResult, endOnAbort: true, endAfter: hold ? undefined : () => 0 });
	const decideCalls: Array<{ request: BulkRankingDecideRequest; workerIndex: number; blocksStarted: number }> = [];
	const opened: Array<{ request: BulkRankingOpenRequest; workerIndex: number }> = [];
	const closed: Array<{ request: BulkRankingCloseRequest; workerIndex: number }> = [];
	const pool = {
		...blockPool,
		bulkRankingOpen: vi.fn(async (request: BulkRankingOpenRequest, workerIndex: number) => {
			opened.push({ request, workerIndex });
			return BulkRankingOpenResult.create({
				lanes: request.request!.candidates.length + 1,
				maxIterations: 300,
				projectedIterations: 1200n,
				step: BulkRankingStep.BulkRankingStepNarrow,
			});
		}),
		bulkRankingDecide: vi.fn(async (request: BulkRankingDecideRequest, workerIndex: number) => {
			decideCalls.push({ request, workerIndex, blocksStarted: blocks.length });
			return BulkRankingDecideResult.create(await script(request));
		}),
		bulkRankingClose: vi.fn(async (request: BulkRankingCloseRequest, workerIndex: number) => {
			closed.push({ request, workerIndex });
		}),
	};
	return { workerPool: pool as unknown as WorkerPool, pool, blocks, aborted, overlaps, decideCalls, opened, closed };
};

const finalResult = () => BulkSimResult.create({ topResults: [{ candidateIndex: 41 }], timings: BulkSimTimings.create({ simmingSeconds: 1 }) });

// Round 0 drops candidate 2 (lane 3), round 1 settles, round 2 ends with the result.
const threeRounds = (decideRequest: BulkRankingDecideRequest): Partial<BulkRankingDecideResult> =>
	[
		{ leave: [3], projectedIterations: 1100n, step: BulkRankingStep.BulkRankingStepNarrow, baselineDps: 7 },
		{ projectedIterations: 900n, step: BulkRankingStep.BulkRankingStepSort, baselineDps: 8 },
		{ leave: [0, 1, 2], end: true, projectedIterations: 900n, step: BulkRankingStep.BulkRankingStepSort, result: finalResult() },
	][decideRequest.round];

describe('runConcurrentBulkSim', () => {
	// A Batch Builds bundle with one gear setup sends its gear as the baseline and nothing else.
	it('runs a request with no candidates as the baseline lane alone', async () => {
		const { workerPool, decideCalls, opened } = makePool(2, () => ({ end: true, result: finalResult() }));
		const result = await runConcurrentBulkSim(bulkRequest(0), workerPool, () => {}, newSignals());

		expect(result.error).toBeUndefined();
		expect(opened[0].request.request!.candidates).toEqual([]);
		expect(decideCalls[0].request.blocks.map(block => block.lane)).toEqual([0]);
	});

	it('runs every lane in blocks and decides each round in the session on worker 0 with the blocks’ values alone', async () => {
		const { workerPool, blocks, decideCalls, opened, closed } = makePool(3, threeRounds);
		const progress: ProgressMetrics[] = [];
		const result = await runConcurrentBulkSim(bulkRequest(3), workerPool, pm => progress.push(pm), newSignals());

		expect(result.error).toBeUndefined();
		expect(result.topResults).toEqual(finalResult().topResults);
		expect(result.timings!.totalSeconds).toBeGreaterThanOrEqual(0);

		expect(opened).toHaveLength(1);
		expect(opened[0].workerIndex).toBe(0);
		const sent = opened[0].request;
		expect(sent.workers).toBe(3);
		expect(sent.request!.baseRequest!.simOptions).toMatchObject({ randomSeed: SEED, saveAllValues: true, debug: false });
		expect(closed).toEqual([{ request: BulkRankingCloseRequest.create({ session: sent.session }), workerIndex: 0 }]);

		expect(decideCalls.map(({ request, workerIndex }) => [request.session, request.round, workerIndex])).toEqual([
			[sent.session, 0, 0],
			[sent.session, 1, 0],
			[sent.session, 2, 0],
		]);
		expect(decideCalls.map(({ request }) => request.blocks.map(block => block.lane))).toEqual([
			[0, 1, 2, 3],
			[0, 1, 2],
			[0, 1, 2],
		]);
		for (const { request } of decideCalls) {
			for (const block of request.blocks) {
				expect(block).toEqual({ lane: block.lane, values: valuesOf(block.lane, request.round, 100), otherValues: expect.any(Uint8Array) });
			}
		}

		// Each block is its lane's gear at the run's seed, with its values kept.
		for (const { request } of blocks) {
			expect(request.raid!.parties[0].players[0].equipment).toEqual(gearOf(100 + laneOf(request)));
			expect(request.simOptions).toMatchObject({ iterations: 100, saveAllValues: true });
			expect(request.simOptions!.precision).toBeUndefined();
		}
		expect(new Set(blocks.map(({ request }) => request.requestId)).size).toBe(blocks.length);

		const steps = progress.map(pm => pm.rankingStep);
		expect(steps.at(-1)).toBe(BulkRankingStep.BulkRankingStepComplete);
		expect(progress.at(-1)!.finalBulkSimResult).toEqual(result);
		expect(steps.slice(0, -1).every(step => step === BulkRankingStep.BulkRankingStepNarrow || step === BulkRankingStep.BulkRankingStepSort)).toBe(true);
		const fractions = progress.slice(0, -1).map(pm => pm.completedIterations / pm.totalIterations);
		expect(fractions.every((fraction, i) => i === 0 || fraction >= fractions[i - 1])).toBe(true);
		// The last report reads what the ranking kept: the four lanes' round 0, then the three left in rounds 1 and 2, and none
		// of the blocks lane 3 ran ahead of its drop.
		expect(progress.at(-2)).toMatchObject({ completedIterations: 1000, totalIterations: 1000, projectedIterations: 1000, completedSims: 4, totalSims: 4 });
		for (const pm of progress.slice(0, -1)) expect(pm.projectedIterations).toBeGreaterThanOrEqual(pm.totalIterations);
		// The session opened with a count, so no report carries a ± or a target.
		for (const pm of progress) expect(pm).toMatchObject({ precisionError: 0, precisionTarget: 0 });
	});

	it('carries the ± and the order’s settled and total pairs from the last decision and the target the session opened with in both steps, the ± from the first decision on', async () => {
		const decided = [
			{ errorPct: 0.5, settledPairs: 0, totalPairs: 0 },
			{ errorPct: 0.35, settledPairs: 1, totalPairs: 2 },
			{ errorPct: 0.18, settledPairs: 2, totalPairs: 2 },
		];
		const { workerPool, pool } = makePool(3, decideRequest => ({ ...threeRounds(decideRequest), ...decided[decideRequest.round] }));
		pool.bulkRankingOpen.mockResolvedValueOnce(
			BulkRankingOpenResult.create({
				lanes: 4,
				maxIterations: 300,
				projectedIterations: 1200n,
				step: BulkRankingStep.BulkRankingStepNarrow,
				targetErrorPct: 0.2,
			}),
		);
		const clock = advancingClock();
		const progress: ProgressMetrics[] = [];
		await runConcurrentBulkSim(bulkRequest(3), workerPool, pm => progress.push(pm), newSignals());
		clock.mockRestore();

		const running = progress.slice(0, -1);
		const narrowing = running.filter(pm => pm.rankingStep === BulkRankingStep.BulkRankingStepNarrow);
		const sorting = running.filter(pm => pm.rankingStep === BulkRankingStep.BulkRankingStepSort);
		expect(narrowing.length).toBeGreaterThan(0);
		expect(sorting.length).toBeGreaterThan(0);
		// Round 0 is the one decision in the narrow step. Reports before it carry the target alone.
		for (const pm of narrowing) {
			expect([0, 0.5]).toContain(pm.precisionError);
			expect(pm).toMatchObject({ precisionTarget: 0.2, settledPairs: 0, totalPairs: 0 });
		}
		expect(narrowing.some(pm => pm.precisionError === 0.5)).toBe(true);
		for (const pm of sorting) {
			expect(decided.slice(1)).toContainEqual({ errorPct: pm.precisionError, settledPairs: pm.settledPairs, totalPairs: pm.totalPairs });
			expect(pm.precisionTarget).toBe(0.2);
		}
		expect(sorting.some(pm => pm.settledPairs === 1)).toBe(true);
		expect(sorting.at(-1)).toMatchObject({ precisionError: 0.18, settledPairs: 2, totalPairs: 2 });
	});

	it('takes blocks of the next round for the lanes live while a decision waits on worker 0', async () => {
		let release!: () => void;
		const firstDecision = new Promise<void>(resolve => (release = resolve));
		const { workerPool, blocks, decideCalls } = makePool(2, async decideRequest => {
			if (decideRequest.round === 0) await firstDecision;
			return threeRounds(decideRequest);
		});
		const running = runConcurrentBulkSim(bulkRequest(3), workerPool, () => {}, newSignals());
		await vi.waitFor(() => expect(decideCalls).toHaveLength(1));
		// Every block of the three rounds starts while round 0's decision waits: no worker waits for it.
		await vi.waitFor(() => expect(blocks).toHaveLength(12));
		release();
		expect((await running).error).toBeUndefined();
		expect(decideCalls[0].blocksStarted).toBeGreaterThanOrEqual(4);
	});

	// Worker 0 serves its messages in the order they arrive, and a block shorter than a progress report runs to its end
	// before the next one, so a decision posted behind one of its blocks waits for that block.
	it('keeps the session’s worker off new blocks while a decision waits, which holds the others’ run-ahead', async () => {
		const events: Array<{ kind: 'block' | 'decideStart' | 'decideEnd'; worker?: number; round: number }> = [];
		let worker0 = Promise.resolve();
		const onWorker0 = <T>(work: () => Promise<T>) =>
			new Promise<T>(resolve => {
				worker0 = worker0.then(async () => resolve(await work()));
			});
		const blockOf = (request: RaidSimRequest) =>
			new Promise<RaidSimResult>(resolve =>
				setTimeout(
					() =>
						resolve(
							RaidSimResult.create({
								iterationsDone: 100,
								raidMetrics: { dps: { allValues: valuesOf(laneOf(request), roundOf(request, SEED), 100) } },
							}),
						),
					2,
				),
			);
		const lastRound = 15;
		const { workerPool, pool } = makePool(8, decideRequest =>
			decideRequest.round < lastRound ? { step: BulkRankingStep.BulkRankingStepSort } : { leave: [0, 1, 2], end: true, result: finalResult() },
		);
		pool.bulkRankingOpen.mockResolvedValueOnce(BulkRankingOpenResult.create({ lanes: 3, maxIterations: 5000, projectedIterations: 1600n }));
		pool.raidSimAsync.mockImplementation((request: RaidSimRequest, _onProgress: WorkerProgressCallback, _signals: SimSignals, workerIndex: number) => {
			events.push({ kind: 'block', worker: workerIndex, round: roundOf(request, SEED) });
			return workerIndex === 0 ? onWorker0(() => blockOf(request)) : blockOf(request);
		});
		const script = pool.bulkRankingDecide.getMockImplementation()!;
		pool.bulkRankingDecide.mockImplementation((decideRequest: BulkRankingDecideRequest, workerIndex: number) => {
			events.push({ kind: 'decideStart', round: decideRequest.round });
			return onWorker0(async () => {
				const decided = await script(decideRequest, workerIndex);
				events.push({ kind: 'decideEnd', round: decideRequest.round });
				return decided;
			});
		});

		const result = await runConcurrentBulkSim(bulkRequest(2), workerPool, () => {}, newSignals());
		expect(result.error).toBeUndefined();

		let pending = false;
		let decided = 0;
		let runAhead = 0;
		for (const event of events) {
			if (event.kind === 'decideStart') pending = true;
			if (event.kind === 'decideEnd') [pending, decided] = [false, event.round + 1];
			if (event.kind !== 'block') continue;
			expect(pending && event.worker === 0).toBe(false);
			runAhead = Math.max(runAhead, event.round - decided);
		}
		expect(decided).toBe(lastRound + 1);
		// Seven workers go on while a decision waits at most one block of worker 0: a few rounds of three lanes ahead (5, and 55
		// blocks for the 48 kept. With worker 0 taking blocks while its decisions wait, 32 rounds and 144 blocks).
		expect(runAhead).toBeLessThanOrEqual(6);
		expect(events.filter(event => event.kind === 'block').length).toBeLessThanOrEqual(3 * (lastRound + 1) + 12);
	});

	it('runs on a single worker, which takes the blocks and holds the session', async () => {
		const { workerPool, decideCalls, overlaps } = makePool(1, threeRounds);
		const result = await runConcurrentBulkSim(bulkRequest(3), workerPool, () => {}, newSignals());
		expect(result.error).toBeUndefined();
		expect(result.topResults).toEqual(finalResult().topResults);
		expect(decideCalls.map(({ request, workerIndex }) => [request.round, workerIndex])).toEqual([
			[0, 0],
			[1, 0],
			[2, 0],
		]);
		expect(overlaps()).toBe(0);
	});

	// As Extract in sim/core/bulk/ranking.go: the raid's DPS for DPS, else the first player's metric.
	it.each([
		PrecisionMetric.PrecisionMetricDps,
		PrecisionMetric.PrecisionMetricHps,
		PrecisionMetric.PrecisionMetricTps,
		PrecisionMetric.PrecisionMetricDtps,
		PrecisionMetric.PrecisionMetricTmi,
	])('sends the session the values of the metric the request ranks on (%i), and the others’ behind each other in metric order', async rankingMetric => {
		const { workerPool, decideCalls } = makePool(2, threeRounds);
		await runConcurrentBulkSim({ ...bulkRequest(3), rankingMetric }, workerPool, () => {}, newSignals());

		const [{ request }] = decideCalls;
		for (const block of request.blocks) {
			const metrics = metricsOf(block.lane, request.round);
			expect(block.values).toEqual(metrics[rankingMetric]);
			expect([...new Float64Array(block.otherValues.buffer)]).toEqual(metrics.filter((_, metric) => metric !== rankingMetric).flat());
		}
	});

	it('draws a seed for a request without one and runs every block and the session on it', async () => {
		const { workerPool, blocks, opened } = makePool(2, threeRounds);
		await runConcurrentBulkSim(bulkRequest(3, 0n), workerPool, () => {}, newSignals());
		const seed = opened[0].request.request!.baseRequest!.simOptions!.randomSeed;
		expect(seed).not.toBe(0n);
		expect(blocks.every(({ request }) => (request.simOptions!.randomSeed - seed) % 100n === 0n)).toBe(true);
	});

	it.each([
		['answers that the session is not open', async () => ({ error: ErrorOutcome.create({ message: 'Batch session "x" is not open in this worker.' }) })],
		[
			'stops before answering',
			async (): Promise<Partial<BulkRankingDecideResult>> => {
				throw new Error('Worker 0 stopped before answering bulkRankingDecide-1: the runtime exited.');
			},
		],
	])('ends the run with a plain error and frees the session when worker 0 %s', async (_, script) => {
		const { workerPool, blocks, aborted, closed } = makePool(3, script);
		const progress: ProgressMetrics[] = [];
		const result = await runConcurrentBulkSim(bulkRequest(3), workerPool, pm => progress.push(pm), newSignals());

		expect(result.error?.message).toMatch(/not open|stopped before answering/);
		expect(progress.at(-1)!.rankingStep).toBe(BulkRankingStep.BulkRankingStepError);
		expect(closed).toHaveLength(1);
		await vi.waitFor(() => expect(blocks.every(block => aborted.includes(block.request.requestId) || block.request.simOptions!.iterations > 0)).toBe(true));
	});

	it('stops at once on Stop, with every block aborted and the session freed', async () => {
		const { workerPool, blocks, aborted, closed } = makePool(3, threeRounds, { hold: true });
		const signals = newSignals();
		const running = runConcurrentBulkSim(bulkRequest(5), workerPool, () => {}, signals);
		await vi.waitFor(() => expect(blocks).toHaveLength(3));
		await signals.abort.trigger();
		const result = await running;

		expect(result.error?.type).toBe(ErrorOutcomeType.ErrorOutcomeAborted);
		expect(blocks.every(block => aborted.includes(block.request.requestId))).toBe(true);
		expect(closed).toHaveLength(1);
	});

	it('fails a request the session cannot open, and frees it', async () => {
		const { workerPool, pool, closed } = makePool(2, threeRounds);
		pool.bulkRankingOpen.mockResolvedValueOnce(
			BulkRankingOpenResult.create({ error: ErrorOutcome.create({ message: 'A Batch session needs the run’s seed.' }) }),
		);
		const result = await runConcurrentBulkSim(bulkRequest(2), workerPool, () => {}, newSignals());
		expect(result.error?.message).toBe('A Batch session needs the run’s seed.');
		expect(pool.raidSimAsync).not.toHaveBeenCalled();
		expect(closed).toHaveLength(1);
	});
});

describe('laneRequestOf', () => {
	const gearWithOffHand = (id: number) => {
		const gear = EquipmentSpec.create({ items: Array.from({ length: ItemSlot.ItemSlotRanged + 1 }, () => ({})) });
		gear.items[ItemSlot.ItemSlotOffHand].id = id;
		return gear;
	};

	it("fits the weapon stone to each lane's weapon and leaves the base request's alone", () => {
		const base = RaidSimRequest.create({
			raid: { parties: [{ players: [{ consumables: ConsumesSpec.create({ ohImbueId: ADAMANTITE_SHARPENING_STONE_ID }) }] }] },
		});
		const mace = laneRequestOf(base, gearWithOffHand(MACE));
		const sword = laneRequestOf(base, gearWithOffHand(SWORD));
		expect(mace.raid!.parties[0].players[0].consumables!.ohImbueId).toBe(ADAMANTITE_WEIGHTSTONE_ID);
		expect(sword.raid!.parties[0].players[0].consumables!.ohImbueId).toBe(ADAMANTITE_SHARPENING_STONE_ID);
		expect(base.raid!.parties[0].players[0].consumables!.ohImbueId).toBe(ADAMANTITE_SHARPENING_STONE_ID);
	});

	// The gem pass may regem a candidate after a meta flag was set on it, so the flag is decided from the gems the lane is
	// simmed with, and the candidate's own spec is left as it is.
	it('flags a meta gem off by the gems the lane is simmed with', () => {
		const base = RaidSimRequest.create({ raid: { parties: [{ players: [{}] }] } });
		const unmetMeta = EquipmentSpec.create({ items: [ItemSpec.create({ id: 1, gems: [UNMET_META] })] });
		const metMetaWithStaleFlag = EquipmentSpec.create({ items: [ItemSpec.create({ id: 1, gems: [301], metaGemDisabled: true })] });

		const metaGemDisabled = [unmetMeta, metMetaWithStaleFlag].map(
			gear => laneRequestOf(base, gear).raid!.parties[0].players[0].equipment!.items[ItemSlot.ItemSlotHead].metaGemDisabled,
		);

		expect(metaGemDisabled).toEqual([true, false]);
		expect(unmetMeta.items[ItemSlot.ItemSlotHead].metaGemDisabled).toBe(false);
		expect(metMetaWithStaleFlag.items[ItemSlot.ItemSlotHead].metaGemDisabled).toBe(true);
	});
});

describe('runConcurrentBulkSim before the ranking', () => {
	const gemmed = (gear: EquipmentSpec) => EquipmentSpec.create({ items: gear.items.map(item => ItemSpec.create({ ...item, gems: [7] })) });
	const optimized = [BulkGearCandidate.create({ index: 40, gear: gemmed(gearOf(101)) })];
	const constrainedRequest = () =>
		BulkSimRequest.create({
			...bulkRequest(4),
			reforgeRequest: ReforgeOptimizeRequest.create(),
			bulkSettings: { statConstraints: [{ value: 1 }] },
		});
	const gemEveryCandidate = (onCall = () => {}) =>
		vi.mocked(optimizeReforgeCandidates).mockImplementation(
			async request => (
				onCall(),
				{
					request: BulkSimRequest.create({
						...request,
						candidates: request.candidates.map(candidate => ({ index: candidate.index, gear: gemmed(candidate.gear!) })),
						optimizedCandidates: optimized,
					}),
					aborted: false,
				}
			),
		);

	it('gems the candidates, then checks the constraints on the gemmed gear, then ranks only the survivors', async () => {
		const calls: string[] = [];
		gemEveryCandidate(() => calls.push('reforge'));
		vi.mocked(filterBulkSimCandidatesByConstraints).mockImplementation(async (_request, candidates) => {
			calls.push('constraints');
			expect(candidates.every(candidate => candidate.gear.items[0].gems[0] === 7)).toBe(true);
			return { candidates: candidates.filter(candidate => candidate.index !== 42), skipped: 1 };
		});
		const { workerPool, pool, opened } = makePool(3, threeRounds);
		pool.bulkRankingOpen.mockImplementationOnce(async (request: BulkRankingOpenRequest, workerIndex: number) => {
			calls.push('open');
			opened.push({ request, workerIndex });
			return BulkRankingOpenResult.create({
				lanes: request.request!.candidates.length + 1,
				maxIterations: 300,
				projectedIterations: 1200n,
				step: BulkRankingStep.BulkRankingStepNarrow,
			});
		});
		const progress: ProgressMetrics[] = [];
		const result = await runConcurrentBulkSim(constrainedRequest(), workerPool, pm => progress.push(pm), newSignals());

		expect(result.error).toBeUndefined();
		expect(calls).toEqual(['reforge', 'constraints', 'open']);
		const ranked = opened[0].request.request!;
		expect(ranked.candidates.map(candidate => candidate.index)).toEqual([40, 41, 43]);
		expect(ranked.candidates.every(candidate => candidate.gear!.items[0].gems[0] === 7)).toBe(true);
		expect(ranked.reforgeRequest).toBeUndefined();
		expect(ranked.optimizedCandidates).toEqual([]);
		expect(result).toMatchObject({ optimizedCandidates: optimized, skippedByConstraints: 1, checkedByConstraints: 4 });
		expect(progress.at(-1)!.finalBulkSimResult).toEqual(result);
	});

	// The gem pre-pass keeps the equipped combination when it can regem it and drops it as the baseline when the
	// constraints leave it no gems, so the count leaves it out either way: a Fury warrior with three other heads read
	// "1 of 4" at one hit floor and "2 of 3" at the next.
	it('counts the same gear sets whether or not the gem pre-pass kept the equipped items, regemmed', async () => {
		gemEveryCandidate();
		vi.mocked(filterBulkSimCandidatesByConstraints).mockImplementation(async (_request, candidates) => ({
			candidates: candidates.filter(candidate => candidate.index !== 42),
			skipped: 1,
		}));
		// The head's meta gem, which the pre-pass keeps, and a neck it gems.
		const equipped = EquipmentSpec.create({ items: [ItemSpec.create({ id: 100, gems: [7] }), ItemSpec.create({ id: 50 })] });
		const withBaseline = (request: BulkSimRequest) => {
			request.baseRequest!.raid!.parties[0].players[0].equipment = equipped;
			return request;
		};
		const withEquipped = withBaseline(constrainedRequest());
		withEquipped.candidates.unshift(BulkGearCandidate.create({ index: 39, gear: equipped }));
		for (const request of [withEquipped, withBaseline(constrainedRequest())]) {
			const { workerPool } = makePool(2, threeRounds);
			const result = await runConcurrentBulkSim(request, workerPool, () => {}, newSignals());
			expect(result.error).toBeUndefined();
			expect(result).toMatchObject({ skippedByConstraints: 1, checkedByConstraints: 4 });
		}

		// Nor does it count the regemmed equipped items as skipped when they fail: the baseline shows them anyway.
		vi.mocked(filterBulkSimCandidatesByConstraints).mockImplementation(async (_request, candidates) => ({
			candidates: candidates.filter(candidate => candidate.index !== 39),
			skipped: 1,
		}));
		const { workerPool } = makePool(2, threeRounds);
		const result = await runConcurrentBulkSim(withEquipped, workerPool, () => {}, newSignals());
		expect(result).toMatchObject({ skippedByConstraints: 0, checkedByConstraints: 4 });
	});

	// A Batch Builds request sends its first gear set as a stand-in baseline and every gear set as a candidate.
	const buildsRequest = () => {
		const request = constrainedRequest();
		request.baselineFromCandidates = true;
		request.baseRequest!.raid!.parties[0].players[0].equipment = gearOf(101);
		return request;
	};

	it('takes a Builds request’s baseline from the lowest-index gemmed candidate the constraints keep, and counts every candidate', async () => {
		gemEveryCandidate();
		vi.mocked(filterBulkSimCandidatesByConstraints).mockImplementation(async (_request, candidates) => ({
			candidates: candidates.filter(candidate => candidate.index !== 40),
			skipped: 1,
		}));
		const ranked = BulkSimResult.create({ ...finalResult(), baseline: { candidateIndex: -1 } });
		const { workerPool, opened } = makePool(2, () => ({ leave: [0, 1, 2], end: true, result: ranked }));

		const result = await runConcurrentBulkSim(buildsRequest(), workerPool, () => {}, newSignals());

		expect(result.error).toBeUndefined();
		const sent = opened[0].request.request!;
		expect(sent.baseRequest!.raid!.parties[0].players[0].equipment).toEqual(gemmed(gearOf(102)));
		expect(sent.candidates.map(candidate => candidate.index)).toEqual([42, 43]);
		expect(result.baseline!.candidateIndex).toBe(41);
		expect(result).toMatchObject({ skippedByConstraints: 1, checkedByConstraints: 4 });
	});

	it('ends a Builds request whose every candidate failed a constraint with the counts and no ranking', async () => {
		gemEveryCandidate();
		vi.mocked(filterBulkSimCandidatesByConstraints).mockResolvedValue({ candidates: [], skipped: 4 });
		const { workerPool, opened } = makePool(2, threeRounds);
		const progress: ProgressMetrics[] = [];

		const result = await runConcurrentBulkSim(buildsRequest(), workerPool, pm => progress.push(pm), newSignals());

		expect(opened).toEqual([]);
		expect(result.error).toBeUndefined();
		expect(result.baseline).toBeUndefined();
		expect(result).toMatchObject({ optimizedCandidates: optimized, skippedByConstraints: 4, checkedByConstraints: 4 });
		expect(progress.at(-1)).toMatchObject({ rankingStep: BulkRankingStep.BulkRankingStepComplete, finalBulkSimResult: result });
	});

	it('refuses a setting that cannot finish before the gem pre-pass, as natively before the candidates are generated', async () => {
		for (const simOptions of [
			SimOptions.create({ iterations: 0, randomSeed: SEED }),
			SimOptions.create({ iterations: 100, randomSeed: SEED, precision: { targetErrorPct: 0 } }),
			SimOptions.create({ randomSeed: SEED, precision: { targetErrorPct: Number.NaN } }),
		]) {
			const request = constrainedRequest();
			request.baseRequest!.simOptions = simOptions;
			const { workerPool, pool } = makePool(2, threeRounds);
			const result = await runConcurrentBulkSim(request, workerPool, () => {}, newSignals());
			expect(result.error?.message).toMatch(simOptions.precision ? /SimPrecision\.target_error_pct/ : /SimOptions\.iterations/);
			expect(optimizeReforgeCandidates).not.toHaveBeenCalled();
			expect(pool.bulkRankingOpen).not.toHaveBeenCalled();
		}
	});

	it('ends a run whose constraint check fails before the ranking opens, with the gem pre-pass’s candidates', async () => {
		gemEveryCandidate();
		vi.mocked(filterBulkSimCandidatesByConstraints).mockResolvedValue({
			candidates: [],
			skipped: 0,
			error: ErrorOutcome.create({ message: 'stats failed' }),
		});
		const { workerPool, pool } = makePool(2, threeRounds);
		const result = await runConcurrentBulkSim(constrainedRequest(), workerPool, () => {}, newSignals());

		expect(result.error?.message).toBe('stats failed');
		expect(result.optimizedCandidates).toEqual(optimized);
		expect(pool.bulkRankingOpen).not.toHaveBeenCalled();
	});

	it('ends an aborted gem pre-pass with the candidates it optimized', async () => {
		vi.mocked(optimizeReforgeCandidates).mockImplementation(async request => ({
			request: BulkSimRequest.create({ ...request, optimizedCandidates: optimized }),
			aborted: true,
		}));
		const { workerPool, pool } = makePool(2, threeRounds);
		const result = await runConcurrentBulkSim(constrainedRequest(), workerPool, () => {}, newSignals());

		expect(result.error?.type).toBe(ErrorOutcomeType.ErrorOutcomeAborted);
		expect(result.optimizedCandidates).toEqual(optimized);
		expect(filterBulkSimCandidatesByConstraints).not.toHaveBeenCalled();
		expect(pool.bulkRankingOpen).not.toHaveBeenCalled();
	});
});
