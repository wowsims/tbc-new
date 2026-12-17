import {
	ErrorOutcome,
	PrecisionMetric,
	PresimResolveResult,
	ProgressMetrics,
	RaidSimRequest,
	RaidSimResult,
	RaidSimResultCombinationCloseRequest,
	RoundBlock,
	RoundDecideRequest,
	RoundDecideResult,
	RoundState,
	SimOptions,
	SimPrecision,
	UnitMetrics,
} from '@generated/proto/api';
import { describe, expect, it, vi } from 'vitest';

import { advancingClock, type HeldBlock, heldBlockPool, openedSession, settle } from '../../testing/sim/held_blocks';
import { newSignals } from '../sim_signal_manager';
import { noop } from '../utils/misc';
import type { WorkerPool } from '../workers/worker_pool';
import { runPrecisionTargetSim } from './precision_target_sim';

const SEED = 1000n;

// A block's result, its metrics keyed by seed: dps avg is the seed, hps avg the seed plus 1, threat avg the seed plus 2.
// The raid's DPS and HPS are the seed in every iteration.
const blockResult = (request: RaidSimRequest) => {
	const seed = Number(request.simOptions!.randomSeed);
	const n = request.simOptions!.iterations;
	const metric = (avg: number) => ({ avg, aggregatorData: { n, sumSq: avg * avg * n } });
	return RaidSimResult.create({
		iterationsDone: n,
		raidMetrics: {
			dps: metric(seed),
			hps: metric(seed),
			parties: [{ players: [{ name: 'player', actions: [{}], dps: metric(seed), hps: metric(seed + 1), threat: metric(seed + 2) }] }],
		},
	});
};

// Blocks that end when the test ends them, under a roundDecide that ends the run once stopAt rounds or the cap are in.
const makePool = (workers: number, stopAt: number) => {
	const blocks = heldBlockPool(workers, { result: blockResult });
	const pool = {
		...blocks.pool,
		roundDecide: vi.fn(async ({ rule, round }: RoundDecideRequest, _workerIndex?: number) =>
			RoundDecideResult.create({
				state: RoundState.create({ rounds: round + 1 }),
				end: round + 1 >= stopAt || (round + 1) * 100 >= rule!.maxIterations,
				precisionError: (round + 1) / 20,
				projectedIterations: BigInt(100 * (stopAt + 2)),
			}),
		),
	};
	return { ...blocks, pool, workerPool: pool as unknown as WorkerPool };
};

const targetRequest = (iterations: number, metric = PrecisionMetric.PrecisionMetricDps) =>
	RaidSimRequest.create({
		requestId: 'run',
		simOptions: SimOptions.create({
			iterations,
			randomSeed: SEED,
			debug: true,
			debugFirstIteration: true,
			precision: SimPrecision.create({ targetErrorPct: 0.1, metric }),
		}),
	});

// A tank whose healing model has no rate of its own, which the presim works out.
const presimRequest = (iterations: number) =>
	RaidSimRequest.create({ ...targetRequest(iterations), raid: { parties: [{ players: [{ healingModel: { hps: 0, cadenceSeconds: 2 } }] }] } });

// The pool's next decision is held until the returned function returns it.
const holdNextDecision = (pool: ReturnType<typeof makePool>['pool']) => {
	let returnDecision = noop;
	pool.roundDecide.mockImplementationOnce(
		({ round }) => new Promise(resolve => (returnDecision = () => resolve(RoundDecideResult.create({ state: RoundState.create({ rounds: round + 1 }) })))),
	);
	return () => returnDecision();
};

const seedsOf = (blocks: HeldBlock[]) => blocks.map(({ request }) => request.simOptions!.randomSeed);
const decidedRounds = (pool: ReturnType<typeof makePool>['pool']) => pool.roundDecide.mock.calls.map(([request]) => request.round);
const combinedSeeds = (pool: ReturnType<typeof makePool>['pool']) =>
	pool.raidSimResultCombinationAdd.mock.calls.map(([{ result }]) => result!.raidMetrics!.dps!.avg);
const closesOf = (pool: ReturnType<typeof makePool>['pool']) => pool.raidSimResultCombinationClose.mock.calls.map(([request]) => request);
const dropped = (pool: ReturnType<typeof makePool>['pool']) => RaidSimResultCombinationCloseRequest.create({ session: openedSession(pool), drop: true });

describe('runPrecisionTargetSim', () => {
	it('hands a target that cannot run whole to one worker, with its precision, and runs no block, presim or session of its own', async () => {
		for (const targetErrorPct of [0, -0.5, NaN]) {
			const { pool, workerPool, held } = makePool(8, 20);
			const request = presimRequest(10_000);
			request.simOptions!.precision!.targetErrorPct = targetErrorPct;
			const refused = RaidSimResult.create({ error: ErrorOutcome.create({ message: 'refused' }) });

			const run = runPrecisionTargetSim(request, workerPool, noop, newSignals());
			await vi.waitFor(() => expect(held).toHaveLength(1));
			held[0].end(refused);

			expect(await run).toBe(refused);
			expect(held[0].request).toBe(request);
			expect(held[0].workerIndex).toBeUndefined();
			expect(pool.resolvePresims).not.toHaveBeenCalled();
			expect(pool.roundDecide).not.toHaveBeenCalled();
			expect(pool.raidSimResultCombinationOpen).not.toHaveBeenCalled();
		}
	});

	it('keeps every worker busy, each taking its next block once its decision returns', async () => {
		const { pool, workerPool, held } = makePool(8, 20);
		const returnDecision = holdNextDecision(pool);

		runPrecisionTargetSim(targetRequest(10_000), workerPool, noop, newSignals());
		await vi.waitFor(() => expect(held).toHaveLength(8));
		expect(seedsOf(held)).toEqual([0, 1, 2, 3, 4, 5, 6, 7].map(k => SEED + BigInt(100 * k)));
		expect(held.map(({ workerIndex }) => workerIndex)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
		expect(new Set(held.map(({ request }) => request.requestId)).size).toBe(8);
		for (const { request } of held) {
			expect(request.simOptions!.iterations).toBe(100);
			expect(request.simOptions!.precision).toBeUndefined();
		}
		expect(held.map(({ request }) => request.simOptions!.debugFirstIteration)).toEqual([true, false, false, false, false, false, false, false]);

		held[3].end();
		await vi.waitFor(() => expect(held).toHaveLength(9));
		expect(held[8]).toMatchObject({ workerIndex: 3, request: { simOptions: { randomSeed: SEED + 800n } } });
		expect(pool.roundDecide).not.toHaveBeenCalled();
		held[0].end();
		await vi.waitFor(() => expect(pool.roundDecide).toHaveBeenCalledTimes(1));
		expect(pool.roundDecide.mock.calls[0][1]).toBe(0);
		await settle();
		expect(held).toHaveLength(9);

		returnDecision();
		await vi.waitFor(() => expect(held).toHaveLength(10));
		expect(held[9]).toMatchObject({ workerIndex: 0, request: { simOptions: { randomSeed: SEED + 900n } } });
	});

	it("ends one worker's decisions before the next worker's begin, each round on the worker whose block completed it", async () => {
		const { pool, workerPool, held } = makePool(3, 20);
		const returnDecision = holdNextDecision(pool);

		runPrecisionTargetSim(targetRequest(10_000), workerPool, noop, newSignals());
		await vi.waitFor(() => expect(held).toHaveLength(3));
		held[0].end();
		await vi.waitFor(() => expect(pool.roundDecide).toHaveBeenCalledTimes(1));
		held[1].end();
		await settle();
		expect(pool.roundDecide).toHaveBeenCalledTimes(1);
		expect(held).toHaveLength(3);

		returnDecision();
		await vi.waitFor(() => expect(held).toHaveLength(5));
		expect(decidedRounds(pool)).toEqual([0, 1]);
		expect(pool.roundDecide.mock.calls.map(([, workerIndex]) => workerIndex)).toEqual([0, 1]);
	});

	it('decides the rounds in block order, each with the last state and the one metric the rule reads', async () => {
		const { pool, workerPool, held } = makePool(3, 20);

		runPrecisionTargetSim(targetRequest(10_000), workerPool, noop, newSignals());
		await vi.waitFor(() => expect(held).toHaveLength(3));
		held[1].end();
		await vi.waitFor(() => expect(held).toHaveLength(4));
		expect(pool.roundDecide).not.toHaveBeenCalled();
		held[0].end();
		await vi.waitFor(() => expect(pool.roundDecide).toHaveBeenCalledTimes(2));
		held[2].end();
		await vi.waitFor(() => expect(pool.roundDecide).toHaveBeenCalledTimes(3));

		expect(decidedRounds(pool)).toEqual([0, 1, 2]);
		expect(pool.roundDecide.mock.calls.map(([request]) => request.state?.rounds)).toEqual([undefined, 1, 2]);
		const last = pool.roundDecide.mock.calls[2][0];
		expect(last).toMatchObject({ live: [0], rule: { maxIterations: 10_000, sim: { targetErrorPct: 0.1 } } });
		expect(last.blocks).toEqual([RoundBlock.create({ lane: 0, player: { dps: { avg: 1200, aggregatorData: { n: 100, sumSq: 1200 * 1200 * 100 } } } })]);
	});

	it('caps the rule at Max thousand iterations for a request with a Max and no count', async () => {
		const { pool, workerPool, held } = makePool(2, 1);
		const request = targetRequest(0);
		request.simOptions!.precision!.maxIterationMultiplier = 5;

		const run = runPrecisionTargetSim(request, workerPool, noop, newSignals());
		await vi.waitFor(() => expect(held).toHaveLength(2));
		held.forEach(block => block.end());
		await run;

		expect(held.map(({ request }) => request.simOptions!.iterations)).toEqual([100, 100]);
		expect(pool.roundDecide.mock.calls[0][0].rule!.maxIterations).toBe(5000);
	});

	it.each([
		['hps', PrecisionMetric.PrecisionMetricHps, 1001],
		['threat', PrecisionMetric.PrecisionMetricTps, 1002],
	] as const)('sends the metric the precision names with the rule, and only %s of each block', async (field, metric, avg) => {
		const { pool, workerPool, held } = makePool(1, 1);
		const run = runPrecisionTargetSim(targetRequest(10_000, metric), workerPool, noop, newSignals());
		await vi.waitFor(() => expect(held).toHaveLength(1));
		held[0].end();
		await run;
		const [request] = pool.roundDecide.mock.calls[0];
		expect(request.rule!.sim).toMatchObject({ metric, targetErrorPct: 0.1 });
		expect(request.blocks[0].player).toEqual(UnitMetrics.create({ [field]: { avg, aggregatorData: { n: 100, sumSq: avg * avg * 100 } } }));
	});

	it('stops and combines only the decided rounds, and ends its progress on their count', async () => {
		const { pool, workerPool, held } = makePool(8, 6);
		const onProgress = vi.fn();

		const run = runPrecisionTargetSim(targetRequest(10_000), workerPool, onProgress, newSignals());
		await vi.waitFor(() => expect(held).toHaveLength(8));
		held[6].report(100);
		held[7].report(100);
		for (const k of [5, 4, 3, 2, 1, 0, 6]) held[k].end();
		const result = await run;

		expect(decidedRounds(pool)).toEqual([0, 1, 2, 3, 4, 5]);
		expect(pool.raidSimResultCombinationOpen.mock.calls[0][0].debug).toBe(true);
		expect(combinedSeeds(pool)).toEqual([1000, 1100, 1200, 1300, 1400, 1500]);
		expect(closesOf(pool)).toEqual([RaidSimResultCombinationCloseRequest.create({ session: openedSession(pool) })]);
		expect(result).toMatchObject({ iterationsDone: 600, errorPct: 0.3 });
		expect(onProgress.mock.calls.at(-2)![0]).toMatchObject({ completedIterations: 600, totalIterations: 600, precisionError: 0.3, precisionTarget: 0.1 });
		expect(onProgress.mock.calls.at(-1)![0]).toMatchObject({ finalRaidResult: result, precisionError: 0.3, precisionTarget: 0.1 });
	});

	it('reports the count against the cap with the target alone until block 0 is decided, then the last round’s ±, and throughout the average of every block counted', async () => {
		const { pool, workerPool, held } = makePool(4, 20);
		const clock = advancingClock();
		const onProgress = vi.fn();

		runPrecisionTargetSim(targetRequest(10_000), workerPool, onProgress, newSignals());
		await vi.waitFor(() => expect(held).toHaveLength(4));
		held[2].report(40, 900, 90);
		expect(onProgress.mock.calls.at(-1)![0]).toEqual(
			ProgressMetrics.create({ completedIterations: 40, totalIterations: 10_000, totalSims: 1, dps: 900, hps: 90, precisionTarget: 0.1 }),
		);
		held[1].end();
		await vi.waitFor(() => expect(held).toHaveLength(5));
		await settle();
		// Block 1's 100 at its result's 1100 and block 2's 40 as it reported them.
		const beforeFirstDecision: ProgressMetrics = onProgress.mock.calls.at(-1)![0];
		expect(beforeFirstDecision).toMatchObject({ completedIterations: 140, totalIterations: 10_000, precisionError: 0 });
		expect(beforeFirstDecision.dps).toBeCloseTo((100 * 1100 + 40 * 900) / 140);
		expect(beforeFirstDecision.hps).toBeCloseTo((100 * 1100 + 40 * 90) / 140);
		const beforeDecision = onProgress.mock.calls.length;
		held[0].end();
		await vi.waitFor(() => expect(pool.roundDecide).toHaveBeenCalledTimes(2));
		await vi.waitFor(() => expect(onProgress).toHaveBeenCalledTimes(beforeDecision + 1));
		clock.mockRestore();

		// The pool's rule projects 2200. Block 2's 40 counts as it ran, at the averages it reported.
		expect(onProgress.mock.calls.at(-1)![0]).toMatchObject({
			completedIterations: 240,
			totalIterations: 2200,
			completedSims: 0,
			totalSims: 1,
			dps: (100 * 1000 + 100 * 1100 + 40 * 900) / 240,
			hps: (100 * 1000 + 100 * 1100 + 40 * 90) / 240,
			precisionError: 0.1,
			precisionTarget: 0.1,
		});
	});

	it('forecasts its total from the spread the running blocks report, before block 0 is decided, and says so', async () => {
		const { workerPool, held } = makePool(4, 20);
		const clock = advancingClock();
		const onProgress = vi.fn();

		runPrecisionTargetSim(targetRequest(10_000), workerPool, onProgress, newSignals());
		await vi.waitFor(() => expect(held).toHaveLength(4));
		// 80 iterations at a mean of 1000 and a spread of 10: three such blocks pass the forecast floor of 200.
		const sumSq = 80 * (10 * 10 + 1000 * 1000);
		held[1].report(80, 1000, 0, sumSq);
		held[2].report(80, 1000, 0, sumSq);
		expect(onProgress.mock.calls.at(-1)![0]).toMatchObject({ completedIterations: 160, totalIterations: 10_000, projectedIterations: 0 });
		held[3].report(80, 1000, 0, sumSq);
		clock.mockRestore();

		// ±0.127 % over 240 iterations against 0.1 % asks for 400, which the floor of 1,000 holds.
		expect(onProgress.mock.calls.at(-1)![0]).toMatchObject({
			completedIterations: 240,
			totalIterations: 1000,
			projectedIterations: 1000,
			precisionError: 0,
			dps: 1000,
		});
	});

	// The runner holds any fraction it has shown, so one shown against the floor while 16 blocks report would hold.
	it('shows the first decision against what the rule projects, however much the running blocks reported against the cap before it', async () => {
		const { workerPool, held } = makePool(16, 37);
		const clock = advancingClock();
		const onProgress = vi.fn();

		runPrecisionTargetSim(targetRequest(10_000), workerPool, onProgress, newSignals());
		await vi.waitFor(() => expect(held).toHaveLength(16));
		for (const block of held.slice(1)) block.report(90);
		expect(onProgress.mock.calls.at(-1)![0]).toMatchObject({ completedIterations: 1350, totalIterations: 10_000 });
		const beforeDecision = onProgress.mock.calls.length;
		held[0].end();
		await vi.waitFor(() => expect(onProgress).toHaveBeenCalledTimes(beforeDecision + 1));
		clock.mockRestore();

		// Block 0's 100 and the 15 running blocks' 90 each, of the 3900 the pool's rule projects.
		expect(onProgress.mock.calls.at(-1)![0]).toMatchObject({ completedIterations: 1450, totalIterations: 3900 });
	});

	it('only moves the progress forward when the projection rises', async () => {
		const { pool, workerPool, held } = makePool(1, 20);
		for (const projectedIterations of [1000n, 400n, 6000n, 500n])
			pool.roundDecide.mockImplementationOnce(async ({ round }) =>
				RoundDecideResult.create({ state: RoundState.create({ rounds: round + 1 }), projectedIterations }),
			);
		const clock = advancingClock();
		const onProgress = vi.fn();

		runPrecisionTargetSim(targetRequest(10_000), workerPool, onProgress, newSignals());
		for (let k = 0; k < 4; k++) {
			await vi.waitFor(() => expect(held).toHaveLength(k + 1));
			held[k].end();
			await vi.waitFor(() => expect(onProgress).toHaveBeenCalledTimes(k + 1));
		}
		clock.mockRestore();

		const shown = onProgress.mock.calls.map(([{ completedIterations, totalIterations }]) => [completedIterations, totalIterations]);
		expect(shown).toEqual([
			[100, 1000],
			[200, 400],
			[300, 600],
			[400, 500],
		]);
	});

	it('returns the presim error and runs no block', async () => {
		const { pool, workerPool } = makePool(2, 20);
		const failure = ErrorOutcome.create({ message: 'presim failed' });
		pool.resolvePresims.mockResolvedValue(PresimResolveResult.create({ error: failure }));
		const onProgress = vi.fn();

		const result = await runPrecisionTargetSim(presimRequest(10_000), workerPool, onProgress, newSignals());

		expect(result.error).toEqual(failure);
		expect(pool.raidSimAsync).not.toHaveBeenCalled();
		// As natively, a presim that fails is never announced done: the error's message follows the announcement.
		expect(onProgress.mock.calls.map(([pm]) => [pm.presimRunning, pm.finalRaidResult?.error])).toEqual([
			[true, undefined],
			[false, failure],
		]);
	});

	it('ends with an error and drops the session when the progress callback throws', async () => {
		const { pool, workerPool, held, aborted } = makePool(2, 20);
		const onProgress = vi.fn(() => {
			throw new Error('progress failed');
		});

		const run = runPrecisionTargetSim(targetRequest(10_000), workerPool, onProgress, newSignals());
		await vi.waitFor(() => expect(held).toHaveLength(2));
		held[0].end();
		const result = await run;

		expect(result.error?.message).toBe('progress failed');
		expect(aborted).toEqual([held[1].request.requestId]);
		expect(closesOf(pool)).toEqual([dropped(pool)]);
	});

	it('aborts the blocks in flight when the rule ends the run', async () => {
		const { workerPool, held, aborted } = makePool(4, 2);

		const run = runPrecisionTargetSim(targetRequest(10_000), workerPool, noop, newSignals());
		await vi.waitFor(() => expect(held).toHaveLength(4));
		held[2].end();
		await vi.waitFor(() => expect(held).toHaveLength(5));
		held[0].end();
		held[1].end();
		await run;

		// Worker 0 takes round 5 once its decision of round 0 returns, before worker 1's block of round 1 stops the run.
		const running = held.filter(block => !block.ended).map(({ request }) => request.requestId);
		expect(running).toHaveLength(3);
		expect(aborted.sort()).toEqual(running.sort());
	});

	it('returns the first block error once the rounds before it are decided, never decides its round and drops the session', async () => {
		const { pool, workerPool, held } = makePool(3, 20);
		const failure = ErrorOutcome.create({ message: 'block failed' });

		const run = runPrecisionTargetSim(targetRequest(10_000), workerPool, noop, newSignals());
		await vi.waitFor(() => expect(held).toHaveLength(3));
		held[1].end(RaidSimResult.create({ error: failure }));
		held[2].end(RaidSimResult.create({ error: ErrorOutcome.create({ message: 'later block failed' }) }));
		await vi.waitFor(() => expect(held).toHaveLength(5));
		expect(pool.roundDecide).not.toHaveBeenCalled();
		held[0].end();
		const result = await run;

		expect(result.error).toEqual(failure);
		expect(decidedRounds(pool)).toEqual([0]);
		expect(combinedSeeds(pool)).toEqual([1000]);
		expect(closesOf(pool)).toEqual([dropped(pool)]);
	});

	// The cases of TestPrecisionTargetForecastsFromTheSumsOfTheBlocks in sim/core/rounds/precision_target_test.go, the
	// sums reported by blocks of 100 iterations, or 99 for the last of 199, at a mean of 1000.
	it.each([
		['the projection in whole blocks', PrecisionMetric.PrecisionMetricDps, 100_000, 400, 100, 0, 9700],
		['held at the cap', PrecisionMetric.PrecisionMetricDps, 5000, 400, 100, 0, 5000],
		['held at the floor', PrecisionMetric.PrecisionMetricDps, 100_000, 400, 1, 0, 1000],
		['none under the forecast floor', PrecisionMetric.PrecisionMetricDps, 100_000, 199, 100, 0, 0],
		['none with no spread', PrecisionMetric.PrecisionMetricDps, 100_000, 400, 0, 0, 0],
		['the healing sums for HPS', PrecisionMetric.PrecisionMetricHps, 100_000, 400, 1, 100, 9700],
		['none for a metric not reported', PrecisionMetric.PrecisionMetricTps, 100_000, 400, 100, 100, 0],
	])('forecasts its total from the blocks it runs: %s', async (_name, metric, maxIterations, n, dpsStdev, hpsStdev, want) => {
		const { workerPool, held } = makePool(4, 20);
		const clock = advancingClock();
		const onProgress = vi.fn();
		const request = targetRequest(maxIterations, metric);
		request.simOptions!.precision!.targetErrorPct = 0.2;

		runPrecisionTargetSim(request, workerPool, onProgress, newSignals());
		await vi.waitFor(() => expect(held).toHaveLength(4));
		const sumSq = (iterations: number, stdev: number) => iterations * (stdev * stdev + 1000 * 1000);
		for (let done = 0, k = 0; done < n; k++) {
			const iterations = Math.min(100, n - done);
			held[k].report(iterations, 1000, 1000, sumSq(iterations, dpsStdev), sumSq(iterations, hpsStdev));
			done += iterations;
		}
		clock.mockRestore();

		expect(onProgress.mock.calls.at(-1)![0]).toMatchObject({ completedIterations: n, projectedIterations: want });
	});
});
