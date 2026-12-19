import { BulkGearCandidate, BulkSimRequest, BulkSimStage, BulkSimStageMetrics, DistributionMetrics, ErrorOutcome } from '@generated/proto/api';
import { EquipmentSpec } from '@generated/proto/common';

import type { Gear } from '../../proto/gear';

export const getBulkSimBaselineGear = (request: BulkSimRequest) => request.baseRequest!.raid!.parties[0].players[0].equipment!;

// The equipment a candidate is simmed in. The backend cannot tell an inactive meta gem from an
// active one, so it is flagged off here as the UI flags it before any sim (gearAsBackendSpec in
// sim.ts). It is decided from the gems the candidate is simmed with, since the gem pass may have
// regemmed it after any flag on it was set. The candidate's own spec is left as it is.
// Mirrors equipBulkSimCandidate in sim/core/bulk/bulk_sim.go.
export const bulkSimCandidateEquipment = (gearSpec: EquipmentSpec, gear: Gear): EquipmentSpec => {
	const metaGemDisabled = gear.hasInactiveMetaGem();
	const equipment = EquipmentSpec.clone(gearSpec);
	equipment.items.forEach(item => (item.metaGemDisabled = metaGemDisabled));
	return equipment;
};

export type ConcurrentBulkSimCandidate = {
	index: number;
	gear: EquipmentSpec;
};

export type ConcurrentBulkSimCandidateResult = {
	candidate: ConcurrentBulkSimCandidate;
	dpsMetrics?: DistributionMetrics;
	error?: ErrorOutcome;
};

export type ConcurrentBulkSimStageConfig = {
	stage: BulkSimStage;
	minIterations?: number;
	targetErrorPct: number;
	minSurvivors?: number;
	maxSurvivors?: number;
	cullingCoefficient?: number;
};

export type ConcurrentBulkSimStageResult = {
	baseline?: ConcurrentBulkSimCandidateResult;
	results: ConcurrentBulkSimCandidateResult[];
	iterations: number;
	metrics: BulkSimStageMetrics;
};

export type ConcurrentBulkSimCandidateTask = {
	candidate: ConcurrentBulkSimCandidate;
	idx: number;
};

export type BulkSimReforgeCandidateTask = {
	candidate: BulkGearCandidate;
	position: number;
};
