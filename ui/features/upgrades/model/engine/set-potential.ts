import type { Cutoff } from './cutoff';
import { getItem } from './items';
import { simSlotsForPoolSlot } from './pool';
import type { RankedItem, Ranking, SetContext } from './rank-types';
import { clearsSameGearNoise } from './set-less-copies';
import { bonusKey, brokenSetBonuses, type SetThreshold } from './set-value';
import { SIM_ORDER } from './slots';
import type { SpecId } from './types';

type SetContextLike = Partial<Pick<SetContext, 'futureBonuses' | 'singleBreaks' | 'crossesThreshold' | 'setName' | 'singleDeltaDps'>>;

type FutureBonus = NonNullable<SetContext['futureBonuses']>[number];

export type SetPotentialTerm = {
	threshold: number;
	setName: string;
	pieces: Array<{ itemId: number; name: string }>;
	broken: Array<{
		setId: number;
		setName: string;
		threshold: number;
		dps?: number;
	}>;
	bonusGearDps: number;
	isCredited: boolean;
};

export function setCreditUnmeasured(ctx: SetContextLike | undefined): boolean {
	return (ctx?.futureBonuses ?? []).some(bonusGearUnmeasured);
}

export function bonusGearUnmeasured(
	f: Pick<NonNullable<SetContext['futureBonuses']>[number], 'belowNoise' | 'sameGearDps' | 'bonusGearDps' | 'partnerUnmeasured'>,
): boolean {
	if (f.belowNoise) return false;
	if (f.sameGearDps === undefined) return true;
	return f.bonusGearDps === undefined || f.partnerUnmeasured !== undefined;
}

export function setBonusSubLine(ctx: SetContextLike | undefined, withSetPotential: boolean): 'not_counted' | 'hover_hint' | null {
	if (!ctx) return null;
	const anyDisclosure = (ctx.singleBreaks ?? []).length > 0 || ctx.crossesThreshold === true || (ctx.futureBonuses ?? []).length > 0;
	if (!anyDisclosure) return null;
	return withSetPotential && setCreditUnmeasured(ctx) ? 'not_counted' : 'hover_hint';
}

export type SwapBreak = {
	setId: number;
	setName: string;
	threshold: SetThreshold;
	dps?: number;
};

const CLEARED_SLOT_ITEM_ID = 0;

export function ownSwapBreaks(
	row: Pick<RankedItem, 'itemId' | 'slot' | 'slotChoice' | 'removedItems' | 'owned' | 'simmed' | 'setContext'>,
	brokenSetValues: Ranking['brokenSetValues'],
	wornItemIds: readonly number[] | undefined,
	spec: SpecId,
): SwapBreak[] {
	if (row.setContext || row.owned || row.simmed === false || !brokenSetValues || wornItemIds?.length !== SIM_ORDER.length) {
		return [];
	}
	const valueOf = (setId: number, threshold: number) => brokenSetValues.find(v => v.setId === setId && v.threshold === threshold);
	const slotName = row.slotChoice ?? simSlotsForPoolSlot(row.slot, spec, row.itemId)[0];
	if (slotName === undefined) return [];
	const pieces = [
		{ itemId: row.itemId, slotIndex: SIM_ORDER.indexOf(slotName) },
		...(row.removedItems ?? []).map(r => ({
			itemId: CLEARED_SLOT_ITEM_ID,
			slotIndex: SIM_ORDER.indexOf(r.slot),
		})),
	];
	return brokenSetBonuses(
		wornItemIds.map(id => ({ id, gems: [] })),
		pieces,
		getItem(row.itemId)?.setId ?? -1,
		(setId, t) => valueOf(setId, t) !== undefined,
	).map(({ setId, setName, threshold }) => {
		const dps = valueOf(setId, threshold)?.dps;
		return dps === undefined ? { setId, setName, threshold } : { setId, setName, threshold, dps };
	});
}

type CreditBreakdown = {
	credit: number;
	creditedThreshold: number;
	terms: SetPotentialTerm[];
};

export function canBeCredited(future: Pick<FutureBonus, 'belowNoise' | 'sameGearDps' | 'sameGearSe'>, cutoff: Cutoff): boolean {
	if (future.belowNoise || future.sameGearDps === undefined) return false;
	return clearsSameGearNoise(future.sameGearDps, future.sameGearSe ?? 0, cutoff);
}

export function setPotentialBreakdown(ctx: SetContextLike | undefined, cutoff: Cutoff): CreditBreakdown {
	const ownDeltaDps = ctx?.singleDeltaDps;
	const eligible = [...(ctx?.futureBonuses ?? [])]
		.filter(f => f.bonusGearDps !== undefined && canBeCredited(f, cutoff))
		.sort((a, b) => a.threshold - b.threshold);
	if (ownDeltaDps === undefined || eligible.length === 0) {
		return { credit: 0, creditedThreshold: 0, terms: [] };
	}
	let best = { credit: 0, creditedThreshold: 0 };
	for (const f of eligible) {
		const c = f.bonusGearDps! - ownDeltaDps;
		if (c > best.credit) {
			best = { credit: c, creditedThreshold: f.threshold };
		}
	}
	const terms: SetPotentialTerm[] = eligible.map(f => ({
		threshold: f.threshold,
		setName: ctx?.setName ?? '',
		pieces: (f.pieces ?? []).map(p => ({ itemId: p.itemId, name: p.name })),
		broken: (f.breaks ?? []).map(b => ({
			setId: b.setId,
			setName: b.setName,
			threshold: b.threshold,
			...(b.dps !== undefined ? { dps: b.dps } : {}),
		})),
		bonusGearDps: f.bonusGearDps!,
		isCredited: f.threshold === best.creditedThreshold,
	}));
	return { ...best, terms };
}

export function crossingLabelCount(ctx: Pick<SetContext, 'piecesAfterSwap' | 'crossesThreshold'> | undefined): number | null {
	return ctx?.crossesThreshold ? ctx.piecesAfterSwap : null;
}

export type SetPotentialIncrement = {
	threshold: number;
	setName: string;
	pieces: Array<{ itemId: number; name: string }>;
	broken: Array<{
		setId: number;
		setName: string;
		threshold: number;
		dps?: number;
	}>;
	dps: number;
	isCredited: boolean;
	breaksLineDps?: number;
	piecesLineDps?: number;
};

export function setPotentialIncrements(ctx: SetContextLike | undefined, cutoff: Cutoff): SetPotentialIncrement[] | null {
	if (ctx?.singleDeltaDps === undefined) return null;
	const terms = setPotentialBreakdown(ctx, cutoff).terms;
	const last = terms.findIndex(t => t.isCredited);
	if (last < 0) return null;
	let prevIds = new Set<number>();
	let prevBroken = new Set((ctx.singleBreaks ?? []).map(bonusKey));
	let prevBonusGearDps = ctx.singleDeltaDps;
	const increments: SetPotentialIncrement[] = [];
	for (const term of terms.slice(0, last + 1)) {
		const ids = new Set(term.pieces.map(p => p.itemId));
		if ([...prevIds].some(id => !ids.has(id))) return null;
		const broken = term.broken.filter(b => !prevBroken.has(bonusKey(b)));
		const bonus = (ctx.futureBonuses ?? []).find(f => f.threshold === term.threshold);
		const offKeys = new Set((bonus?.bonusOff ?? []).map(bonusKey));
		const offDps = bonus?.bonusOffDps;
		const split = broken.length > 0 && offDps !== undefined && offKeys.size === broken.length && broken.every(b => offKeys.has(bonusKey(b)));
		increments.push({
			threshold: term.threshold,
			setName: term.setName,
			pieces: term.pieces.filter(p => !prevIds.has(p.itemId)),
			broken,
			dps: term.bonusGearDps - prevBonusGearDps,
			isCredited: term.isCredited,
			...(split
				? {
						breaksLineDps: offDps - prevBonusGearDps,
						piecesLineDps: term.bonusGearDps - offDps,
					}
				: {}),
		});
		prevIds = ids;
		prevBroken = new Set([...prevBroken, ...term.broken.map(bonusKey)]);
		prevBonusGearDps = term.bonusGearDps;
	}
	return increments;
}

export function setPotentialCredit(ctx: SetContextLike | undefined, cutoff: Cutoff): number {
	return setPotentialBreakdown(ctx, cutoff).credit;
}

export function rankableSetPotential(item: Pick<RankedItem, 'setContext'>, cutoff: Cutoff): number {
	if ((item.setContext?.futureBonuses ?? []).length === 0) return 0;
	if (setCreditUnmeasured(item.setContext)) return 0;
	return setPotentialCredit(item.setContext, cutoff);
}
