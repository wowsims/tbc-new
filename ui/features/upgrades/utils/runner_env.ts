import type { RunnerEnv } from '../model/adapters/worker_pool_sim_runner';

export const RUNNER_ENV: RunnerEnv = {
	hardwareConcurrency: navigator.hardwareConcurrency,
	deviceMemoryGiB: (navigator as Navigator & { deviceMemory?: number }).deviceMemory,
};
