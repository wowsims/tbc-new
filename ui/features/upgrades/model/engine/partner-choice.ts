import { bonusKey, type BrokenSetBonus, type PlacedItem } from './set-value';

export const CLOSE_CALL_MARGIN_DPS = 31.866872635956497;

export type PartnerPiece = {
	itemId: number;
	slotIndex: number;
	ownDeltaDps: number;
};

export function partnerPool(args: { pieces: readonly PartnerPiece[]; wornSetSlots: ReadonlySet<number>; rowSlotIndex: number }): PartnerPiece[] {
	const bestPerSlot = new Map<number, PartnerPiece>();
	for (const piece of args.pieces) {
		if (piece.slotIndex === args.rowSlotIndex) continue;
		if (args.wornSetSlots.has(piece.slotIndex)) continue;
		const current = bestPerSlot.get(piece.slotIndex);
		if (!current || piece.ownDeltaDps > current.ownDeltaDps || (piece.ownDeltaDps === current.ownDeltaDps && piece.itemId < current.itemId)) {
			bestPerSlot.set(piece.slotIndex, piece);
		}
	}
	return [...bestPerSlot.values()].sort((a, b) => a.slotIndex - b.slotIndex);
}

export type PartnerQuery = {
	row: { itemId: number; slotIndex: number; ownDeltaDps: number };
	setId: number;
	threshold: number;
	needed: number;
	pool: readonly PartnerPiece[];
	brokenBy: (swaps: readonly PlacedItem[]) => readonly Pick<BrokenSetBonus, 'setId' | 'threshold'>[];
	breakDps: (setId: number, threshold: number) => number | undefined;
};

export function partnerCombinations(query: PartnerQuery): PartnerPiece[][] {
	const out: PartnerPiece[][] = [];
	const { pool, needed } = query;
	if (needed <= 0 || needed > pool.length) return out;
	const pick = (start: number, chosen: PartnerPiece[]): void => {
		if (chosen.length === needed) {
			out.push([...chosen]);
			return;
		}
		for (let i = start; i <= pool.length - (needed - chosen.length); i++) {
			chosen.push(pool[i]!);
			pick(i + 1, chosen);
			chosen.pop();
		}
	};
	pick(0, []);
	return out;
}

export function estimateCombinedDelta(query: Pick<PartnerQuery, 'row' | 'brokenBy' | 'breakDps'>, combination: readonly PartnerPiece[]): number | undefined {
	const rowSwap: PlacedItem = {
		itemId: query.row.itemId,
		slotIndex: query.row.slotIndex,
	};
	const swaps: PlacedItem[] = [rowSwap, ...combination.map(p => ({ itemId: p.itemId, slotIndex: p.slotIndex }))];
	const brokenAlone = new Map<string, number>();
	const keys = new Map<string, Pick<BrokenSetBonus, 'setId' | 'threshold'>>();
	for (const swap of swaps) {
		for (const b of query.brokenBy([swap])) {
			const key = bonusKey(b);
			keys.set(key, b);
			brokenAlone.set(key, (brokenAlone.get(key) ?? 0) + 1);
		}
	}
	const brokenTogether = new Set<string>();
	for (const b of query.brokenBy(swaps)) {
		const key = bonusKey(b);
		keys.set(key, b);
		brokenTogether.add(key);
	}
	let estimate = query.row.ownDeltaDps + combination.reduce((s, p) => s + p.ownDeltaDps, 0);
	for (const [key, b] of keys) {
		const brokenAloneCount = brokenAlone.get(key) ?? 0;
		const brokenTogetherCount = brokenTogether.has(key) ? 1 : 0;
		const coefficient = brokenAloneCount - brokenTogetherCount;
		if (coefficient === 0) continue;
		const bonusDps = query.breakDps(b.setId, b.threshold);
		if (bonusDps === undefined) return undefined;
		estimate += coefficient * bonusDps;
	}
	return estimate;
}

export type PartnerChoice =
	| {
			itemIds: number[];
			estimatedDeltaDps?: number;
			deltaDps?: number;
	  }
	| { unmeasured: 'break-unmeasured' };

const sortedIds = (pieces: readonly { itemId: number }[]): number[] => pieces.map(p => p.itemId).sort((a, b) => a - b);

function compareIds(a: readonly { itemId: number }[], b: readonly { itemId: number }[]): number {
	const x = sortedIds(a);
	const y = sortedIds(b);
	for (let i = 0; i < Math.min(x.length, y.length); i++) {
		if (x[i] !== y[i]) return x[i]! - y[i]!;
	}
	return x.length - y.length;
}

export type CloseCall = { combination: PartnerPiece[]; estimate: number };

const estimated = (call: CloseCall): PartnerChoice => ({
	itemIds: call.combination.map(p => p.itemId),
	estimatedDeltaDps: call.estimate,
});

export function closeCalls(query: PartnerQuery): { choice: PartnerChoice | undefined } | { close: CloseCall[] } {
	const combinations = partnerCombinations(query);
	if (combinations.length === 0) return { choice: undefined };

	const ranked: CloseCall[] = [];
	for (const combination of combinations) {
		const estimate = estimateCombinedDelta(query, combination);
		if (estimate === undefined) return { choice: { unmeasured: 'break-unmeasured' } };
		ranked.push({ combination, estimate });
	}
	ranked.sort((a, b) => b.estimate - a.estimate || compareIds(a.combination, b.combination));
	const top = ranked[0]!;

	const close = ranked.filter(c => c.estimate >= top.estimate - CLOSE_CALL_MARGIN_DPS);
	if (close.length === 1) return { choice: estimated(top) };
	return { close };
}

export function pickClosest(close: readonly CloseCall[], sims: readonly ({ deltaDps: number } | undefined)[]): PartnerChoice {
	let best: (CloseCall & { deltaDps: number }) | undefined;
	for (const [i, c] of close.entries()) {
		const sim = sims[i];
		if (!sim) continue;
		if (!best || sim.deltaDps > best.deltaDps) {
			best = { ...c, deltaDps: sim.deltaDps };
		}
	}
	if (!best) return estimated(close[0]!);
	return {
		itemIds: best.combination.map(p => p.itemId),
		estimatedDeltaDps: best.estimate,
		deltaDps: best.deltaDps,
	};
}
