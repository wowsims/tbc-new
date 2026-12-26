import { BulkRankingStep, BulkSimRequest, ComputeStatsRequest, ErrorOutcome, ErrorOutcomeType, Raid } from '@generated/proto/api';
import { Class, ConsumesSpec, Debuffs, EquipmentSpec, Stat, UnitStats } from '@generated/proto/common';
import { queue } from 'async';

import { finalStatsPassConstraints } from '../../bulk/stat_constraints';
import { characterSheetDebuffStats, characterSheetExposeWeaknessAgility } from '../../player/debuff_stats';
import { Database } from '../../proto/database';
import { Stats } from '../../proto/stats';
import { SimSignals } from '../../sim_signal_manager';
import { WorkerPool, WorkerProgressCallback } from '../../workers/worker_pool';
import { bulkSimCandidateEquipment } from './candidate_equipment';
import { makeBulkSimStepProgressEmitter } from './step_progress';

export type ConcurrentBulkSimCandidate = {
	index: number;
	gear: EquipmentSpec;
};

// Stat constraints (BulkSettings.stat_constraints) drop candidates whose final stats fail
// any constraint, after gem optimization and before the ranking. Final stats are the
// ones the character sheet shows, so a surviving candidate displays matching numbers once
// equipped. Mirrors sim/core/bulk/constraints.go.

export type BulkSimConstraintFilterResult = {
	candidates: ConcurrentBulkSimCandidate[];
	skipped: number;
	error?: ErrorOutcome;
};

// The scratch request avoids cloning the raid and its merged SimDatabase per candidate.
// Reuse is safe because each call sets every field a candidate changes and the worker call
// encodes it to binary synchronously, before the first await.
const makeComputeStatsRequestForCandidate = (
	candidate: ConcurrentBulkSimCandidate,
	scratch: ComputeStatsRequest,
	baseConsumables: ConsumesSpec | undefined,
): ComputeStatsRequest => {
	const player = scratch.raid!.parties[0].players[0];
	const gear = Database.getSync().lookupEquipmentSpec(candidate.gear);
	player.equipment = bulkSimCandidateEquipment(candidate.gear, gear);
	// Keep weapon stone imbues in sync with this candidate's weapon types, as the sims do. Adjusted
	// from the base character's: the rule drops a stone for a hand without a sharp or blunt weapon
	// and has nothing to restore it from, so adjusting the previous candidate's would carry a
	// dropped stone over to every candidate after it.
	if (baseConsumables) {
		player.consumables = gear.adjustImbues(baseConsumables);
	}
	return scratch;
};

// Keeps the candidates whose final stats satisfy every constraint, in order. With no
// constraints every candidate survives without any stats being computed. Progress is
// reported as the constraints step; an abort or the first stats error ends the check.
export const filterBulkSimCandidatesByConstraints = async (
	request: BulkSimRequest,
	candidates: ConcurrentBulkSimCandidate[],
	workerPool: WorkerPool,
	onProgress: WorkerProgressCallback,
	signals: SimSignals,
): Promise<BulkSimConstraintFilterResult> => {
	const constraints = request.bulkSettings?.statConstraints ?? [];
	if (!constraints.length || !candidates.length) return { candidates, skipped: 0 };

	const emitter = makeBulkSimStepProgressEmitter(onProgress, BulkRankingStep.BulkRankingStepConstraints, candidates.length, 0);
	emitter.report(0, 0);

	const scratch = ComputeStatsRequest.create({
		raid: Raid.clone(request.baseRequest!.raid!),
		encounter: request.baseRequest!.encounter,
		// Only the final stats are read, which the rotation and its prepull run do not change.
		skipRotation: true,
	});
	const debuffs = request.baseRequest!.raid!.debuffs ?? Debuffs.create();
	const basePlayer = request.baseRequest!.raid!.parties[0]?.players[0];
	const baseConsumables = basePlayer?.consumables;
	const passes = new Array<boolean>(candidates.length).fill(false);
	let completed = 0;
	let error: ErrorOutcome | undefined;
	// Same worker-saturating queue the gem pre-pass uses.
	const statsQueue = queue<{ candidate: ConcurrentBulkSimCandidate; idx: number }, Error>(
		async ({ candidate, idx }) => {
			if (error || signals.abort.isTriggered()) return;
			const result = await workerPool.computeStats(makeComputeStatsRequestForCandidate(candidate, scratch, baseConsumables));
			if (result.errorResult) {
				error ??= ErrorOutcome.create({ message: result.errorResult });
				return;
			}
			const finalStats = result.raidStats?.parties[0]?.players[0]?.finalStats ?? UnitStats.create();
			// Judged on the values the stats panel shows: final stats plus the raid's debuffs.
			const exposeWeaknessAgility = characterSheetExposeWeaknessAgility(
				debuffs,
				basePlayer?.class ?? Class.ClassUnknown,
				basePlayer?.talentsString ?? '',
				finalStats.stats[Stat.StatAgility] ?? 0,
			);
			const sheetStats = Stats.fromProto(finalStats).add(characterSheetDebuffStats(debuffs, exposeWeaknessAgility)).toProto();
			passes[idx] = finalStatsPassConstraints(constraints, sheetStats);
			completed++;
			emitter.report(completed, 0);
		},
		Math.max(1, Math.min(workerPool.getNumWorkers(), candidates.length)),
	);
	const queueErrorPromise = statsQueue.error();
	candidates.forEach((candidate, idx) => statsQueue.push({ candidate, idx }));
	await Promise.race([statsQueue.drain(), queueErrorPromise]);

	if (signals.abort.isTriggered()) return { candidates: [], skipped: 0, error: ErrorOutcome.create({ type: ErrorOutcomeType.ErrorOutcomeAborted }) };
	if (error) return { candidates: [], skipped: 0, error };
	const survivors = candidates.filter((_, idx) => passes[idx]);
	return { candidates: survivors, skipped: candidates.length - survivors.length };
};
