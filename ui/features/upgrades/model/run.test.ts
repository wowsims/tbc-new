import { Spec } from '@generated/proto/common';
import { Stats } from '@sim/proto/stats';
import type { IndividualSimHost } from '@sim/sim_host';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { RANKING_FIXTURE } from '../testing/ranking_fixture';
import { type IterationListener, resetWorkerPoolForTests, type WorkerPoolSimRunner } from './adapters/worker_pool_sim_runner';
import type { Deps, PartialRanking, Progress, RankedItem, RankInput } from './engine/rank';
import { MemoryStore } from './engine/seams/store';
import { progressOf } from './progress_channel';
import { createRunContext, rankForPlayer, type RunContext, type RunDeps } from './run';

vi.mock('./adapters/skeleton', () => ({ currentPageSkeleton: () => ({ raid: 'page' }) }));
vi.mock('./adapters/sim_database', () => ({ simDatabaseResolverFor: () => undefined }));
vi.mock('./adapters/player_gear_source', () => ({ PlayerGearSource: class {} }));

type RankCall = { input: RankInput; deps: Deps; onProgress?: (p: Progress) => void };
const rankCalls: RankCall[] = [];
let rankBehavior: (call: RankCall) => Promise<typeof RANKING_FIXTURE | PartialRanking>;

vi.mock('./engine/rank', async importOriginal => ({
	...(await importOriginal<typeof import('./engine/rank')>()),
	rankUpgrades: (input: RankInput, deps: Deps, onProgress?: (p: Progress) => void) => {
		const call = { input, deps, onProgress };
		rankCalls.push(call);
		return rankBehavior(call);
	},
}));

const fakeHost = (spec = Spec.SpecRetributionPaladin, phase = 3) =>
	({
		sim: { waitForInit: () => Promise.resolve(), getPhase: () => phase },
		player: { getSpec: () => spec, getName: () => 'Tester', getEpWeights: () => new Stats() },
		individualConfig: { presets: { gear: [] } },
	}) as unknown as IndividualSimHost<Spec>;

const iterationListeners = new Set<IterationListener>();
const reportIterations = (simId: string, completed: number, total: number) => iterationListeners.forEach(listener => listener(simId, completed, total));

const abortRunningSims = vi.fn(() => Promise.resolve());

const fakeContext = (): RunContext => ({
	simRunner: {
		concurrency: 2,
		abortRunningSims,
		onIterations: (listener: IterationListener) => {
			iterationListeners.add(listener);
			return () => iterationListeners.delete(listener);
		},
	} as unknown as WorkerPoolSimRunner,
	store: new MemoryStore(),
});

const SETTINGS = { iterations: 500 };

const depsFor = (overrides: Partial<RunDeps> = {}): RunDeps => {
	const context = fakeContext();
	return { signal: new AbortController().signal, onLanded: () => {}, getRunContext: () => context, ...overrides };
};

const streamRows = async ({ onProgress }: RankCall) => {
	onProgress?.({ stage: 'starting' });
	for (const [i, row] of RANKING_FIXTURE.items.entries()) {
		onProgress?.({ stage: 'simming', done: i + 1, total: RANKING_FIXTURE.items.length });
		onProgress?.({ kind: 'row', row });
		await Promise.resolve();
	}
	onProgress?.({ stage: 'ranking' });
	return RANKING_FIXTURE;
};

beforeEach(() => {
	rankCalls.length = 0;
	rankBehavior = streamRows;
	abortRunningSims.mockReset();
	abortRunningSims.mockResolvedValue(undefined);
});

describe('rankForPlayer', () => {
	it('resolves with no rows on a phase with no candidates', async () => {
		rankBehavior = async () => ({ ...RANKING_FIXTURE, items: [] });
		const result = await rankForPlayer(fakeHost(Spec.SpecRetributionPaladin, 1), SETTINGS, depsFor());
		expect(result).toMatchObject({ complete: true, items: [] });
	});

	it('hands every landed row to onLanded, in order', async () => {
		const landed: RankedItem[] = [];
		await rankForPlayer(fakeHost(), SETTINGS, depsFor({ onLanded: row => landed.push(row) }));
		expect(landed).toEqual(RANKING_FIXTURE.items);
	});

	it('ticks the progress channel as sims finish', async () => {
		const host = fakeHost();
		await rankForPlayer(host, SETTINGS, depsFor());
		expect(progressOf(host.player)).toMatchObject({ done: RANKING_FIXTURE.items.length, total: RANKING_FIXTURE.items.length });
	});

	describe('the sims’ iterations', () => {
		afterEach(() => vi.useRealTimers());

		it('moves the time left as the candidates and re-sims under way run their iterations', async () => {
			vi.useFakeTimers({ toFake: ['Date'] });
			vi.setSystemTime(0);
			const host = fakeHost();
			const shown: Array<number | undefined> = [];
			const at = (onProgress: RankCall['onProgress'], ms: number, progress: Progress) => {
				vi.setSystemTime(ms);
				onProgress?.(progress);
			};
			rankBehavior = async ({ onProgress }) => {
				at(onProgress, 0, { stage: 'simming', done: 1, total: 137, candidateSims: 100 });
				for (const id of ['a', 'b']) reportIterations(id, 0, 500);
				vi.setSystemTime(1_000);
				for (const id of ['a', 'b']) reportIterations(id, 250, 500);
				shown.push(progressOf(host.player)?.remainingMs);
				const aboveCutoff: RankedItem = { ...RANKING_FIXTURE.items[0]!, belowCutoff: false };
				for (let i = 0; i < 8; i++) at(onProgress, 1_000, { kind: 'row', row: aboveCutoff });
				for (const id of ['a', 'b']) reportIterations(id, 500, 500);
				at(onProgress, 100_000, { stage: 'simming', done: 101, total: 137, candidateSims: 100 });
				at(onProgress, 150_000, { stage: 'ranking' });
				at(onProgress, 150_000, { stage: 'simming', done: 101, total: 137 });
				for (const id of ['c', 'd', 'e', 'f']) reportIterations(id, 0, 500);
				vi.setSystemTime(152_000);
				for (const id of ['c', 'd', 'e', 'f']) reportIterations(id, 250, 500);
				shown.push(progressOf(host.player)?.remainingMs);
				return RANKING_FIXTURE;
			};
			await rankForPlayer(host, SETTINGS, depsFor());
			expect(shown).toEqual([99_000, 34_000]);
		});

		it('stops listening to the runner the tab keeps when the run ends, or fails', async () => {
			await rankForPlayer(fakeHost(), SETTINGS, depsFor());
			expect(iterationListeners.size).toBe(0);
			rankBehavior = async () => {
				throw new Error('engine failed');
			};
			await expect(rankForPlayer(fakeHost(), SETTINGS, depsFor())).rejects.toThrow('engine failed');
			expect(iterationListeners.size).toBe(0);
		});
	});

	it('hands Stop to the engine as its signal, and resolves the partial ranking the engine returns with a duration', async () => {
		const partial: PartialRanking = { ...RANKING_FIXTURE, items: RANKING_FIXTURE.items.slice(0, 2), complete: false };
		rankBehavior = ({ deps }) => new Promise(resolve => deps.signal?.addEventListener('abort', () => resolve(partial), { once: true }));
		const controller = new AbortController();
		const pending = rankForPlayer(fakeHost(), SETTINGS, depsFor({ signal: controller.signal }));
		await vi.waitFor(() => expect(rankCalls).toHaveLength(1));

		controller.abort();
		expect(await pending).toEqual({ ...partial, durationMs: expect.any(Number), runner: 'WorkerPoolSimRunner' });
	});

	describe('on Stop', () => {
		const partial: PartialRanking = { ...RANKING_FIXTURE, items: RANKING_FIXTURE.items.slice(0, 2), complete: false };
		const stopRun = async () => {
			rankBehavior = ({ deps }) => new Promise(resolve => deps.signal?.addEventListener('abort', () => resolve(partial), { once: true }));
			const controller = new AbortController();
			const pending = rankForPlayer(fakeHost(), SETTINGS, depsFor({ signal: controller.signal }));
			await vi.waitFor(() => expect(rankCalls).toHaveLength(1));
			return { controller, pending };
		};

		it("aborts the runner's sims when Stop arrives", async () => {
			const { controller, pending } = await stopRun();
			expect(abortRunningSims).not.toHaveBeenCalled();
			controller.abort();
			await pending;
			expect(abortRunningSims).toHaveBeenCalledTimes(1);
		});

		it('a failed abort does not fail the run', async () => {
			const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
			const failure = new Error('abort failed');
			abortRunningSims.mockRejectedValueOnce(failure);
			const { controller, pending } = await stopRun();
			controller.abort();
			expect(await pending).toEqual({ ...partial, durationMs: expect.any(Number), runner: 'WorkerPoolSimRunner' });
			await vi.waitFor(() => expect(warn).toHaveBeenCalledWith('[upgrades] aborting the running sims failed', failure));
			warn.mockRestore();
		});
	});

	it('takes the run context before its first await, so an unmount after the click can end it', () => {
		const runContext = vi.fn(fakeContext);
		const pending = rankForPlayer(fakeHost(), SETTINGS, depsFor({ getRunContext: runContext }));
		expect(runContext).toHaveBeenCalledTimes(1);
		return pending;
	});

	it('refuses a spec the tab does not rank, before the engine reports any progress or row', async () => {
		const host = fakeHost(Spec.SpecProtectionWarrior);
		const landed: RankedItem[] = [];
		await expect(rankForPlayer(host, SETTINGS, depsFor({ onLanded: row => landed.push(row) }))).rejects.toMatchObject({
			name: 'RankError',
			kind: 'internal',
		});
		expect(progressOf(host.player)).toBeNull();
		expect(landed).toEqual([]);
	});
});

describe('createRunContext', () => {
	class FakeWorker {
		static instances: FakeWorker[] = [];
		constructor() {
			FakeWorker.instances.push(this);
		}
		addEventListener() {}
		postMessage() {}
		terminate() {}
	}

	beforeEach(() => {
		FakeWorker.instances = [];
		vi.stubGlobal('Worker', FakeWorker);
		resetWorkerPoolForTests();
	});
	afterEach(() => vi.unstubAllGlobals());

	const ENV = { hardwareConcurrency: 3, deviceMemoryGiB: undefined };
	const SIM = { getWasmConcurrency: () => 4 };

	it('builds one worker pool and one store', () => {
		const context = createRunContext(ENV, SIM);
		expect(FakeWorker.instances).toHaveLength(3);
		expect(context.store).toBeInstanceOf(MemoryStore);
		expect(context.simRunner.concurrency).toBe(3);
	});

	it('shares one worker pool between run contexts on the same page', () => {
		const first = createRunContext(ENV, SIM);
		const second = createRunContext(ENV, SIM);
		expect(FakeWorker.instances).toHaveLength(3);
		expect(second.store).not.toBe(first.store);
	});
});
