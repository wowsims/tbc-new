import { getItem } from './items';
import type { CrossingCheck, RankedItem, SetBonusValue, SetContext } from './rank-types';
import { brokenSetBonuses, type CountsAsBreak, setCounts, setNameOf, type SetThreshold } from './set-value';
import { brokenBonusWithDps } from './set-worn-ladder';
import type { SimItemSpec } from './slots';

function nextClearedThreshold(bonusesForSet: readonly SetBonusValue[], after: number): SetThreshold | null {
	const counts = bonusesForSet.filter(b => b.threshold > after && b.sameGearDps !== undefined && !b.belowNoise).map(b => b.threshold);
	return counts.length > 0 ? Math.min(...counts) : null;
}

export type SetContextArgs = {
	ranked: RankedItem[];
	setBonuses: readonly SetBonusValue[];
	equipment: readonly SimItemSpec[];
	brokenBonusDpsByKey: ReadonlyMap<string, number | undefined>;
	firstSlotIndexByItemId: ReadonlyMap<number, number>;
	countsAsBreak: CountsAsBreak;
	crossingChecks: readonly CrossingCheck[];
	setIdsNotValued: readonly number[];
};

type SetContextRun = {
	equipment: readonly SimItemSpec[];
	brokenBonusDpsByKey: ReadonlyMap<string, number | undefined>;
	firstSlotIndexByItemId: ReadonlyMap<number, number>;
	countsAsBreak: CountsAsBreak;
};

type ThresholdStatus = {
	piecesWornBefore: number;
	piecesAfterSwap: number;
	crossesThreshold: boolean;
	nextThreshold: SetThreshold | null;
};

type SetRow = ThresholdStatus & {
	itemId: number;
	setId: number;
	bonusesForSet: readonly SetBonusValue[];
	slotIndex: number | undefined;
};

type FutureBonuses = NonNullable<SetContext['futureBonuses']>;

export function applySetContext(args: SetContextArgs): void {
	const { ranked, setBonuses, equipment, crossingChecks, setIdsNotValued } = args;
	const wornCounts = setCounts(equipment);
	const bonusesBySet = new Map<number, SetBonusValue[]>();
	for (const b of setBonuses) {
		const list = bonusesBySet.get(b.setId) ?? [];
		list.push(b);
		bonusesBySet.set(b.setId, list);
	}
	for (const setId of setIdsNotValued) {
		if (!bonusesBySet.has(setId)) bonusesBySet.set(setId, []);
	}
	const run: SetContextRun = {
		equipment,
		brokenBonusDpsByKey: args.brokenBonusDpsByKey,
		firstSlotIndexByItemId: args.firstSlotIndexByItemId,
		countsAsBreak: args.countsAsBreak,
	};

	for (const item of ranked) {
		const setId = getItem(item.itemId)?.setId;
		if (setId == null) continue;
		const bonusesForSet = bonusesBySet.get(setId);
		if (!bonusesForSet) continue;

		const status = thresholdStatus(item, setId, bonusesForSet, wornCounts.get(setId) ?? 0, crossingChecks);
		const row: SetRow = { itemId: item.itemId, setId, bonusesForSet, slotIndex: run.firstSlotIndexByItemId.get(item.itemId), ...status };
		const singleBreaks = ownBreaksFor(run, row);
		const futureBonuses = futureBonusesFor(row);
		item.setContext = {
			setId,
			setName: bonusesForSet[0]?.setName ?? setNameOf(equipment, setId, [item.itemId]),
			piecesWornBefore: status.piecesWornBefore,
			piecesAfterSwap: status.piecesAfterSwap,
			nextThreshold: status.nextThreshold,
			crossesThreshold: status.crossesThreshold,
			...(singleBreaks ? { singleBreaks } : {}),
			...(futureBonuses.length > 0 ? { futureBonuses } : {}),
		};
	}
}

function thresholdStatus(
	item: RankedItem,
	setId: number,
	bonusesForSet: readonly SetBonusValue[],
	piecesWornBefore: number,
	crossingChecks: readonly CrossingCheck[],
): ThresholdStatus {
	const piecesAfterSwap = item.owned ? piecesWornBefore : piecesWornBefore + 1;
	const crossingCleared = crossingChecks.some(g => g.setId === setId && g.count === piecesWornBefore + 1 && g.cleared);
	const crossesThreshold = !item.owned && crossingCleared;
	const nextThreshold = nextClearedThreshold(bonusesForSet, piecesAfterSwap);
	return { piecesWornBefore, piecesAfterSwap, crossesThreshold, nextThreshold };
}

function ownBreaksFor(run: SetContextRun, row: SetRow): SetContext['singleBreaks'] {
	if (row.slotIndex === undefined) return undefined;
	const ownBreaks = brokenSetBonuses(run.equipment, [{ itemId: row.itemId, slotIndex: row.slotIndex }], row.setId, run.countsAsBreak);
	return ownBreaks.length > 0 ? ownBreaks.map(brk => brokenBonusWithDps(brk, run.brokenBonusDpsByKey)) : undefined;
}

function futureBonusesFor(row: SetRow): FutureBonuses {
	const { bonusesForSet, piecesWornBefore, piecesAfterSwap } = row;
	const advancesPieceCount = piecesAfterSwap > piecesWornBefore;
	const futureThresholds = bonusesForSet
		.filter(b => advancesPieceCount && b.threshold > piecesAfterSwap && (b.addedPieceIds.length > 0 || b.belowNoise === true))
		.map(b => b.threshold)
		.sort((a, b) => a - b);
	return futureThresholds.map(t => {
		const bonus = bonusesForSet.find(b => b.threshold === t);
		return {
			threshold: t,
			piecesNeeded: t - piecesWornBefore,
			...(bonus?.sameGearDps !== undefined && bonus.sameGearSe !== undefined ? { sameGearDps: bonus.sameGearDps, sameGearSe: bonus.sameGearSe } : {}),
			...(bonus?.belowNoise ? { belowNoise: true as const } : {}),
		};
	});
}
