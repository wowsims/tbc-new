import { ErrorOutcomeType } from '@generated/proto/api';
import type { SimSignals } from '@sim/sim_signal_manager';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { type RaidSimRequest, SimAborted } from '../engine/seams/sim-runner';

const computeStats = vi.fn();
const raidSimAsync = vi.fn();
vi.mock('@sim/workers/worker_pool', async importOriginal => ({
	...(await importOriginal<typeof import('@sim/workers/worker_pool')>()),
	WorkerPool: class {
		computeStats = computeStats;
		raidSimAsync = raidSimAsync;
		getNumWorkers = () => 1;
		setNumWorkers = () => {};
	},
}));

const { resetWorkerPoolForTests, workerCountFor, WorkerPoolSimRunner } = await import('./worker_pool_sim_runner');
type RunnerEnv = import('./worker_pool_sim_runner').RunnerEnv;

const env = (overrides: Partial<RunnerEnv> = {}): RunnerEnv => ({ hardwareConcurrency: 16, deviceMemoryGiB: 64, ...overrides });

describe('workerCountFor', () => {
	it.each([
		[2, 1, 1],
		[3, 1, 1],
		[4, 2, 2],
		[5, 2, 2],
		[6, 3, 3],
		[7, 3, 3],
		[8, 4, 4],
		[20, 4, 4],
		[1, 0, 1],
		[undefined, 0, 1],
	])('with %s cores and the setting the page saves for them, %i, runs %i workers', (cores, setting, workers) => {
		expect(workerCountFor(setting, env({ hardwareConcurrency: cores, deviceMemoryGiB: undefined }))).toBe(workers);
	});

	it('gives one worker for Off and for one', () => {
		expect(workerCountFor(0, env())).toBe(1);
		expect(workerCountFor(1, env())).toBe(1);
	});

	it('caps a larger choice by the cores and the memory, with a floor of two', () => {
		expect(workerCountFor(6, env())).toBe(6);
		expect(workerCountFor(6, env({ hardwareConcurrency: 3 }))).toBe(3);
		expect(workerCountFor(6, env({ hardwareConcurrency: 1 }))).toBe(2);
		expect(workerCountFor(6, env({ deviceMemoryGiB: 1 }))).toBe(2);
		expect(workerCountFor(6, env({ deviceMemoryGiB: undefined }))).toBe(4);
	});
});

describe('WorkerPoolSimRunner.activeSetBonuses', () => {
	const request = { raid: { parties: [] }, encounter: { duration: 180 } } as unknown as RaidSimRequest;
	const answer = (over: Record<string, unknown>) => ({ errorResult: '', ...over });

	beforeEach(() => {
		computeStats.mockReset();
		resetWorkerPoolForTests();
	});

	it("gives the first player's active set bonuses from the stats call, sent with the request's raid and encounter", async () => {
		computeStats.mockResolvedValue(
			answer({ raidStats: { parties: [{ players: [{ sets: ['Thunderheart Harness (2pc)', 'Thunderheart Harness (4pc)'] }] }] } }),
		);
		const names = await new WorkerPoolSimRunner(1).activeSetBonuses(request);
		expect(names).toEqual(['Thunderheart Harness (2pc)', 'Thunderheart Harness (4pc)']);
		expect(computeStats).toHaveBeenCalledTimes(1);
		expect(computeStats.mock.calls[0]![0]).toMatchObject({ raid: { parties: [] }, encounter: { duration: 180 } });
	});

	it('rejects when the stats call reports an error, or names no player', async () => {
		const runner = new WorkerPoolSimRunner(1);
		computeStats.mockResolvedValueOnce(answer({ errorResult: 'bad gear' }));
		await expect(runner.activeSetBonuses(request)).rejects.toThrow('computeStats error: bad gear');
		computeStats.mockResolvedValueOnce(answer({ raidStats: { parties: [] } }));
		await expect(runner.activeSetBonuses(request)).rejects.toThrow('no first player');
	});
});

describe('WorkerPoolSimRunner.run', () => {
	beforeEach(() => {
		raidSimAsync.mockReset();
		resetWorkerPoolForTests();
	});

	it("gives the first player's spell damage by school, without melee actions or pets", async () => {
		const action = (spellSchool: number, damages: number[], isMelee = false) => ({
			isMelee,
			spellSchool,
			targets: damages.map(damage => ({ damage })),
		});
		raidSimAsync.mockResolvedValue({
			iterationsDone: 10,
			raidMetrics: {
				dps: { avg: 1000, stdev: 5 },
				parties: [
					{
						players: [
							{
								actions: [action(32, [600, 100]), action(32, [300]), action(64, [100]), action(1, [50], true), action(4, [0])],
								pets: [{ actions: [action(4, [999])] }],
							},
						],
					},
				],
			},
		});
		const request = { raid: { parties: [] }, encounter: { duration: 180 } } as unknown as RaidSimRequest;
		const observation = await new WorkerPoolSimRunner(1).run(request, { seed: 1, iterations: 10 });
		expect(observation.spellDamageBySchool).toEqual({ 32: 1000, 64: 100 });
	});
	it('rejects a sim wowsims aborted as SimAborted, and a failed sim with its own message', async () => {
		const request = { raid: { parties: [] }, encounter: { duration: 180 } } as unknown as RaidSimRequest;
		const runner = new WorkerPoolSimRunner(1);
		raidSimAsync.mockResolvedValueOnce({ error: { type: ErrorOutcomeType.ErrorOutcomeAborted, message: '' } });
		await expect(runner.run(request, { seed: 1, iterations: 10 })).rejects.toBeInstanceOf(SimAborted);
		raidSimAsync.mockResolvedValueOnce({ error: { type: ErrorOutcomeType.ErrorOutcomeError, message: 'panic' } });
		const failed = runner.run(request, { seed: 1, iterations: 10 });
		await expect(failed).rejects.toThrow('sim error (0): panic');
		await expect(failed).rejects.not.toBeInstanceOf(SimAborted);
	});

	describe('iterations done', () => {
		const request = { raid: { parties: [] }, encounter: { duration: 180 } } as unknown as RaidSimRequest;
		const result = { iterationsDone: 1000, raidMetrics: { dps: { avg: 1000, stdev: 5 }, parties: [] } };
		const reporting = (answer: unknown) => async (_request: unknown, onProgress: (p: { completedIterations: number; totalIterations: number }) => void) => {
			onProgress({ completedIterations: 400, totalIterations: 1000 });
			onProgress({ completedIterations: 900, totalIterations: 1000 });
			return answer;
		};
		const requestIdOf = (call: number) => (raidSimAsync.mock.calls[call]![0] as { requestId: string }).requestId;

		it('tells a listener how far each sim has got, by its request id, and that it ended', async () => {
			raidSimAsync.mockImplementation(reporting(result));
			const runner = new WorkerPoolSimRunner(1);
			const heard: Array<[string, number, number]> = [];
			runner.onIterations((simId, completed, total) => heard.push([simId, completed, total]));
			await runner.run(request, { seed: 1, iterations: 1000 });
			const id = requestIdOf(0);
			expect(heard).toEqual([
				[id, 400, 1000],
				[id, 900, 1000],
				[id, 1000, 1000],
			]);
		});

		it('says a failed sim ended too', async () => {
			raidSimAsync.mockImplementation(reporting({ error: { type: ErrorOutcomeType.ErrorOutcomeError, message: 'bad gear' } }));
			const runner = new WorkerPoolSimRunner(1);
			const heard: Array<[string, number, number]> = [];
			runner.onIterations((simId, completed, total) => heard.push([simId, completed, total]));
			await expect(runner.run(request, { seed: 1, iterations: 1000 })).rejects.toThrow('bad gear');
			expect(heard.at(-1)).toEqual([requestIdOf(0), 1000, 1000]);
		});

		it('stops telling a listener once it unsubscribes', async () => {
			raidSimAsync.mockImplementation(reporting(result));
			const runner = new WorkerPoolSimRunner(1);
			const heard: string[] = [];
			const off = runner.onIterations(simId => heard.push(simId));
			off();
			await runner.run(request, { seed: 1, iterations: 1000 });
			expect(heard).toEqual([]);
		});
	});
});

describe('WorkerPoolSimRunner.abortRunningSims', () => {
	const request = { raid: { parties: [] }, encounter: { duration: 180 } } as unknown as RaidSimRequest;
	const result = { iterationsDone: 1000, raidMetrics: { dps: { avg: 1000, stdev: 5 }, parties: [] } };
	const sent: Array<{ signals: SimSignals; finish: () => void }> = [];

	beforeEach(() => {
		raidSimAsync.mockReset();
		resetWorkerPoolForTests();
		sent.length = 0;
		raidSimAsync.mockImplementation(
			(_request: unknown, _onProgress: unknown, signals: SimSignals) =>
				new Promise(resolve => {
					signals.abort.onTrigger(async () => resolve({ error: { type: ErrorOutcomeType.ErrorOutcomeAborted, message: '' } }));
					sent.push({ signals, finish: () => resolve(result) });
				}),
		);
	});
	afterEach(() => vi.restoreAllMocks());

	it('rejects every sim in flight when the runner aborts', async () => {
		const runner = new WorkerPoolSimRunner(1);
		const runs = [1, 2, 3].map(seed => runner.run(request, { seed, iterations: 1000 }));
		await runner.abortRunningSims();
		for (const run of runs) await expect(run).rejects.toBeInstanceOf(SimAborted);
	});

	it('does not abort a sim started after the abort, even before the abort settles', async () => {
		const runner = new WorkerPoolSimRunner(1);
		const inFlight = runner.run(request, { seed: 1, iterations: 1000 });
		const aborting = runner.abortRunningSims();
		const after = runner.run(request, { seed: 2, iterations: 1000 });
		await aborting;
		await expect(inFlight).rejects.toBeInstanceOf(SimAborted);
		expect(sent[1]!.signals.abort.isTriggered()).toBe(false);
		sent[1]!.finish();
		await expect(after).resolves.toMatchObject({ dps: 1000 });
	});
});
