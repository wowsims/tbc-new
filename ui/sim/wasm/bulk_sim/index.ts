import {
	BulkGearCandidate,
	BulkRankingBlock,
	BulkRankingCloseRequest,
	BulkRankingDecideRequest,
	BulkRankingDecideResult,
	BulkRankingOpenRequest,
	BulkRankingStep,
	BulkSimRequest,
	BulkSimResult,
	ErrorOutcome,
	PrecisionMetric,
	ProgressMetrics,
	RaidSimRequest,
	RaidSimResult,
	SimOptions,
} from '@generated/proto/api';
import { EquipmentSpec } from '@generated/proto/common';
import { SimRequest } from '@worker/types';

import { Database } from '../../proto/database';
import { getGearIdentityKey } from '../../proto/items';
import { isPrecisionRun, MAX_ITERATIONS } from '../../settings/precision';
import { SimSignals } from '../../sim_signal_manager';
import { isDevMode } from '../../utils/env';
import { noop } from '../../utils/misc';
import { generateRequestId, WorkerPool, WorkerProgressCallback } from '../../workers/worker_pool';
import { abortedOutcome, decisionOf, messageOf, runLanes, sendErrorResult } from '../round_runner';
import { bulkSimCandidateEquipment } from './candidate_equipment';
import { ConcurrentBulkSimCandidate, filterBulkSimCandidatesByConstraints } from './constraints';
import { optimizeReforgeCandidates } from './reforge';

// The worker that holds the session. A resize never removes worker 0.
const SESSION_WORKER = 0;

// Every result, an error's too, carries the gem pre-pass's optimized candidates: sim.ts writes them to the reforge cache
// whatever the run's outcome.
const makeAndSendBulkSimError = (
	err: string | ErrorOutcome,
	onProgress: WorkerProgressCallback,
	optimizedCandidates: BulkGearCandidate[] = [],
): BulkSimResult =>
	sendErrorResult(
		err,
		onProgress,
		error => BulkSimResult.create({ error, optimizedCandidates: optimizedCandidates.map(candidate => BulkGearCandidate.clone(candidate)) }),
		finalBulkSimResult => ProgressMetrics.create({ rankingStep: BulkRankingStep.BulkRankingStepError, finalBulkSimResult }),
		thrown => console.error(messageOf(thrown)),
	);

// As bulkSimProgressCounts in sim/core/bulk/progress.go: scaled together past the int32 range so the fractions hold.
const bulkSimProgressCounts = (completed: number, total: number, projected: number) => {
	const largest = Math.max(total, projected);
	if (largest <= MAX_ITERATIONS) return { completedIterations: completed, totalIterations: total, projectedIterations: projected };
	const scale = MAX_ITERATIONS / largest;
	return {
		completedIterations: Math.trunc(completed * scale),
		totalIterations: Math.trunc(total * scale),
		projectedIterations: Math.trunc(projected * scale),
	};
};

// As validateBulkSimFinish in sim/core/bulk/ranking.go: a Target ± above 0, else an iteration count above 0.
const validateBulkSimFinish = (simOptions: SimOptions): string => {
	if (isPrecisionRun(simOptions)) {
		const target = simOptions.precision!.targetErrorPct;
		return target > 0 ? '' : `[USER_ERROR] A Target ± run needs a SimPrecision.target_error_pct above 0, not ${target}.`;
	}
	if (simOptions.iterations <= 0) return '[USER_ERROR] [Bulk sim] A run needs a SimOptions.precision or SimOptions.iterations above 0.';
	return '';
};

// As validateBulkSimRequest in sim/core/bulk/bulk_sim.go, so a setting that cannot finish is refused before the gem
// pre-pass, as natively before the candidates are generated.
const validateBulkSimRequest = (request: BulkSimRequest): string => {
	if (!request) return '[Bulk sim] Request is empty';
	if (!request.baseRequest) return '[Bulk sim] Base request is empty';
	if (!request.baseRequest.raid) return '[Bulk sim] Raid is empty';
	if (!request.baseRequest.simOptions) return '[Bulk sim] Sim options are empty';
	const finishError = validateBulkSimFinish(request.baseRequest.simOptions);
	if (finishError) return finishError;
	const player = request.baseRequest.raid.parties[0]?.players[0];
	if (!player || !player.class) return '[Bulk Sim] First player is empty';
	if (!player.equipment) return '[Bulk sim] Baseline gear is empty';
	return '';
};

// A lane's request: the base request in the lane's gear, its meta gem flagged off when the gear's gems leave it inactive
// (bulkSimCandidateEquipment). It shares every nested message with the base request but the first player's, which
// shares its own but the gear and consumables. The weapon stones are the ones that fit the lane's weapons.
export const laneRequestOf = (base: RaidSimRequest, gear: EquipmentSpec | undefined): RaidSimRequest => {
	const raid = base.raid!;
	const [party, ...parties] = raid.parties;
	const [player, ...players] = party.players;
	const dressed = gear && Database.getSync().lookupEquipmentSpec(gear);
	let consumables = player.consumables;
	if (consumables && dressed && (consumables.mhImbueId || consumables.ohImbueId)) {
		consumables = dressed.adjustImbues(consumables);
	}
	const equipment = gear && dressed ? bulkSimCandidateEquipment(gear, dressed) : gear;
	return { ...base, raid: { ...raid, parties: [{ ...party, players: [{ ...player, equipment, consumables }, ...players] }, ...parties] } };
};

// The base request with its bulk player in `gear`, sharing every other message.
const withBaselineGear = (base: RaidSimRequest, gear: EquipmentSpec): RaidSimRequest => {
	const raid = base.raid!;
	const [party, ...parties] = raid.parties;
	const [player, ...players] = party.players;
	return { ...base, raid: { ...raid, parties: [{ ...party, players: [{ ...player, equipment: gear }, ...players] }, ...parties] } };
};

// What the ranking reads of a block, by iteration: the raid's DPS and the first player's other metrics, as Extract in
// sim/core/bulk/ranking.go reads them, in PrecisionMetric order.
const rankingBlockOf = (ranked: PrecisionMetric, lane: number, result: RaidSimResult): BulkRankingBlock => {
	const player = result.raidMetrics?.parties[0]?.players[0];
	const metrics = [result.raidMetrics?.dps, player?.hps, player?.threat, player?.dtps, player?.tmi].map(metric => metric?.allValues ?? []);
	const others = Float64Array.from(metrics.filter((_, metric) => metric !== ranked).flat());
	return BulkRankingBlock.create({ lane, values: metrics[ranked], otherValues: new Uint8Array(others.buffer) });
};

/**
 * Batch in the browser, as runBulkSim in sim/core/bulk/bulk_sim.go runs it natively. The gem optimizer's pre-pass gems the
 * candidates first, then the stat constraints drop those whose final stats fail them, a Builds request takes its
 * baseline from the survivors, and only then does the ranking open, on the survivors: the baseline and every survivor as
 * lanes of one run on runLanes, each round decided by the ranking in a session that worker 0 holds for the run. The
 * session gets each block's values alone, and the round that ends the ranking carries the result.
 */
export const runConcurrentBulkSim = async (
	request: BulkSimRequest,
	workerPool: WorkerPool,
	onProgress: WorkerProgressCallback,
	signals: SimSignals,
	onReforgeCandidateOptimized?: (candidate: BulkGearCandidate, optimizedGear: EquipmentSpec) => void | Promise<void>,
): Promise<BulkSimResult> => {
	if (isDevMode()) {
		console.log(`Running bulk sim using ${workerPool.getNumWorkers()} wasm workers.`);
	}

	const validationError = validateBulkSimRequest(request);
	if (validationError) return makeAndSendBulkSimError(validationError, onProgress);
	const startedAt = Date.now();

	// 1. The gem optimizer's pre-pass.
	if (request.reforgeRequest) {
		const reforgeResult = await optimizeReforgeCandidates(request, workerPool, onProgress, signals, onReforgeCandidateOptimized);
		request = reforgeResult.request;
		if (reforgeResult.aborted) return makeAndSendBulkSimError(abortedOutcome(), onProgress, request.optimizedCandidates);
	}
	const optimizedCandidates = request.optimizedCandidates;

	// 2. The stat constraints, on the gemmed candidates, so they see the same final stats a surviving gear set shows.
	const gemmed = request.candidates.flatMap(candidate => (candidate.gear ? [{ index: candidate.index, gear: candidate.gear }] : []));
	const constraintResult = await filterBulkSimCandidatesByConstraints(request, gemmed, workerPool, onProgress, signals);
	if (constraintResult.error) return makeAndSendBulkSimError(constraintResult.error, onProgress, optimizedCandidates);
	const survivors = constraintResult.candidates.map(candidate => BulkGearCandidate.create(candidate));
	// As bulkSimConstraintCounts in sim/core/bulk/bulk_sim.go: a gear set wearing the baseline's items is checked but not
	// counted. The gem pre-pass keeps the equipped combination only when it regems it, which the constraints decide. A
	// Builds request's baseline is one of its candidates, so it counts every candidate.
	const baselineKey = request.baselineFromCandidates ? null : getGearIdentityKey(request.baseRequest!.raid!.parties[0].players[0].equipment!);
	const counted = (candidates: ConcurrentBulkSimCandidate[]) => candidates.filter(candidate => getGearIdentityKey(candidate.gear) !== baselineKey).length;
	const constrained = !!request.bulkSettings?.statConstraints.length;
	const checkedByConstraints = constrained ? counted(gemmed) : 0;
	const skippedByConstraints = constrained ? checkedByConstraints - counted(constraintResult.candidates) : 0;

	// 3. A Builds request's baseline, as runBulkSim promotes it: the lowest-index survivor, whose gear the base request's
	// stands in for. With none, the request ranks nothing.
	let baselineRequest = request.baseRequest!;
	let baselineIndex = -1;
	if (request.baselineFromCandidates) {
		if (!survivors.length) {
			const result = BulkSimResult.create({ optimizedCandidates, checkedByConstraints, skippedByConstraints });
			onProgress(ProgressMetrics.create({ rankingStep: BulkRankingStep.BulkRankingStepComplete, finalBulkSimResult: result }));
			return result;
		}
		const promoted = survivors.reduce((lowest, candidate) => (candidate.index < lowest.index ? candidate : lowest));
		survivors.splice(survivors.indexOf(promoted), 1);
		baselineIndex = promoted.index;
		baselineRequest = withBaselineGear(baselineRequest, promoted.gear!);
	}

	// 4. The ranking, of the survivors alone. The session reads the run's seed from the request, so a seed of 0 is drawn
	// here, once.
	const simOptions = baselineRequest.simOptions!;
	const base: RaidSimRequest = {
		...baselineRequest,
		requestId: request.requestId,
		simOptions: { ...simOptions, randomSeed: simOptions.randomSeed || BigInt(Date.now()), debug: false, debugFirstIteration: false, saveAllValues: true },
	};
	const rankedRequest: BulkSimRequest = { ...request, baseRequest: base, candidates: survivors, optimizedCandidates: [], reforgeRequest: undefined };
	const gears = [base.raid!.parties[0].players[0].equipment, ...survivors.map(candidate => candidate.gear)];
	const session = generateRequestId(SimRequest.bulkRankingOpen);
	const close = () => workerPool.bulkRankingClose(BulkRankingCloseRequest.create({ session }), SESSION_WORKER).catch(noop);

	try {
		const opened = await workerPool.bulkRankingOpen(
			BulkRankingOpenRequest.create({ session, request: rankedRequest, workers: workerPool.getNumWorkers() }),
			SESSION_WORKER,
		);
		if (opened.error) return makeAndSendBulkSimError(opened.error, onProgress, optimizedCandidates);
		if (opened.lanes !== gears.length)
			return makeAndSendBulkSimError(`The session opened ${opened.lanes} lanes for ${gears.length} gear sets.`, onProgress, optimizedCandidates);
		if (signals.abort.isTriggered()) return makeAndSendBulkSimError(abortedOutcome(), onProgress, optimizedCandidates);

		let last: BulkRankingDecideResult | undefined;
		const decide = async (round: number, _live: readonly number[], blocks: readonly BulkRankingBlock[]) => {
			const decided = await workerPool.bulkRankingDecide(BulkRankingDecideRequest.create({ session, round, blocks: [...blocks] }), SESSION_WORKER);
			if (!decided.error) last = decided;
			return decisionOf(decided);
		};

		const error = await runLanes(
			{
				laneCount: gears.length,
				laneRequest: lane => laneRequestOf(base, gears[lane]),
				extract: (lane, result) => rankingBlockOf(request.rankingMetric, lane, result),
				maxIterations: opened.maxIterations,
				initialTotal: Number(opened.projectedIterations),
				decide,
				decideWorker: SESSION_WORKER,
				onProgress: ({ completed, total, lanesDone, lanes, projected }) =>
					onProgress(
						ProgressMetrics.create({
							rankingStep: last?.step ?? opened.step,
							...bulkSimProgressCounts(completed, total, projected),
							completedSims: lanesDone,
							totalSims: lanes,
							dps: last?.baselineDps,
							precisionError: last?.errorPct,
							precisionTarget: opened.targetErrorPct,
							settledPairs: last?.settledPairs,
							totalPairs: last?.totalPairs,
						}),
					),
			},
			workerPool,
			signals,
		);
		if (error) return makeAndSendBulkSimError(error, onProgress, optimizedCandidates);
		const result = last?.result;
		if (!result) return makeAndSendBulkSimError('The ranking ended with no result.', onProgress, optimizedCandidates);
		result.optimizedCandidates = optimizedCandidates;
		if (result.baseline) result.baseline.candidateIndex = baselineIndex;
		result.checkedByConstraints = checkedByConstraints;
		result.skippedByConstraints = skippedByConstraints;
		result.timings!.totalSeconds = (Date.now() - startedAt) / 1000;
		onProgress(ProgressMetrics.create({ rankingStep: BulkRankingStep.BulkRankingStepComplete, finalBulkSimResult: result }));
		return result;
	} catch (error) {
		return makeAndSendBulkSimError(messageOf(error), onProgress, optimizedCandidates);
	} finally {
		close();
	}
};
