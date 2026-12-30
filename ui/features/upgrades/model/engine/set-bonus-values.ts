import type { GemContext } from './candidate-gems';
import { type ChainBuild, chainOrRepairError, chainSwapsWithRepairs } from './gear-swap';
import { type CopyLayout, repairErrorOr, requestOf } from './hit-budget';
import { MetaRepairError } from './meta-repair';
import { promisePool } from './promise-pool';
import type { SetBonusValue } from './rank-types';
import { SET_BONUS_SKIP_REASONS, setBonusSkipNote, type SkipReason } from './run-notes';
import { clearsSameGearNoise, errorText, isBuildFailure, isSimFailure, measureSameGearBonus } from './set-less-copies';
import type { SampleRunnerFor, SetPhaseContext } from './set-phase';
import type { SetReach } from './set-reach';
import { type DpsSample, type PlacedItem, setPieceSlots, type SetThreshold } from './set-value';

export type BonusTools = {
	readonly cachedSampleRun: SampleRunnerFor;
};

type BonusAt = {
	readonly setId: number;
	readonly label: string;
	readonly threshold: SetThreshold;
	readonly piecesWorn: number;
};

export async function measureSetBonusValues(
	ctx: SetPhaseContext,
	reach: SetReach,
	tools: BonusTools,
	nameOfSet: (setId: number) => string,
	screenedOut: ReadonlySet<number>,
): Promise<{ results: SetBonusValue[]; setIdsNotValued: number[] }> {
	const { setIdsWithCandidates, wornCounts, reachableCounts } = reach;
	const setIdsNotValued: number[] = [];
	const measured: Array<{ setId: number; label: string; piecesWorn: number; thresholds: number[] }> = [];
	for (const setId of setIdsWithCandidates) {
		const piecesWorn = wornCounts.get(setId) ?? 0;
		const thresholds = reachableCounts(setId, piecesWorn);
		if (thresholds.length === 0 || screenedOut.has(setId)) {
			setIdsNotValued.push(setId);
			continue;
		}
		measured.push({ setId, label: nameOfSet(setId), piecesWorn, thresholds });
	}

	const perSet = await promisePool(
		measured.map(({ setId, label, piecesWorn, thresholds }) => async () => {
			const setCtx: SetPhaseContext = { ...ctx, setBonusNotes: [], setCheckNotes: [] };
			const values: SetBonusValue[] = [];
			for (const threshold of thresholds) {
				values.push(await measureBonusAtCount(setCtx, reach, tools, { setId, label, threshold, piecesWorn }));
			}
			return { values, setCtx };
		}),
		ctx.deps.concurrency ?? 1,
	);
	const results: SetBonusValue[] = [];
	for (const { values, setCtx } of perSet) {
		results.push(...values);
		ctx.setBonusNotes.push(...setCtx.setBonusNotes);
		ctx.setCheckNotes.push(...setCtx.setCheckNotes);
	}
	return { results, setIdsNotValued };
}

async function measureBonusAtCount(ctx: SetPhaseContext, reach: SetReach, tools: BonusTools, at: BonusAt): Promise<SetBonusValue> {
	const { setId, label, threshold, piecesWorn } = at;
	const selected = addedPiecesOrNoSimValue(reach, at);
	if ('value' in selected) return selected.value;
	const { addedPieces } = selected;
	const fail = countFailures(ctx, at, addedPieces);
	const gear = buildAddedGear(ctx, addedPieces);
	if (gear instanceof MetaRepairError) return fail.repairFailed(gear);

	const checked = await checkSameGear(ctx, tools, at, addedPieces, gear, fail);
	if ('value' in checked) return checked.value;
	return {
		setId,
		setName: label,
		threshold,
		piecesWorn,
		addedPieceIds: addedPieces.map(p => p.itemId),
		sameGearDps: checked.sameGear.dps,
		sameGearSe: checked.sameGear.se,
	};
}

function addedPiecesOrNoSimValue(reach: SetReach, at: BonusAt): { value: SetBonusValue } | { addedPieces: PlacedItem[] } {
	const { setId, threshold } = at;
	const selection = reach.selectFor(setId, threshold);
	if (!selection.ok) {
		return { value: notValued(at, [], { unmeasured: 'insufficient-pieces' }) };
	}

	const addedPieces = selection.addedPieces;
	if (addedPieces.length === 1) {
		return {
			value: notValued(
				at,
				addedPieces.map(p => p.itemId),
				{ unmeasured: 'unmeasurable-at-this-worn-count' },
			),
		};
	}
	return { addedPieces };
}

type CountFailures = {
	repairFailed: (err: MetaRepairError) => SetBonusValue;
	notMeasured: (reason: SkipReason) => SetBonusValue;
};

function countFailures(ctx: SetPhaseContext, at: BonusAt, addedPieces: readonly PlacedItem[]): CountFailures {
	const { label, threshold } = at;
	return {
		repairFailed: err => {
			console.warn(`[upgrades] ${label} ${threshold}pc bonus's added pieces not measured: gem repair failed`, err);
			bonusNotMeasured(ctx, label, threshold, SET_BONUS_SKIP_REASONS.metaOff(err.message));
			return notValued(
				at,
				addedPieces.map(p => p.itemId),
				{ unmeasured: 'repair-failed' },
			);
		},
		notMeasured: reason => {
			bonusNotMeasured(ctx, label, threshold, reason);
			return notValued(
				at,
				addedPieces.map(p => p.itemId),
				{ unmeasured: 'sim-failed' },
			);
		},
	};
}

type AddedGear = {
	readonly builtGear: ChainBuild;
	readonly rebuildGear: (g: GemContext) => ChainBuild;
};

export function buildAddedGear(ctx: SetPhaseContext, addedPieces: readonly PlacedItem[]): AddedGear | MetaRepairError {
	const { equipment, gems } = ctx;
	const gearBuild = chainOrRepairError(equipment, addedPieces, gems);
	if (gearBuild instanceof MetaRepairError) return gearBuild;
	return { builtGear: gearBuild, rebuildGear: g => chainSwapsWithRepairs(equipment, addedPieces, g) };
}

async function checkSameGear(
	ctx: SetPhaseContext,
	tools: BonusTools,
	at: BonusAt,
	addedPieces: readonly PlacedItem[],
	gear: AddedGear,
	fail: CountFailures,
): Promise<{ sameGear: DpsSample } | { value: SetBonusValue }> {
	const { setId, label, threshold } = at;
	let repairError: MetaRepairError | undefined;
	const addedRequestsFor = async (copiesList: readonly CopyLayout[]) => {
		const entries = repairErrorOr(await ctx.requestsPerLayout(gear.rebuildGear, gear.builtGear, copiesList));
		if (entries instanceof MetaRepairError) {
			repairError ??= entries;
			const failed = { buildError: errorText(entries) };
			return copiesList.map(() => failed);
		}
		return entries.map(requestOf);
	};

	const measured = await measureSameGearBonus(
		tools.cachedSampleRun(`${label} ${threshold}pc same-gear bonus`),
		setPieceSlots(gear.builtGear.equipment, setId),
		threshold - 1,
		addedRequestsFor,
	);
	if (repairError) return { value: fail.repairFailed(repairError) };
	if (!measured || isSimFailure(measured) || isBuildFailure(measured)) {
		return {
			value: fail.notMeasured(
				!measured
					? SET_BONUS_SKIP_REASONS.measuringSimsNotBuilt
					: isSimFailure(measured)
						? SET_BONUS_SKIP_REASONS.simFailed(measured.simError)
						: SET_BONUS_SKIP_REASONS.notBuilt(measured.buildError),
			),
		};
	}
	if (!clearsSameGearNoise(measured.dps, measured.se, ctx.cutoff)) {
		return {
			value: notValued(
				at,
				addedPieces.map(p => p.itemId),
				{ sameGearDps: measured.dps, sameGearSe: measured.se, belowNoise: true },
			),
		};
	}
	return { sameGear: measured };
}

function notValued(at: BonusAt, addedPieceIds: number[], tail: Pick<SetBonusValue, 'sameGearDps' | 'sameGearSe' | 'belowNoise' | 'unmeasured'>): SetBonusValue {
	return {
		setId: at.setId,
		setName: at.label,
		threshold: at.threshold,
		piecesWorn: at.piecesWorn,
		addedPieceIds,
		...tail,
	};
}

export function bonusNotMeasured(ctx: SetPhaseContext, setName: string, threshold: SetThreshold, reason: SkipReason): void {
	ctx.setBonusNotes.push(setBonusSkipNote({ setName, threshold, reason }));
}
