import { ErrorOutcome, ProgressMetrics, RaidSimRequest, RaidSimResult, RaidSimResultCombinationCloseRequest, SimOptions } from '@generated/proto/api';
import { describe, expect, it, vi } from 'vitest';

import { advancingClock, heldBlockPool, openedSession, roundOf } from '../../testing/sim/held_blocks';
import { newSignals } from '../sim_signal_manager';
import { noop } from '../utils/misc';
import type { WorkerPool } from '../workers/worker_pool';
import { runFixedSim } from './fixed_sim';

const SEED = 1000n;

// A block's result: the raid's DPS and HPS are its seed in every iteration.
const blockResult = (request: RaidSimRequest) => {
	const seed = Number(request.simOptions!.randomSeed);
	const n = request.simOptions!.iterations;
	const metric = { avg: seed, aggregatorData: { n, sumSq: seed * seed * n } };
	return RaidSimResult.create({ iterationsDone: n, raidMetrics: { dps: metric, hps: metric, parties: [{ players: [{ dps: metric }] }] } });
};

// Blocks that end when the test ends them, or after `endAfter` milliseconds when it gives one.
const makePool = (workers: number, endAfter?: (request: RaidSimRequest) => number) => {
	const blocks = heldBlockPool(workers, { result: blockResult, endAfter });
	const pool = { ...blocks.pool, roundDecide: vi.fn() };
	return { ...blocks, pool, workerPool: pool as unknown as WorkerPool };
};

const countRequest = (iterations: number) =>
	RaidSimRequest.create({ requestId: 'run', simOptions: SimOptions.create({ iterations, randomSeed: SEED, debug: true, debugFirstIteration: true }) });

const seedsOf = (requests: RaidSimRequest[]) => requests.map(request => request.simOptions!.randomSeed);
const combinedSeeds = (pool: ReturnType<typeof makePool>['pool']) =>
	pool.raidSimResultCombinationAdd.mock.calls.map(([{ result }]) => result!.raidMetrics!.dps!.avg);
const closesOf = (pool: ReturnType<typeof makePool>['pool']) => pool.raidSimResultCombinationClose.mock.calls.map(([request]) => request);

describe('runFixedSim', () => {
	it.each([
		[12_500, 8, [1563, 1563, 1563, 1563, 1563, 1563, 1563, 1559]],
		[1000, 3, [334, 334, 332]],
	])(
		'issues %i iterations on %i workers as one block per worker, all at once, at the seed plus the block size per block, the last one shorter',
		async (count, workers, sizes) => {
			const { pool, workerPool, held } = makePool(workers);

			const run = runFixedSim(countRequest(count), workerPool, noop, newSignals());
			await vi.waitFor(() => expect(held).toHaveLength(workers));
			held.forEach(block => block.end());
			const result = await run;

			expect(seedsOf(held.map(({ request }) => request))).toEqual(sizes.map((_, k) => SEED + BigInt(k * sizes[0])));
			expect(held.map(({ request }) => request.simOptions!.iterations)).toEqual(sizes);
			expect(held.every(({ request }) => request.simOptions!.precision === undefined)).toBe(true);
			expect(pool.raidSimAsync.mock.calls.map(([, , , workerIndex]) => workerIndex).sort((a, b) => a! - b!)).toEqual(sizes.map((_, k) => k));
			expect(pool.raidSimAsync).toHaveBeenCalledTimes(workers);
			expect(result.iterationsDone).toBe(count);
		},
	);

	it('ends at the count and combines every block once, in round order, with no round decision', async () => {
		const { pool, workerPool, held } = makePool(3);

		const run = runFixedSim(countRequest(500), workerPool, noop, newSignals());
		await vi.waitFor(() => expect(held).toHaveLength(3));
		for (const k of [2, 1, 0]) held[k].end();
		const result = await run;

		expect(pool.raidSimResultCombinationOpen.mock.calls[0][0].debug).toBe(true);
		expect(combinedSeeds(pool)).toEqual([1000, 1167, 1334]);
		expect(closesOf(pool)).toEqual([RaidSimResultCombinationCloseRequest.create({ session: openedSession(pool) })]);
		expect(result.iterationsDone).toBe(500);
		expect(pool.raidSimAsync).toHaveBeenCalledTimes(3);
		expect(pool.roundDecide).not.toHaveBeenCalled();
	});

	it('covers the same iterations on any worker count: consecutive seeds from the request seed, the counts summing to the count', async () => {
		for (const workers of [1, 3, 8]) {
			// Later blocks end first, so the order they finish in differs from the round order.
			const { pool, workerPool } = makePool(workers, request => 20 - roundOf(request, SEED));
			await runFixedSim(countRequest(1150), workerPool, noop, newSignals());
			const blocks = pool.raidSimAsync.mock.calls
				.map(([request]) => ({ seed: request.simOptions!.randomSeed, iterations: request.simOptions!.iterations }))
				.sort((a, b) => Number(a.seed - b.seed));

			expect(blocks).toHaveLength(workers);
			expect(blocks[0].seed).toBe(SEED);
			blocks.slice(1).forEach((block, k) => expect(block.seed).toBe(blocks[k].seed + BigInt(blocks[k].iterations)));
			expect(blocks.reduce((total, { iterations }) => total + iterations, 0)).toBe(1150);
			expect(combinedSeeds(pool)).toEqual(blocks.map(({ seed }) => Number(seed)));
		}
	});

	it('reports from the first block report on against the count, never falling, with the average of every block counted', async () => {
		const { workerPool, held } = makePool(3);
		const clock = advancingClock();
		const onProgress = vi.fn();

		const run = runFixedSim(countRequest(500), workerPool, onProgress, newSignals());
		await vi.waitFor(() => expect(held).toHaveLength(3));
		expect(onProgress).not.toHaveBeenCalled();
		held[2].report(40, 900, 90);
		expect(onProgress.mock.calls[0][0]).toEqual(ProgressMetrics.create({ completedIterations: 40, totalIterations: 500, totalSims: 1, dps: 900, hps: 90 }));
		held[1].report(100, 1100, 110);
		held[1].end();
		held[0].end();
		held[2].end();
		const result = await run;
		clock.mockRestore();

		const reports: ProgressMetrics[] = onProgress.mock.calls.map(([pm]) => pm);
		const running = reports.slice(0, -1);
		for (const [i, { completedIterations, totalIterations, precisionTarget }] of running.entries()) {
			expect(totalIterations).toBe(500);
			expect(precisionTarget).toBe(0);
			if (i) expect(completedIterations).toBeGreaterThanOrEqual(running[i - 1].completedIterations);
		}
		const average = (1000 * 167 + 1167 * 167 + 1334 * 166) / 500;
		expect(running.at(-1)).toMatchObject({
			completedIterations: 500,
			totalIterations: 500,
			dps: expect.closeTo(average, 9),
			hps: expect.closeTo(average, 9),
		});
		expect(reports.at(-1)).toMatchObject({ completedIterations: 500, totalIterations: 500, dps: expect.closeTo(average, 9), finalRaidResult: result });
		expect(result.errorPct).toBe(0);
	});

	it('fails with the first block error once the rounds before it are in, aborts the blocks in flight and drops the session', async () => {
		const { pool, workerPool, held, aborted } = makePool(4);
		const failure = ErrorOutcome.create({ message: 'block failed' });
		const onProgress = vi.fn();
		vi.spyOn(console, 'error').mockImplementation(() => {});

		const run = runFixedSim(countRequest(1000), workerPool, onProgress, newSignals());
		await vi.waitFor(() => expect(held).toHaveLength(4));
		held[1].end(RaidSimResult.create({ error: failure }));
		held[2].end(RaidSimResult.create({ error: ErrorOutcome.create({ message: 'later block failed' }) }));
		held[0].end();
		const result = await run;
		vi.mocked(console.error).mockRestore();

		expect(result.error).toEqual(failure);
		expect(onProgress.mock.calls.at(-1)![0].finalRaidResult.error).toEqual(failure);
		expect(aborted).toEqual([held[3].request.requestId]);
		expect(combinedSeeds(pool)).toEqual([1000]);
		expect(closesOf(pool)).toEqual([RaidSimResultCombinationCloseRequest.create({ session: openedSession(pool), drop: true })]);
	});
});
