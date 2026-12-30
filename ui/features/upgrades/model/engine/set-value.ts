import { getItem } from './items';
import type { PoolEntry } from './pool';
import type { SimObservation } from './seams/sim-runner';
import type { SimItemSpec } from './slots';

export type SetThreshold = number;

export type CountsAsBreak = (setId: number, count: number) => boolean;

export type UnmeasuredReason = 'insufficient-pieces' | 'sim-failed' | 'repair-failed' | 'unmeasurable-at-this-worn-count';

export function setCounts(equipment: readonly SimItemSpec[]): Map<number, number> {
	const counts = new Map<number, number>();
	for (const spec of equipment) {
		if (!spec.id) continue;
		const setId = getItem(spec.id)?.setId;
		if (setId == null) continue;
		counts.set(setId, (counts.get(setId) ?? 0) + 1);
	}
	return counts;
}

export function setPieceSlots(equipment: readonly SimItemSpec[], setId: number): number[] {
	return equipment.flatMap((spec, i) => (spec.id && getItem(spec.id)?.setId === setId ? [i] : []));
}

export function bonusCountOf(bonusName: string): number | undefined {
	const match = / \((\d+)pc\)$/.exec(bonusName);
	return match ? Number(match[1]) : undefined;
}

export function setNameOf(equipment: readonly SimItemSpec[], setId: number, moreItemIds: readonly number[] = []): string {
	for (const spec of equipment) {
		if (!spec.id) continue;
		const item = getItem(spec.id);
		if (item?.setId === setId && item.setName) return item.setName;
	}
	for (const itemId of moreItemIds) {
		const item = getItem(itemId);
		if (item?.setId === setId && item.setName) return item.setName;
	}
	return `set ${setId}`;
}

export type PlacedItem = {
	itemId: number;
	slotIndex: number;
};

export type AddedPiecesResult = { ok: true; piecesWorn: number; addedPieces: PlacedItem[] } | { ok: false; reason: 'insufficient-pieces' };

export type OwnDelta = {
	itemId: number;
	slotIndex: number;
	deltaDps: number;
	se: number;
};

export function selectAddedPieces(
	setId: number,
	threshold: SetThreshold,
	equipment: readonly SimItemSpec[],
	poolCandidates: readonly PoolEntry[],
	ownDeltas: readonly OwnDelta[],
	slotIndexForPoolEntry: (entry: PoolEntry) => number | undefined,
): AddedPiecesResult {
	const wornSlotIndices = new Set<number>();
	let piecesWorn = 0;
	for (let i = 0; i < equipment.length; i++) {
		const spec = equipment[i];
		if (!spec?.id) continue;
		if (getItem(spec.id)?.setId === setId) {
			piecesWorn++;
			wornSlotIndices.add(i);
		}
	}

	const needed = threshold - piecesWorn;
	if (needed <= 0) {
		return { ok: true, piecesWorn, addedPieces: [] };
	}

	const deltaByItemId = new Map(ownDeltas.map(d => [d.itemId, d] as const));

	const bestPerSlot = new Map<number, OwnDelta & { itemId: number }>();
	for (const entry of poolCandidates) {
		const item = getItem(entry.itemId);
		if (item?.setId !== setId) continue;
		const slotIndex = slotIndexForPoolEntry(entry);
		if (slotIndex === undefined) continue;
		if (wornSlotIndices.has(slotIndex)) continue;
		const delta = deltaByItemId.get(entry.itemId);
		if (!delta) continue;

		const current = bestPerSlot.get(slotIndex);
		if (!current || delta.deltaDps > current.deltaDps || (delta.deltaDps === current.deltaDps && delta.itemId < current.itemId)) {
			bestPerSlot.set(slotIndex, delta);
		}
	}

	const candidates = [...bestPerSlot.values()].sort((a, b) => (b.deltaDps !== a.deltaDps ? b.deltaDps - a.deltaDps : a.itemId - b.itemId));

	if (candidates.length < needed) {
		return { ok: false, reason: 'insufficient-pieces' };
	}

	const addedPieces: PlacedItem[] = candidates
		.slice(0, needed)
		.map(c => ({
			itemId: c.itemId,
			slotIndex: c.slotIndex,
		}))
		.sort((a, b) => a.slotIndex - b.slotIndex);

	return { ok: true, piecesWorn, addedPieces };
}

export type BrokenSetBonus = {
	setId: number;
	setName: string;
	threshold: SetThreshold;
	piecesBefore: number;
	piecesAfter: number;
};

export const bonusKey = (b: { setId: number; threshold: number }): string => `${b.setId}:${b.threshold}`;

export function brokenThresholds(setId: number, before: number, after: number, countsAsBreak: CountsAsBreak): SetThreshold[] {
	const broken: SetThreshold[] = [];
	for (let t = before; t > after && t >= 2; t--) {
		if (countsAsBreak(setId, t)) broken.push(t);
	}
	return broken;
}

export function brokenSetBonuses(
	equipment: readonly SimItemSpec[],
	addedPieces: readonly PlacedItem[],
	completingSetId: number,
	countsAsBreak: CountsAsBreak,
): BrokenSetBonus[] {
	const before = setCounts(equipment);
	const after = new Map(before);
	for (const piece of addedPieces) {
		const displaced = equipment[piece.slotIndex]?.id;
		const displacedSetId = displaced ? getItem(displaced)?.setId : undefined;
		if (displacedSetId != null) {
			after.set(displacedSetId, (after.get(displacedSetId) ?? 0) - 1);
		}
		const addedSetId = getItem(piece.itemId)?.setId;
		if (addedSetId != null) {
			after.set(addedSetId, (after.get(addedSetId) ?? 0) + 1);
		}
	}

	const broken: BrokenSetBonus[] = [];
	for (const [setId, piecesBefore] of before) {
		if (setId === completingSetId) continue;
		const piecesAfter = after.get(setId) ?? 0;
		if (piecesAfter >= piecesBefore) continue;
		for (const threshold of brokenThresholds(setId, piecesBefore, piecesAfter, countsAsBreak)) {
			broken.push({
				setId,
				setName: setNameOf(equipment, setId),
				threshold,
				piecesBefore,
				piecesAfter,
			});
		}
	}
	return broken.sort((a, b) => (a.setId !== b.setId ? a.setId - b.setId : b.threshold - a.threshold));
}

export type DpsSample = { dps: number; se: number };

export function sampleOf(observation: Pick<SimObservation, 'dps' | 'stdev'>, iterations: number): DpsSample {
	return { dps: observation.dps, se: observation.stdev / Math.sqrt(iterations) };
}
