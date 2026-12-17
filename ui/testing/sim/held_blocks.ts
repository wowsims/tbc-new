import {
	ErrorOutcome,
	ErrorOutcomeType,
	PresimResolveResult,
	ProgressMetrics,
	type RaidSimRequest,
	RaidSimResult,
	type RaidSimResultCombinationAddRequest,
	RaidSimResultCombinationAddResult,
	type RaidSimResultCombinationCloseRequest,
	type RaidSimResultCombinationOpenRequest,
	RaidSimResultCombinationOpenResult,
} from '@generated/proto/api';
import type { SimSignals } from '@sim/sim_signal_manager';
import type { WorkerProgressCallback } from '@sim/workers/worker_pool';
import { vi } from 'vitest';

// A block's round, from its seed: block k runs at the run's seed plus 100·k.
export const roundOf = (request: RaidSimRequest, seed: bigint) => Number(request.simOptions!.randomSeed - seed) / 100;

// Every pending microtask and the timers due now run.
export const settle = () => new Promise(resolve => setTimeout(resolve, 0));

// Date.now a second later on every read, so the runner's 100 ms between reports never holds one back.
export const advancingClock = () => {
	let now = 0;
	return vi.spyOn(Date, 'now').mockImplementation(() => (now += 1000));
};

export type HeldBlock = {
	request: RaidSimRequest;
	workerIndex: number;
	signals: SimSignals;
	ended: boolean;
	end: (result?: RaidSimResult) => void;
	// Reports the block's finished iterations and its averages over them, as its sim's progress message does. The sums of
	// squares default to every iteration at the average.
	report: (completedIterations: number, dps?: number, hps?: number, dpsSumSq?: number, hpsSumSq?: number) => void;
	// Sends the message a sim ends with, which carries its result and its whole count, ahead of the result itself.
	finalReport: () => void;
};

type HeldBlockOptions = {
	// What a block ends with when the test ends it with no result of its own.
	result: (request: RaidSimRequest) => RaidSimResult;
	// An aborted block ends at once with the aborted error, as a worker that hears abortById does.
	endOnAbort?: boolean;
	// Sending the abort fails.
	abortRejects?: boolean;
	// A block ends on its own this many milliseconds after it starts.
	endAfter?: (request: RaidSimRequest) => number;
};

// A pool of `workers` whose blocks end when the test ends them. It records each block, the request ids of the blocks
// aborted while they ran, and a block started on a worker that still runs one. Its combination session answers the open
// and every add with no error and closes to the iterations of the blocks added, or to an empty result for a drop.
export const heldBlockPool = (workers: number, { result, endOnAbort = false, abortRejects = false, endAfter }: HeldBlockOptions) => {
	const held: HeldBlock[] = [];
	const aborted: string[] = [];
	const busy = new Set<number>();
	let overlaps = 0;
	const raidSimResultCombinationAdd = vi.fn(async (_request: RaidSimResultCombinationAddRequest, _workerIndex: number) =>
		RaidSimResultCombinationAddResult.create(),
	);
	const pool = {
		getNumWorkers: () => workers,
		resolvePresims: vi.fn(async (request: RaidSimRequest, _workerIndex?: number) => PresimResolveResult.create({ request })),
		raidSimResultCombinationOpen: vi.fn(async (_request: RaidSimResultCombinationOpenRequest, _workerIndex: number) =>
			RaidSimResultCombinationOpenResult.create(),
		),
		raidSimResultCombinationAdd,
		raidSimResultCombinationClose: vi.fn(async ({ drop }: RaidSimResultCombinationCloseRequest, _workerIndex: number) =>
			RaidSimResult.create({
				iterationsDone: drop ? 0 : raidSimResultCombinationAdd.mock.calls.reduce((total, [{ result }]) => total + result!.iterationsDone, 0),
			}),
		),
		raidSimAsync: vi.fn(
			(request: RaidSimRequest, onProgress: WorkerProgressCallback, signals: SimSignals, workerIndex: number) =>
				new Promise<RaidSimResult>(resolve => {
					if (busy.has(workerIndex)) overlaps++;
					busy.add(workerIndex);
					const iterations = request.simOptions!.iterations;
					const block: HeldBlock = {
						request,
						workerIndex,
						signals,
						ended: false,
						report: (
							completedIterations,
							dps = 0,
							hps = 0,
							dpsSumSq = completedIterations * dps * dps,
							hpsSumSq = completedIterations * hps * hps,
						) => onProgress(ProgressMetrics.create({ totalIterations: iterations, completedIterations, dps, hps, dpsSumSq, hpsSumSq })),
						finalReport: () =>
							onProgress(
								ProgressMetrics.create({ totalIterations: iterations, completedIterations: iterations, finalRaidResult: result(request) }),
							),
						end: ended => {
							if (block.ended) return;
							block.ended = true;
							busy.delete(workerIndex);
							unsubscribeAbort();
							resolve(ended ?? result(request));
						},
					};
					const unsubscribeAbort = signals.abort.onTrigger(async () => {
						aborted.push(request.requestId);
						if (endOnAbort) block.end(RaidSimResult.create({ error: ErrorOutcome.create({ type: ErrorOutcomeType.ErrorOutcomeAborted }) }));
						if (abortRejects) throw new Error('abortById failed');
					});
					held.push(block);
					if (endAfter) setTimeout(() => block.end(), endAfter(request));
				}),
		),
	};
	return { pool, held, aborted, busy, overlaps: () => overlaps };
};

// The id the run chose for its combination session.
export const openedSession = (pool: ReturnType<typeof heldBlockPool>['pool']) => pool.raidSimResultCombinationOpen.mock.calls[0][0].session;
