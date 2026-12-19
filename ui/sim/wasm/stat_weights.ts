import { ErrorOutcome, ProgressMetrics, StatWeightsCalcRequest, StatWeightsRequest, StatWeightsResult, StatWeightsStatProgress } from '@generated/proto/api';

import { isStatWeightsPrecisionRun } from '../settings/precision';
import { SimSignals } from '../sim_signal_manager';
import { WorkerPool, WorkerProgressCallback } from '../workers/worker_pool';
import { abortedOutcome, messageOf, progressCounts, roundDecider, runLanes, sendErrorResult, valuesBlockOf } from './round_runner';

/**
 * Stat weights on two or more workers, as runStatWeights in sim/core/statweight.go runs them natively: the baseline and
 * every stat's runs as lanes of one run on runLanes, each round decided by the stat weights rule through roundDecide, and
 * the weights computed from the inputs the round that ends the run carries.
 */
export const runConcurrentStatWeights = async (
	request: StatWeightsRequest,
	workerPool: WorkerPool,
	onProgress: WorkerProgressCallback,
	signals: SimSignals,
): Promise<StatWeightsResult> => {
	const failure = (error: string | ErrorOutcome): StatWeightsResult =>
		sendErrorResult(
			error,
			onProgress,
			error => StatWeightsResult.create({ error }),
			finalWeightResult => ProgressMetrics.create({ finalWeightResult }),
		);

	const requests = await workerPool.statWeightRequests(request);
	if (requests.error) return failure(requests.error);
	if (signals.abort.isTriggered()) return failure(abortedOutcome());
	const rule = requests.rule!;
	// The rule's lane order: the baseline, then each stat's run below the baseline where it has one and its run above. TBC
	// weighs melee hit, spell hit and expertise rating and the hit percents above the baseline only, so their requestLow is unset.
	const lanes = [
		requests.baseRequest!,
		...requests.statSimRequests.flatMap(({ requestLow, requestHigh }) => (requestLow ? [requestLow, requestHigh!] : [requestHigh!])),
	];
	let calc: StatWeightsCalcRequest | undefined;
	let precisionError = 0;
	// Every stat as the last decision left it, as the native run's progress names them: at no progress before the first.
	let weightStats = rule.weights!.stats.map(({ unitStat }) => StatWeightsStatProgress.create({ unitStat }));

	const error = await runLanes(
		{
			laneCount: lanes.length,
			laneRequest: lane => lanes[lane],
			maxIterations: rule.maxIterations,
			// Every lane at the cap, the most the run can reach.
			initialTotal: lanes.length * rule.maxIterations,
			extract: valuesBlockOf,
			decide: roundDecider(workerPool, rule, result => {
				calc = result.weightsCalc;
				precisionError = result.precisionError;
				weightStats = result.weightStats;
			}),
			onProgress: ({ completed, total, lanesDone, lanes, decidedRounds }) =>
				onProgress(
					ProgressMetrics.create({
						...progressCounts(completed, total, isStatWeightsPrecisionRun(request) && decidedRounds === 0),
						completedSims: lanesDone,
						totalSims: lanes,
						precisionError,
						precisionTarget: rule.weights?.target?.epCi ?? 0,
						weightStats,
					}),
				),
		},
		workerPool,
		signals,
	);
	if (error) return failure(error);
	if (!calc) return failure('The run ended with no weights to compute.');

	try {
		const result = await workerPool.statWeightCompute(calc);
		if (result.error) return failure(result.error);
		onProgress(ProgressMetrics.create({ finalWeightResult: result }));
		return result;
	} catch (error) {
		return failure(messageOf(error));
	}
};
