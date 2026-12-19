import {
	DistributionMetrics,
	ErrorOutcome,
	ErrorOutcomeType,
	ProgressMetrics,
	RaidSimRequest,
	RaidSimResult,
	RoundDecideRequest,
	RoundDecideResult,
	RoundRule,
	RoundState,
	SimOptions,
	StatSweepLane,
	StatSweepRequest,
	StatSweepRequestsData,
	StatSweepResult,
	StatSweepRule,
	StatSweepTarget,
	UnitMetrics,
} from '@generated/proto/api';
import { Encounter } from '@generated/proto/common';
import { describe, expect, it, vi } from 'vitest';

import { advancingClock, heldBlockPool, roundOf, settle } from '../../testing/sim/held_blocks';
import { newSignals } from '../sim_signal_manager';
import type { WorkerPool } from '../workers/worker_pool';
import { runConcurrentStatSweep } from './stat_sweep';

const SEED = 500n;
const LANES = 4;

// A lane is told apart by its encounter's duration.
const laneOf = (request: RaidSimRequest) => request.encounter!.duration;

const sweepRequests = (maxIterations: number, targetCi = 0) =>
	StatSweepRequestsData.create({
		lanes: Array.from({ length: LANES }, (_, lane) =>
			RaidSimRequest.create({
				encounter: Encounter.create({ duration: lane }),
				simOptions: SimOptions.create({ iterations: 1000, randomSeed: SEED, saveAllValues: true, useLabeledRands: true }),
			}),
		),
		rule: RoundRule.create({ maxIterations, sweep: StatSweepRule.create({ targetCi, lanes: LANES, upwardLanes: 3 }) }),
	});

const values = (request: RaidSimRequest, metric: number) =>
	Array.from({ length: request.simOptions!.iterations }, (_, i) => laneOf(request) * 1000 + roundOf(request, SEED) * 10 + metric + i / 1000);

// A block's metrics with their averages and a histogram, which the rule does not read.
const blockResult = (request: RaidSimRequest) => {
	const metric = (m: number) => DistributionMetrics.create({ avg: m, stdev: 1, hist: { 1: 2 }, allValues: values(request, m), aggregatorData: { n: 100 } });
	const player = UnitMetrics.create({
		name: 'player',
		dps: metric(1),
		hps: metric(2),
		threat: metric(3),
		dtps: metric(4),
		tmi: metric(5),
		chanceOfDeath: 0.5,
	});
	return RaidSimResult.create({ iterationsDone: request.simOptions!.iterations, raidMetrics: { parties: [{ players: [player] }] } });
};

// What the rule reads of that block, the five metrics' values, beside the chance of death the stat weights rule reads,
// and nothing else.
const sentPlayer = (request: RaidSimRequest) => {
	const metric = (m: number) => DistributionMetrics.create({ allValues: values(request, m) });
	return UnitMetrics.create({ dps: metric(1), hps: metric(2), threat: metric(3), dtps: metric(4), tmi: metric(5), chanceOfDeath: 0.5 });
};

// A lane a decision reports left, with its DPS at `dps`.
const leftLane = (dps: number) => StatSweepLane.create({ dps: { avg: dps, stdev: 1, n: 100 } });

// Blocks that end when the test ends them, under a roundDecide that answers from decide, by its request.
const makePool = (requests: StatSweepRequestsData, decide: (request: RoundDecideRequest) => Partial<RoundDecideResult>) => {
	const blocks = heldBlockPool(3, { result: blockResult, endOnAbort: true });
	const pool = {
		...blocks.pool,
		statSweepRequests: vi.fn(async (_request: StatSweepRequest) => StatSweepRequestsData.clone(requests)),
		roundDecide: vi.fn(async (request: RoundDecideRequest, _workerIndex?: number) =>
			RoundDecideResult.create({ state: RoundState.create({ rounds: request.round + 1 }), ...decide(request) }),
		),
	};
	return { ...blocks, pool, workerPool: pool as unknown as WorkerPool };
};

// Ends every block as it comes, until the run settles.
const drive = async <T>(running: Promise<T>, held: ReturnType<typeof makePool>['held']) => {
	let done = false;
	running.finally(() => (done = true));
	for (let tick = 0; !done; tick++) {
		if (tick > 500) throw new Error('the run never ends');
		await settle();
		held.find(({ ended }) => !ended)?.end();
	}
	return running;
};

describe('runConcurrentStatSweep', () => {
	it("decides each round with Go's rule, the last state and only the metrics' values and the chance of death, and ends with the lanes Go reported", async () => {
		const requests = sweepRequests(250);
		const lanes = (round: number) => (round < 2 ? [leftLane(1)] : [leftLane(1), leftLane(2), leftLane(3), leftLane(4)]);
		const { pool, workerPool, held } = makePool(requests, ({ round, live }) => ({
			projectedIterations: 1000n,
			sweep: StatSweepResult.create({ lanes: lanes(round) }),
			...(round === 2 ? { end: true, leave: live } : {}),
		}));
		const onProgress = vi.fn();

		const result = await drive(runConcurrentStatSweep(StatSweepRequest.create(), workerPool, onProgress, newSignals()), held);

		expect(result).toEqual(StatSweepResult.create({ lanes: lanes(2) }));
		expect(onProgress.mock.calls.at(-1)![0]).toEqual(ProgressMetrics.create({ finalSweepResult: result }));
		for (const [report] of onProgress.mock.calls) expect(report).toMatchObject({ precisionError: 0, precisionTarget: 0 });
		const calls = pool.roundDecide.mock.calls.map(([request]) => request);
		expect(calls.map(({ round }) => round)).toEqual([0, 1, 2]);
		const states = await Promise.all(pool.roundDecide.mock.results.map(({ value }) => value as Promise<RoundDecideResult>));
		for (const [round, call] of calls.entries()) {
			expect(call.rule).toEqual(requests.rule);
			expect(call.state).toEqual(round ? states[round - 1].state : undefined);
			const blocks = held.filter(({ request }) => roundOf(request, SEED) === round).sort((a, b) => laneOf(a.request) - laneOf(b.request));
			expect(call.blocks).toEqual(blocks.map(({ request }) => ({ lane: laneOf(request), player: sentPlayer(request) })));
		}
		expect(held.find(({ request }) => roundOf(request, SEED) === 2)!.request.simOptions!.iterations).toBe(50);
	});

	it('reports no total and the target with no ± until the first decision of a Target ± run, then the lanes that left and the last decision’s ± with every message', async () => {
		const { workerPool, held } = makePool(sweepRequests(2 ** 31 - 1, 1), ({ round, live }) => ({
			projectedIterations: 2000n,
			sweep: StatSweepResult.create({ lanes: [leftLane(round)] }),
			precisionError: 4 / (round + 1),
			...(round === 3 ? { end: true, leave: live } : {}),
		}));
		const clock = advancingClock();
		const reports: ProgressMetrics[] = [];

		const running = runConcurrentStatSweep(
			StatSweepRequest.create({ target: StatSweepTarget.create({ ci: 1 }) }),
			workerPool,
			progress => reports.push(progress),
			newSignals(),
		);
		await vi.waitFor(() => expect(held).toHaveLength(3));
		held[0].report(40);
		expect(reports.at(-1)).toMatchObject({ completedIterations: 40, totalIterations: 0, precisionError: 0, precisionTarget: 1 });
		await drive(running, held);
		clock.mockRestore();

		const measured = reports.filter(({ finalSweepResult, totalIterations }) => !finalSweepResult && totalIterations);
		expect(measured.length).toBeGreaterThan(0);
		for (const report of measured) {
			expect(report.sweepLanes!.lanes).toHaveLength(1);
			// Each step's lane carries its round as its DPS.
			expect(report).toMatchObject({ precisionError: 4 / (report.sweepLanes!.lanes[0].dps!.avg + 1), precisionTarget: 1 });
		}
		expect(measured.at(-1)!.precisionError).toBe(1);
	});

	it('settles on Stop with the aborted outcome and the lanes Go reported before it, and leaves no block running', async () => {
		const { pool, workerPool, held } = makePool(sweepRequests(1000), () => ({
			projectedIterations: 4000n,
			sweep: StatSweepResult.create({ lanes: [leftLane(7)] }),
		}));
		const signals = newSignals();

		const running = runConcurrentStatSweep(StatSweepRequest.create(), workerPool, vi.fn(), signals);
		await vi.waitFor(() => expect(held).toHaveLength(3));
		for (let round = 0; pool.roundDecide.mock.calls.length === 0; round++) {
			if (round > 100) throw new Error('round 0 never decided');
			await settle();
			held.find(({ ended }) => !ended)?.end();
		}
		await signals.abort.trigger();
		const result = await running;
		await settle();

		expect(result).toEqual(StatSweepResult.create({ lanes: [leftLane(7)], error: { type: ErrorOutcomeType.ErrorOutcomeAborted } }));
		expect(held.every(({ ended }) => ended)).toBe(true);
	});

	it("ends with the decision's failure and the requests' error", async () => {
		const failure = ErrorOutcome.create({ message: 'bad round' });
		const { workerPool, held } = makePool(sweepRequests(1000), () => ({ error: failure }));
		expect((await drive(runConcurrentStatSweep(StatSweepRequest.create(), workerPool, vi.fn(), newSignals()), held)).error).toEqual(failure);

		const noLanes = makePool(StatSweepRequestsData.create({ error: failure }), () => ({}));
		const result = await runConcurrentStatSweep(StatSweepRequest.create(), noLanes.workerPool, vi.fn(), newSignals());
		expect([result.error, noLanes.held.length]).toEqual([failure, 0]);
	});
});
