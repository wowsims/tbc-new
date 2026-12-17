import {
	ErrorOutcome,
	ErrorOutcomeType,
	PresimResolveResult,
	ProgressMetrics,
	RaidSimRequest,
	RaidSimResult,
	RaidSimResultCombinationAddResult,
	RaidSimResultCombinationCloseRequest,
	RaidSimResultCombinationOpenRequest,
	RaidSimResultCombinationOpenResult,
	RoundDecideRequest,
	RoundDecideResult,
	RoundState,
	SimOptions,
	SimPrecision,
} from '@generated/proto/api';
import type { HealingModel } from '@generated/proto/common';
import { describe, expect, it, vi } from 'vitest';

import { heldBlockPool, openedSession, settle } from '../../testing/sim/held_blocks';
import { newSignals } from '../sim_signal_manager';
import { noop } from '../utils/misc';
import type { WorkerPool } from '../workers/worker_pool';
import { runFixedSim } from './fixed_sim';
import { runPrecisionTargetSim } from './precision_target_sim';

// A block's result: the raid's DPS and HPS and the player's DPS are its seed in every iteration.
const blockResult = (request: RaidSimRequest) => {
	const seed = Number(request.simOptions!.randomSeed);
	const n = request.simOptions!.iterations;
	const metric = { avg: seed, aggregatorData: { n, sumSq: seed * seed * n } };
	return RaidSimResult.create({ iterationsDone: n, raidMetrics: { dps: metric, hps: metric, parties: [{ players: [{ dps: metric }] }] } });
};

// Blocks that end when the test ends them, under a rule that never ends the run.
const makePool = (workers: number) => {
	const blocks = heldBlockPool(workers, { result: blockResult });
	const pool = {
		...blocks.pool,
		roundDecide: vi.fn(async ({ round }: RoundDecideRequest, _workerIndex?: number) =>
			RoundDecideResult.create({ state: RoundState.create({ rounds: round + 1 }) }),
		),
	};
	return { ...blocks, pool, workerPool: pool as unknown as WorkerPool };
};

type Pool = ReturnType<typeof makePool>['pool'];
const closed = (pool: Pool) => RaidSimResultCombinationCloseRequest.create({ session: openedSession(pool) });
const dropped = (pool: Pool) => RaidSimResultCombinationCloseRequest.create({ session: openedSession(pool), drop: true });

// The pool's next open is held until the returned function answers it with `opened`.
const holdOpen = (pool: Pool, opened = RaidSimResultCombinationOpenResult.create()) => {
	let answer = noop;
	pool.raidSimResultCombinationOpen.mockImplementationOnce(() => new Promise(resolve => (answer = () => resolve(opened))));
	return () => answer();
};

// Each run announces its presim against its total: the fixed run's count, the target's floor of 1,000 below its cap.
describe.each([
	['fixed', runFixedSim, SimOptions.create({ iterations: 500, randomSeed: 1000n }), 500],
	[
		'target',
		runPrecisionTargetSim,
		SimOptions.create({ iterations: 10_000, randomSeed: 1000n, precision: SimPrecision.create({ targetErrorPct: 0.1 }) }),
		1000,
	],
] as const)('the %s single sim', (_name, runSim, simOptions, presimTotal) => {
	const request = (healingModel?: Partial<HealingModel>) =>
		RaidSimRequest.create({ requestId: 'run', simOptions, raid: healingModel ? { parties: [{ players: [{ healingModel }] }] } : undefined });
	// Three blocks of 100 on three workers, whichever the run.
	const threeBlocks = () => RaidSimRequest.create({ requestId: 'run', simOptions: { ...simOptions, iterations: 300, debug: true } });

	it('opens one session on worker 0, hands it each block as the worker returned it once its round is decided, and returns what close returns', async () => {
		const { pool, workerPool, held } = makePool(3);
		const combined = RaidSimResult.create({ iterationsDone: 300 });
		pool.raidSimResultCombinationClose.mockResolvedValueOnce(combined);

		const run = runSim(threeBlocks(), workerPool, noop, newSignals());
		await vi.waitFor(() => expect(held).toHaveLength(3));
		const blocks = held.map(({ request }) => blockResult(request));
		held[1].end(blocks[1]);
		await settle();
		expect(pool.raidSimResultCombinationAdd).not.toHaveBeenCalled();
		held[0].end(blocks[0]);
		await vi.waitFor(() => expect(pool.raidSimResultCombinationAdd).toHaveBeenCalledTimes(2));
		held[2].end(blocks[2]);
		const result = await run;

		const session = openedSession(pool);
		expect(session).not.toBe('');
		expect(pool.raidSimResultCombinationOpen.mock.calls).toEqual([[RaidSimResultCombinationOpenRequest.create({ session, debug: true }), 0]]);
		const adds = pool.raidSimResultCombinationAdd.mock.calls;
		expect(adds.map(([{ session }, workerIndex]) => [session, workerIndex])).toEqual(blocks.map(() => [session, 0]));
		adds.forEach(([{ result }], k) => expect(result).toBe(blocks[k]));
		expect(pool.raidSimResultCombinationClose.mock.calls).toEqual([[closed(pool), 0]]);
		expect(result).toBe(combined);
	});

	it('opens each run under an id of its own', async () => {
		const sessions = [];
		for (let run = 0; run < 2; run++) {
			const { pool, workerPool, held } = makePool(2);
			const signals = newSignals();
			const ran = runSim(request(), workerPool, noop, signals);
			await vi.waitFor(() => expect(held).toHaveLength(2));
			await signals.abort.trigger();
			await ran;
			sessions.push(openedSession(pool));
		}
		expect(sessions[0]).not.toBe(sessions[1]);
	});

	it('starts its blocks and sends each block while the open is unanswered, and closes once the open is answered', async () => {
		const { pool, workerPool, held } = makePool(3);
		const answerOpen = holdOpen(pool);

		const run = runSim(threeBlocks(), workerPool, noop, newSignals());
		await vi.waitFor(() => expect(held).toHaveLength(3));
		held.forEach(block => block.end());
		await vi.waitFor(() => expect(pool.raidSimResultCombinationAdd).toHaveBeenCalledTimes(3));
		await settle();
		expect(pool.raidSimResultCombinationClose).not.toHaveBeenCalled();
		answerOpen();
		await run;

		expect(pool.raidSimResultCombinationOpen.mock.invocationCallOrder[0]).toBeLessThan(pool.raidSimResultCombinationAdd.mock.invocationCallOrder[0]);
		expect(pool.raidSimResultCombinationClose.mock.calls).toEqual([[closed(pool), 0]]);
	});

	it('ends on abort while the open is unanswered, and drops the session', async () => {
		const { pool, workerPool, held, aborted } = makePool(4);
		holdOpen(pool);
		const signals = newSignals();

		const run = runSim(request(), workerPool, noop, signals);
		await vi.waitFor(() => expect(held).toHaveLength(4));
		await signals.abort.trigger();
		const result = await run;

		expect(result.error?.type).toBe(ErrorOutcomeType.ErrorOutcomeAborted);
		expect(aborted.sort()).toEqual(held.map(({ request }) => request.requestId).sort());
		expect(pool.raidSimResultCombinationClose.mock.calls).toEqual([[dropped(pool), 0]]);
	});

	it.each([
		['answers with an error', false],
		['fails', true],
	])('ends at the next decided round when the open %s, with its error, and drops the session', async (_how, rejects) => {
		const { pool, workerPool, held, aborted } = makePool(4);
		if (rejects) pool.raidSimResultCombinationOpen.mockRejectedValueOnce(new Error('open failed'));
		else
			pool.raidSimResultCombinationOpen.mockResolvedValueOnce(
				RaidSimResultCombinationOpenResult.create({ error: ErrorOutcome.create({ message: 'open failed' }) }),
			);
		vi.spyOn(console, 'error').mockImplementation(() => {});

		const run = runSim(request(), workerPool, noop, newSignals());
		await vi.waitFor(() => expect(held).toHaveLength(4));
		held[0].end();
		const result = await run;
		vi.mocked(console.error).mockRestore();

		expect(result.error?.message).toBe('open failed');
		expect(pool.raidSimResultCombinationAdd).not.toHaveBeenCalled();
		expect(aborted.sort()).toEqual(
			held
				.filter(({ ended }) => !ended)
				.map(({ request }) => request.requestId)
				.sort(),
		);
		expect(pool.raidSimResultCombinationClose.mock.calls).toEqual([[dropped(pool), 0]]);
	});

	it('ends before close when the open answers with an error after every block is sent, and drops the session', async () => {
		const { pool, workerPool, held } = makePool(3);
		const answerOpen = holdOpen(pool, RaidSimResultCombinationOpenResult.create({ error: ErrorOutcome.create({ message: 'open refused' }) }));
		vi.spyOn(console, 'error').mockImplementation(() => {});

		const run = runSim(threeBlocks(), workerPool, noop, newSignals());
		await vi.waitFor(() => expect(held).toHaveLength(3));
		held.forEach(block => block.end());
		await vi.waitFor(() => expect(pool.raidSimResultCombinationAdd).toHaveBeenCalledTimes(3));
		answerOpen();
		const result = await run;
		vi.mocked(console.error).mockRestore();

		expect(result.error?.message).toBe('open refused');
		expect(pool.raidSimResultCombinationClose.mock.calls).toEqual([[dropped(pool), 0]]);
	});

	it('sends each block without waiting for the answer to the one before, and closes once every block is answered', async () => {
		const { pool, workerPool, held } = makePool(3);
		let answerFirst = noop;
		pool.raidSimResultCombinationAdd.mockImplementationOnce(
			() => new Promise(resolve => (answerFirst = () => resolve(RaidSimResultCombinationAddResult.create()))),
		);

		const run = runSim(threeBlocks(), workerPool, noop, newSignals());
		await vi.waitFor(() => expect(held).toHaveLength(3));
		held.forEach(block => block.end());
		await vi.waitFor(() => expect(pool.raidSimResultCombinationAdd).toHaveBeenCalledTimes(3));
		await settle();
		expect(pool.raidSimResultCombinationClose).not.toHaveBeenCalled();
		answerFirst();
		await run;

		expect(pool.raidSimResultCombinationClose.mock.calls).toEqual([[closed(pool), 0]]);
	});

	it.each([
		['answers with an error', false],
		['fails', true],
	])('ends at the next decided round when an add %s, with its error, aborts the blocks in flight and drops the session', async (_how, rejects) => {
		const { pool, workerPool, held, aborted } = makePool(4);
		if (rejects) pool.raidSimResultCombinationAdd.mockRejectedValueOnce(new Error('add failed'));
		else
			pool.raidSimResultCombinationAdd.mockResolvedValueOnce(
				RaidSimResultCombinationAddResult.create({ error: ErrorOutcome.create({ message: 'add failed' }) }),
			);
		vi.spyOn(console, 'error').mockImplementation(() => {});

		const run = runSim(request(), workerPool, noop, newSignals());
		await vi.waitFor(() => expect(held).toHaveLength(4));
		held[0].end();
		await settle();
		held[1].end();
		const result = await run;
		vi.mocked(console.error).mockRestore();

		expect(result.error?.message).toBe('add failed');
		expect(pool.raidSimResultCombinationAdd).toHaveBeenCalledTimes(1);
		expect(aborted.sort()).toEqual(
			held
				.filter(({ ended }) => !ended)
				.map(({ request }) => request.requestId)
				.sort(),
		);
		expect(pool.raidSimResultCombinationClose.mock.calls).toEqual([[dropped(pool), 0]]);
	});

	it('aborts the blocks in flight on abort, and drops the session', async () => {
		const { pool, workerPool, held, aborted } = makePool(4);
		const signals = newSignals();

		const run = runSim(request(), workerPool, noop, signals);
		await vi.waitFor(() => expect(held).toHaveLength(4));
		held[0].end();
		await settle();
		await signals.abort.trigger();
		const result = await run;

		expect(result.error?.type).toBe(ErrorOutcomeType.ErrorOutcomeAborted);
		expect(aborted.sort()).toEqual(
			held
				.filter(({ ended }) => !ended)
				.map(({ request }) => request.requestId)
				.sort(),
		);
		expect(pool.raidSimResultCombinationAdd).toHaveBeenCalledTimes(1);
		expect(pool.raidSimResultCombinationClose.mock.calls).toEqual([[dropped(pool), 0]]);
	});

	it('resolves the presim once while announcing it, and announces none for a model already presimmed or a request with none', async () => {
		const { pool, workerPool, held } = makePool(2);
		let answer!: () => void;
		pool.resolvePresims.mockImplementationOnce(
			request => new Promise(resolve => (answer = () => resolve(PresimResolveResult.create({ request, hasPresim: true })))),
		);
		const onProgress = vi.fn();

		runSim(request({ hps: 0, cadenceSeconds: 2 }), workerPool, onProgress, newSignals());
		await vi.waitFor(() => expect(pool.resolvePresims).toHaveBeenCalledTimes(1));
		expect(onProgress.mock.calls.map(([pm]) => pm)).toEqual([ProgressMetrics.create({ totalIterations: presimTotal, presimRunning: true })]);
		answer();
		await vi.waitFor(() => expect(held).toHaveLength(2));
		expect(onProgress.mock.calls.map(([pm]) => pm)).toEqual([
			ProgressMetrics.create({ totalIterations: presimTotal, presimRunning: true }),
			ProgressMetrics.create({ totalIterations: presimTotal, presimRunning: false }),
		]);
		expect(pool.resolvePresims).toHaveBeenCalledTimes(1);

		for (const quiet of [request({ hps: 0, cadenceSeconds: 2, presimmed: true }), request()]) {
			const other = makePool(2);
			const otherProgress = vi.fn();
			runSim(quiet, other.workerPool, otherProgress, newSignals());
			await vi.waitFor(() => expect(other.held).toHaveLength(2));
			expect(otherProgress).not.toHaveBeenCalled();
		}
	});
});

// A count decides its rounds at once, so only a target leaves a decision out when the run ends.
describe('the target single sim', () => {
	it('sends no block for a decision still out when the run ends on abort', async () => {
		const { pool, workerPool, held } = makePool(4);
		let returnDecision = noop;
		pool.roundDecide.mockImplementationOnce(
			({ round }) =>
				new Promise(resolve => (returnDecision = () => resolve(RoundDecideResult.create({ state: RoundState.create({ rounds: round + 1 }) })))),
		);
		const signals = newSignals();
		const request = RaidSimRequest.create({
			requestId: 'run',
			simOptions: SimOptions.create({ iterations: 10_000, randomSeed: 1000n, precision: SimPrecision.create({ targetErrorPct: 0.1 }) }),
		});

		const run = runPrecisionTargetSim(request, workerPool, noop, signals);
		await vi.waitFor(() => expect(held).toHaveLength(4));
		held[0].end();
		await vi.waitFor(() => expect(pool.roundDecide).toHaveBeenCalledTimes(1));
		await signals.abort.trigger();
		const result = await run;
		returnDecision();
		await settle();

		expect(result.error?.type).toBe(ErrorOutcomeType.ErrorOutcomeAborted);
		expect(pool.raidSimResultCombinationAdd).not.toHaveBeenCalled();
		expect(pool.raidSimResultCombinationClose.mock.calls).toEqual([[dropped(pool), 0]]);
	});
});
