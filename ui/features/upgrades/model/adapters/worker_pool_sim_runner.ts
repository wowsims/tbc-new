import { ComputeStatsRequest, ErrorOutcomeType, RaidSimRequest as RaidSimRequestProto } from '@generated/proto/api';
import type { JsonValue } from '@protobuf-ts/runtime';
import { CURRENT_API_VERSION } from '@sim/constants/other';
import { RequestTypes, SimSignalManager } from '@sim/sim_signal_manager';
import { generateRequestId, WorkerPool } from '@sim/workers/worker_pool';
import { SimRequest } from '@worker/types';

import {
	type PlayerStatsObservation,
	type RaidSimRequest,
	SimAborted,
	type SimObservation,
	type SimRunner,
	type SimRunOpts,
	spellDamageBySchool,
} from '../engine/seams/sim-runner';

export const DEFAULT_WORKER_COUNT = 4;

const MEASURED_MB_PER_SIM_PROCESS = 183.8;

export function memoryCapFromDeviceMemory(deviceMemoryGiB: number | undefined): number {
	if (deviceMemoryGiB === undefined) return DEFAULT_WORKER_COUNT;
	const usableMb = (deviceMemoryGiB * 1024) / 2;
	const cap = Math.floor(usableMb / MEASURED_MB_PER_SIM_PROCESS);
	return Math.max(1, cap);
}

export type RunnerEnv = {
	hardwareConcurrency: number | undefined;
	deviceMemoryGiB: number | undefined;
};

export function workerCountFor(setting: number, env: RunnerEnv): number {
	if (setting <= 1) return 1;
	const cores = env.hardwareConcurrency || DEFAULT_WORKER_COUNT;
	return Math.max(2, Math.min(setting, cores, memoryCapFromDeviceMemory(env.deviceMemoryGiB)));
}

let sharedPool: WorkerPool | undefined;

function sharedPoolOf(numWorkers: number): WorkerPool {
	if (!sharedPool) {
		sharedPool = new WorkerPool(numWorkers);
	} else if (sharedPool.getNumWorkers() !== numWorkers) {
		sharedPool.setNumWorkers(numWorkers);
	}
	return sharedPool;
}

export function resetWorkerPoolForTests(): void {
	sharedPool = undefined;
}

export type IterationListener = (simId: string, completed: number, total: number) => void;

export class WorkerPoolSimRunner implements SimRunner {
	private readonly pool: WorkerPool;
	private signalManager = new SimSignalManager();
	private signals = this.signalManager.registerRunning(RequestTypes.IndividualSim);
	private readonly iterationListeners = new Set<IterationListener>();

	readonly concurrency: number;

	constructor(numWorkers: number = DEFAULT_WORKER_COUNT, deviceMemoryGiB?: number) {
		this.pool = sharedPoolOf(numWorkers);
		this.concurrency = Math.max(1, Math.min(numWorkers, memoryCapFromDeviceMemory(deviceMemoryGiB)));
	}

	async version(): Promise<string> {
		return `api-v${CURRENT_API_VERSION}`;
	}

	onIterations(listener: IterationListener): () => void {
		this.iterationListeners.add(listener);
		return () => this.iterationListeners.delete(listener);
	}

	abortRunningSims(): Promise<void> {
		const aborting = this.signalManager;
		this.signalManager = new SimSignalManager();
		this.signals = this.signalManager.registerRunning(RequestTypes.IndividualSim);
		return aborting.abortType(RequestTypes.IndividualSim);
	}

	async run(req: RaidSimRequest, opts: SimRunOpts): Promise<SimObservation> {
		const saveAllValues = opts.saveAllValues === true;
		const withOptions = {
			...req,
			requestId: generateRequestId(SimRequest.raidSimAsync),
			simOptions: {
				iterations: opts.iterations,
				randomSeed: String(opts.seed),
				debugFirstIteration: false,
				...(saveAllValues ? { saveAllValues: true } : {}),
			},
		};

		const proto = RaidSimRequestProto.fromJson(withOptions, {
			ignoreUnknownFields: true,
		});

		const simId = withOptions.requestId;
		const tell = (completed: number, total: number) => this.iterationListeners.forEach(listener => listener(simId, completed, total));
		try {
			const result = await this.pool.raidSimAsync(proto, progress => tell(progress.completedIterations, progress.totalIterations), this.signals);
			if (result.error) {
				if (result.error.type !== ErrorOutcomeType.ErrorOutcomeError) throw new SimAborted();
				throw new Error(`sim error (${result.error.type}): ${result.error.message}`);
			}
			const dps = result.raidMetrics?.dps;
			if (!dps) {
				throw new Error('sim result has no raidMetrics.dps');
			}
			return {
				dps: dps.avg,
				stdev: dps.stdev,
				iterationsDone: result.iterationsDone,
				simVersion: await this.version(),
				...(saveAllValues ? { allValues: [...dps.allValues] } : {}),
				spellDamageBySchool: spellDamageBySchool(result.raidMetrics?.parties[0]?.players[0]?.actions ?? []),
			};
		} finally {
			tell(opts.iterations, opts.iterations);
		}
	}

	private async computeRaidStats(req: RaidSimRequest) {
		const proto = ComputeStatsRequest.fromJson({ raid: req.raid, encounter: req.encounter } as JsonValue, { ignoreUnknownFields: true });
		const result = await this.pool.computeStats(proto);
		if (result.errorResult !== '') {
			throw new Error(`computeStats error: ${result.errorResult}`);
		}
		return result.raidStats;
	}

	async computeStats(req: RaidSimRequest): Promise<PlayerStatsObservation> {
		const finalStats = (await this.computeRaidStats(req))?.parties[0]?.players[0]?.finalStats;
		if (!finalStats) {
			throw new Error('computeStats result has no first player finalStats');
		}
		return { stats: [...finalStats.stats], pseudoStats: [...finalStats.pseudoStats] };
	}

	async activeSetBonuses(req: RaidSimRequest): Promise<readonly string[]> {
		const player = (await this.computeRaidStats(req))?.parties[0]?.players[0];
		if (!player) {
			throw new Error('computeStats result has no first player');
		}
		return [...player.sets];
	}
}
