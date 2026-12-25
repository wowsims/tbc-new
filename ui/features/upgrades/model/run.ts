import { Spec } from '@generated/proto/common';
import type { Sim } from '@sim/sim';
import type { IndividualSimHost } from '@sim/sim_host';

import { PlayerGearSource } from './adapters/player_gear_source';
import { simDatabaseResolverFor } from './adapters/sim_database';
import { currentPageSkeleton } from './adapters/skeleton';
import { type RunnerEnv, workerCountFor, WorkerPoolSimRunner } from './adapters/worker_pool_sim_runner';
import { poolFor } from './data/data';
import { type Progress, type RankedItem, RankError, type RankInput, rankUpgrades } from './engine/rank';
import { MemoryStore } from './engine/seams/store';
import type { ContentPhase } from './engine/types';
import { epWeightRecord } from './ep_weights';
import { itemEpFor } from './item_ep';
import { emitProgress } from './progress_channel';
import { RunProgressTracker } from './run_progress';
import type { RunOutcome, RunSettings } from './run_state';
import { effectivePool } from './settings_pool';
import { specIdFor } from './spec_id';

export type RunContext = {
	simRunner: WorkerPoolSimRunner;
	store: MemoryStore;
};

export type RunDeps = {
	signal: AbortSignal;
	onLanded: (row: RankedItem) => void;
	getRunContext: () => RunContext;
};

export type RunFn = (host: IndividualSimHost<Spec>, settings: RunSettings, deps: RunDeps) => Promise<RunOutcome>;

export function createRunContext(env: RunnerEnv, sim: Pick<Sim, 'getWasmConcurrency'>): RunContext {
	const simRunner = new WorkerPoolSimRunner(workerCountFor(sim.getWasmConcurrency(), env), env.deviceMemoryGiB);
	return { simRunner, store: new MemoryStore() };
}

export const rankForPlayer: RunFn = async (host, settings, deps) => {
	const { simRunner, store } = deps.getRunContext();
	const startedAt = Date.now();

	const specId = specIdFor(host.player.getSpec());
	if (!specId) {
		throw new RankError('internal', `the Upgrades tab does not rank ${Spec[host.player.getSpec()]}`);
	}

	await host.sim.waitForInit();
	const maxPhase = host.sim.getPhase() as ContentPhase;
	const skeleton = currentPageSkeleton(host);

	const tracker = new RunProgressTracker();
	tracker.setConcurrency(simRunner.concurrency);
	deps.signal.addEventListener(
		'abort',
		() => {
			tracker.noteStop();
			simRunner.abortRunningSims().catch(error => console.warn('[upgrades] aborting the running sims failed', error));
		},
		{ once: true },
	);

	const onProgress = (progress: Progress) => {
		tracker.observe(progress, Date.now() - startedAt);
		if ('kind' in progress) deps.onLanded(progress.row);
		emitProgress(host.player, tracker.view());
	};

	const input: RankInput = {
		character: { name: host.player.getName() || 'player' },
		spec: specId,
		maxPhase,
		iterations: settings.iterations,
	};

	const epWeights = host.player.getEpWeights();
	const stopListening = simRunner.onIterations((simId, completed, total) => {
		tracker.observeIterations(simId, completed, total, Date.now() - startedAt);
		emitProgress(host.player, tracker.view());
	});
	try {
		const ranking = await rankUpgrades(
			input,
			{
				gear: new PlayerGearSource(host),
				sim: simRunner,
				store,
				clock: () => new Date(),
				raidSimSkeleton: skeleton,
				epWeights: epWeightRecord(epWeights),
				itemEp: itemEpFor(epWeights),
				pool: effectivePool(poolFor(host, host.individualConfig.presets.gear, maxPhase), {
					excludedSources: settings.excludedSources ?? [],
					selectedGearSetItemIds: settings.selectedGearSetItemIds ?? [],
					prune: settings.prune ?? false,
				}),
				simDatabaseFor: simDatabaseResolverFor(host.player, skeleton),
				concurrency: simRunner.concurrency,
				signal: deps.signal,
				setScreenMode: 'on',
			},
			onProgress,
		);
		return { ...ranking, durationMs: Date.now() - startedAt, runner: 'WorkerPoolSimRunner' };
	} finally {
		stopListening();
	}
};
