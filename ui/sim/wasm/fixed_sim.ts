import { RaidSimRequest, RaidSimResult } from '@generated/proto/api';

import { SimSignals } from '../sim_signal_manager';
import { ceilDiv } from '../utils/sums';
import { WorkerPool, WorkerProgressCallback } from '../workers/worker_pool';
import { runSingleSim } from './single_sim';

/**
 * A fixed count of one request, as runFixedSim in sim/core/sim.go runs it natively on rounds.Fixed: one lane on runLanes
 * in one block per worker, the count split evenly and the last block shorter where it does not divide, every block
 * combined in round order.
 */
export const runFixedSim = (
	request: RaidSimRequest,
	workerPool: WorkerPool,
	onProgress: WorkerProgressCallback,
	signals: SimSignals,
): Promise<RaidSimResult> => {
	const count = request.simOptions!.iterations;
	const blockIterations = ceilDiv(count, workerPool.getNumWorkers());
	return runSingleSim(request, workerPool, onProgress, signals, {
		maxIterations: count,
		blockIterations,
		decide: async round => ({ leave: [], end: (round + 1) * blockIterations >= count, projectedIterations: count }),
		presimTotal: count,
	});
};
