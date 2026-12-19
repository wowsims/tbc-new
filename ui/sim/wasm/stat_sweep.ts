import { ErrorOutcome, ProgressMetrics, StatSweepRequest, StatSweepResult } from '@generated/proto/api';

import { isStatSweepPrecisionRun } from '../settings/precision';
import { SimSignals } from '../sim_signal_manager';
import { WorkerPool, WorkerProgressCallback } from '../workers/worker_pool';
import { abortedOutcome, messageOf, progressCounts, roundDecider, runLanes, valuesBlockOf } from './round_runner';

/**
 * One stat's sweep on two or more workers, as runStatSweep in sim/core/statsweep.go runs it natively: the steps as lanes
 * of one run on runLanes, each round decided by the stat sweep rule through roundDecide. Each progress message and the
 * result carry the lanes Go reported as left, an aborted run's included.
 */
export const runConcurrentStatSweep = async (
	request: StatSweepRequest,
	workerPool: WorkerPool,
	onProgress: WorkerProgressCallback,
	signals: SimSignals,
): Promise<StatSweepResult> => {
	let lanes: StatSweepResult['lanes'] = [];
	// The run ends with the lanes that left, an error's included, even when onProgress throws on the way.
	const finish = (error?: ErrorOutcome): StatSweepResult => {
		const result = StatSweepResult.create({ lanes, error });
		try {
			onProgress(ProgressMetrics.create({ finalSweepResult: result }));
		} catch (thrown) {
			console.error(thrown);
		}
		return result;
	};

	let data;
	try {
		data = await workerPool.statSweepRequests(request);
	} catch (error) {
		return finish(ErrorOutcome.create({ message: messageOf(error) }));
	}
	if (data.error) return finish(data.error);
	if (signals.abort.isTriggered()) return finish(abortedOutcome());
	const rule = data.rule!;
	let precisionError = 0;

	const error = await runLanes(
		{
			laneCount: data.lanes.length,
			laneRequest: lane => data.lanes[lane],
			maxIterations: rule.maxIterations,
			// Every lane at the cap, the most the run can reach.
			initialTotal: data.lanes.length * rule.maxIterations,
			extract: valuesBlockOf,
			decide: roundDecider(workerPool, rule, result => {
				lanes = result.sweep?.lanes ?? lanes;
				precisionError = result.precisionError;
			}),
			onProgress: ({ completed, total, lanesDone, lanes: laneCount, decidedRounds }) =>
				onProgress(
					ProgressMetrics.create({
						...progressCounts(completed, total, isStatSweepPrecisionRun(request) && decidedRounds === 0),
						completedSims: lanesDone,
						totalSims: laneCount,
						sweepLanes: StatSweepResult.create({ lanes }),
						precisionError,
						precisionTarget: rule.sweep!.targetCi,
					}),
				),
		},
		workerPool,
		signals,
	);
	return finish(error);
};
