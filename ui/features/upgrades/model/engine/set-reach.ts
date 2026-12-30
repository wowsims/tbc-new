import { chainOrRepairError, chainSwapsWithRepairs } from './gear-swap';
import { repairErrorOr, requestOf } from './hit-budget';
import { getItem } from './items';
import { MetaRepairError } from './meta-repair';
import { type PoolEntry, simSlotsForPoolSlot } from './pool';
import type { CrossingCheck } from './rank-types';
import { SET_BONUS_SKIP_REASONS, setBonusCountsSkipNote, type SkipReason } from './run-notes';
import { bonusNotMeasured } from './set-bonus-values';
import { clearsSameGearNoise, errorText, isBuildFailure, isSimFailure, measureSameGearBonus } from './set-less-copies';
import type { SampleRunnerFor, SetPhaseContext } from './set-phase';
import {
	type AddedPiecesResult,
	bonusCountOf,
	type OwnDelta,
	type PlacedItem,
	selectAddedPieces,
	setCounts,
	setNameOf,
	setPieceSlots,
	type SetThreshold,
} from './set-value';
import { SimCancelled } from './sim-calls';
import { SIM_ORDER, type SimItemSpec } from './slots';

export type SetReach = {
	readonly setIdsWithCandidates: ReadonlySet<number>;
	readonly wornCounts: ReadonlyMap<number, number>;
	readonly selectFor: (setId: number, threshold: SetThreshold) => AddedPiecesResult;
	readonly bonusCounts: ReadonlyMap<number, ReadonlySet<number>>;
	readonly reachableCounts: (setId: number, piecesWorn: number) => SetThreshold[];
	readonly firstSlotIndexByItemId: Map<number, number>;
};

export async function setReach(ctx: SetPhaseContext, nameOfSet: (setId: number) => string): Promise<SetReach> {
	const { candidates, equipment, input, ownDeltasByItemId, setCheckNotes } = ctx;
	const setIdsWithCandidates = new Set<number>();
	for (const entry of candidates) {
		const setId = getItem(entry.itemId)?.setId;
		if (setId != null) setIdsWithCandidates.add(setId);
	}

	const wornCounts = setCounts(equipment);
	const slotIndexForPoolEntry = (entry: PoolEntry): number | undefined => {
		for (const slotName of simSlotsForPoolSlot(entry.slot, input.spec, entry.itemId)) {
			const idx = SIM_ORDER.indexOf(slotName);
			if (idx >= 0) return idx;
		}
		return undefined;
	};

	const selectFor = (setId: number, threshold: SetThreshold) =>
		selectAddedPieces(setId, threshold, equipment, candidates, [...ownDeltasByItemId.values()], slotIndexForPoolEntry);
	const addedByCount = (setId: number, piecesWorn: number) => {
		const out: Array<{ count: SetThreshold; pieces: PlacedItem[] }> = [];
		for (let t = Math.max(2, piecesWorn + 1); ; t++) {
			const selection = selectFor(setId, t);
			if (!selection.ok) break;
			out.push({ count: t, pieces: selection.addedPieces });
		}
		return out;
	};
	const bonusCounts = await setBonusCountsInReach(
		ctx,
		setIdsWithCandidates,
		setId => {
			const byCount = addedByCount(setId, wornCounts.get(setId) ?? 0);
			return byCount[byCount.length - 1]?.pieces;
		},
		(setId, reason) =>
			setCheckNotes.push(
				setBonusCountsSkipNote({
					setName: nameOfSet(setId),
					reason,
				}),
			),
	);
	const reachableCounts = (setId: number, piecesWorn: number): SetThreshold[] => {
		const known = bonusCounts.get(setId);
		return addedByCount(setId, piecesWorn)
			.map(entry => entry.count)
			.filter(t => !known || known.has(t));
	};

	const firstSlotIndexByItemId = new Map<number, number>();
	for (const entry of candidates) {
		const idx = slotIndexForPoolEntry(entry);
		if (idx === undefined) continue;
		if (!firstSlotIndexByItemId.has(entry.itemId)) {
			firstSlotIndexByItemId.set(entry.itemId, idx);
		}
	}
	return { setIdsWithCandidates, wornCounts, selectFor, bonusCounts, reachableCounts, firstSlotIndexByItemId };
}

export async function setBonusCountsInReach(
	ctx: SetPhaseContext,
	setIds: ReadonlySet<number>,
	mostAddedPieces: (setId: number) => PlacedItem[] | undefined,
	onNotRead: (setId: number, reason: SkipReason) => void,
): Promise<Map<number, ReadonlySet<number>>> {
	const { equipment, gems, composeFor } = ctx;
	const { sim } = ctx.deps;
	const out = new Map<number, ReadonlySet<number>>();
	if (!sim.activeSetBonuses) return out;
	const read = (eq: readonly SimItemSpec[]) => sim.activeSetBonuses!(composeFor(eq));
	let wornNames: ReadonlySet<string> | undefined;
	for (const setId of [...setIds].sort((a, b) => a - b)) {
		const top = mostAddedPieces(setId);
		if (!top) continue;
		const build = chainOrRepairError(equipment, top, gems);
		if (build instanceof MetaRepairError) {
			console.warn(`[upgrades] set ${setId}: its bonus counts were not read, the added pieces' gem repair failed`, build);
			onNotRead(setId, SET_BONUS_SKIP_REASONS.metaOff(build.message));
			out.set(setId, new Set());
			continue;
		}
		try {
			wornNames ??= new Set(await read(equipment));
			const counts = new Set<number>();
			for (const name of await read(build.equipment)) {
				if (wornNames.has(name)) continue;
				const count = bonusCountOf(name);
				if (count !== undefined) counts.add(count);
			}
			out.set(setId, counts);
		} catch (err) {
			if (!(err instanceof SimCancelled)) {
				console.warn(`[upgrades] set ${setId}: its bonus counts were not read`, err);
				onNotRead(setId, SET_BONUS_SKIP_REASONS.bonusListFailed(errorText(err)));
			}
			out.set(setId, new Set());
		}
	}
	return out;
}

export async function measureCrossingChecks(ctx: SetPhaseContext, reach: SetReach, cachedSampleRun: SampleRunnerFor): Promise<CrossingCheck[]> {
	const { candidates, equipment, gems, ownDeltasByItemId, cutoff, requestsPerLayout } = ctx;
	const { setIdsWithCandidates, wornCounts, bonusCounts } = reach;
	const crossingChecks: CrossingCheck[] = [];
	for (const setId of [...setIdsWithCandidates].sort((a, b) => a - b)) {
		const worn = wornCounts.get(setId) ?? 0;
		if (worn < 1) continue;
		if (bonusCounts.get(setId)?.has(worn + 1) === false) continue;
		const wornSlots = new Set(setPieceSlots(equipment, setId));
		let best: OwnDelta | undefined;
		for (const entry of candidates) {
			if (getItem(entry.itemId)?.setId !== setId) continue;
			const ownDelta = ownDeltasByItemId.get(entry.itemId);
			if (!ownDelta || wornSlots.has(ownDelta.slotIndex)) continue;
			if (!best || ownDelta.deltaDps > best.deltaDps || (ownDelta.deltaDps === best.deltaDps && ownDelta.itemId < best.itemId)) {
				best = ownDelta;
			}
		}
		if (!best) continue;
		const crossing = [{ slotIndex: best.slotIndex, itemId: best.itemId }];
		const swapped = chainOrRepairError(equipment, crossing, gems);
		const crossingBuild = swapped instanceof MetaRepairError ? undefined : swapped;
		const setName = setNameOf(equipment, setId);
		let layoutRepairFailed = false;
		const nextPieceResult = crossingBuild
			? await measureSameGearBonus(
					cachedSampleRun(`${setName} ${worn + 1}pc crossing check`),
					setPieceSlots(crossingBuild.equipment, setId),
					worn,
					async copiesList => {
						const entries = repairErrorOr(await requestsPerLayout(g => chainSwapsWithRepairs(equipment, crossing, g), crossingBuild, copiesList));
						if (!(entries instanceof MetaRepairError)) {
							return entries.map(requestOf);
						}
						layoutRepairFailed = true;
						return copiesList.map(() => ({ buildError: errorText(entries) }));
					},
				)
			: undefined;
		const measured = layoutRepairFailed ? undefined : nextPieceResult;
		if (isSimFailure(measured)) {
			bonusNotMeasured(ctx, setName, worn + 1, SET_BONUS_SKIP_REASONS.simFailed(measured.simError));
		}
		if (isBuildFailure(measured)) {
			bonusNotMeasured(ctx, setName, worn + 1, SET_BONUS_SKIP_REASONS.notBuilt(measured.buildError));
		}
		const value = isSimFailure(measured) || isBuildFailure(measured) ? undefined : measured;
		crossingChecks.push({
			setId,
			count: worn + 1,
			itemId: best.itemId,
			...(value ? { dps: value.dps, se: value.se } : {}),
			cleared: value !== undefined && clearsSameGearNoise(value.dps, value.se, cutoff),
		});
	}
	return crossingChecks;
}
