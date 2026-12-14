import { HandType } from '@generated/proto/common';

import { fillEmptyCandidateGems, type FillEmptyOpts, type GemContext } from './candidate-gems';
import { gearHitRating } from './caps';
import { enchantAppliesToItem } from './enchants';
import { findMetaGemId, getGem } from './gems';
import { getItem } from './items';
import { type GemRecolor, MetaRepairError, repairMetaGems, type SocketedItem } from './meta-repair';
import { migrateGemsToItem } from './migrate-gems';
import { emptySlot, SIM_ORDER, type SimItemSpec } from './slots';
import type { DetectedSpecId } from './types';

export function candidateSwapPreRepair(
	equipment: readonly SimItemSpec[],
	slotIndex: number,
	itemId: number,
	gems: GemContext,
	randomSuffix?: number,
): {
	swapped: SimItemSpec[];
	socketed: SocketedItem[];
	removed: readonly { slotIndex: number; itemId: number }[];
} {
	const { equipment: cleared, removed } = clearOffHandForTwoHander(equipment, slotIndex, itemId);
	const swapped = swapItemAt(cleared, slotIndex, itemId, gems, randomSuffix);
	const socketed: SocketedItem[] = swapped.map(spec => ({
		itemId: spec.id ?? 0,
		gems: [...spec.gems],
	}));
	return { swapped, socketed, removed };
}

export function candidateSwapWithRepairs(
	equipment: readonly SimItemSpec[],
	slotIndex: number,
	itemId: number,
	gems: GemContext,
	randomSuffix?: number,
): {
	equipment: SimItemSpec[];
	recolors: readonly GemRecolor[];
	repaired: boolean;
	removed: readonly { slotIndex: number; itemId: number }[];
} {
	const { swapped, socketed, removed } = candidateSwapPreRepair(equipment, slotIndex, itemId, gems, randomSuffix);
	const hitBudget = gems.repairHitBudget;
	const minimized = repairMetaGems({
		items: socketed,
		epWeights: gems.weights,
		allowedGems: gems.fillGems,
		...(hitBudget
			? {
					hitBudget: {
						stat: hitBudget.stat,
						remaining: hitBudget.baselineRemaining - (gearHitRating(swapped, hitBudget.stat) - hitBudget.baselineGearHit),
						...(hitBudget.groups ? { groups: hitBudget.groups } : {}),
					},
				}
			: {}),
	});
	const recolorsOnOtherSlots = minimized.recolors.filter(s => s.itemIndex !== slotIndex);
	return {
		equipment: applyRepairedGems(swapped, minimized.items),
		recolors: recolorsOnOtherSlots,
		repaired: minimized.recolors.length > 0,
		removed,
	};
}

export type ChainBuild = {
	equipment: SimItemSpec[];
	repaired: boolean;
	recolors: GemRecolor[];
};

export function chainSwapsWithRepairs(
	equipment: readonly SimItemSpec[],
	pieces: readonly { slotIndex: number; itemId: number }[],
	gems: GemContext,
): ChainBuild {
	let gear: SimItemSpec[] = [...equipment];
	let repaired = false;
	const recolors: GemRecolor[] = [];
	for (const piece of pieces) {
		const outcome = candidateSwapWithRepairs(gear, piece.slotIndex, piece.itemId, gems);
		gear = outcome.equipment;
		repaired ||= outcome.repaired;
		recolors.push(...outcome.recolors);
	}
	return { equipment: gear, repaired, recolors };
}

export function chainOrRepairError(
	equipment: readonly SimItemSpec[],
	pieces: readonly { slotIndex: number; itemId: number }[],
	gems: GemContext,
): ChainBuild | MetaRepairError {
	try {
		return chainSwapsWithRepairs(equipment, pieces, gems);
	} catch (err) {
		if (!(err instanceof MetaRepairError)) throw err;
		return err;
	}
}

function clearOffHandForTwoHander(
	equipment: readonly SimItemSpec[],
	slotIndex: number,
	itemId: number,
): {
	equipment: readonly SimItemSpec[];
	removed: readonly { slotIndex: number; itemId: number }[];
} {
	if (slotIndex !== SIM_ORDER.indexOf('mainhand')) {
		return { equipment, removed: [] };
	}
	if (getItem(itemId)?.handType !== HandType.HandTypeTwoHand) {
		return { equipment, removed: [] };
	}
	const offHandIndex = SIM_ORDER.indexOf('offhand');
	const wornOffHandId = equipment[offHandIndex]?.id;
	if (!wornOffHandId) return { equipment, removed: [] };

	const cleared = equipment.map((spec, i) => (i === offHandIndex ? emptySlot() : spec));
	return {
		equipment: cleared,
		removed: [{ slotIndex: offHandIndex, itemId: wornOffHandId }],
	};
}

function swapItemAt(equipment: readonly SimItemSpec[], slotIndex: number, itemId: number, gemCtx: GemContext, candidateRandomSuffix?: number): SimItemSpec[] {
	return equipment.map((spec, i) => {
		if (i !== slotIndex) return spec;
		const sameItem = spec.id === itemId;
		const gems = sameItem
			? [...(spec.gems ?? [])]
			: fillEmptyCandidateGems(
					itemId,
					migrateGemsToItem(spec.gems ?? [], spec.id ?? 0, itemId),
					gemCtx.fillGems,
					gemCtx.weightRecord,
					fillOptsForSwap(equipment, slotIndex, gemCtx.spec),
				);
		const out: SimItemSpec = { id: itemId, gems };
		const suffix = sameItem ? spec.randomSuffix : candidateRandomSuffix;
		if (suffix) out.randomSuffix = suffix;
		if (spec.enchant && enchantAppliesToItem(spec.enchant, itemId)) {
			out.enchant = spec.enchant;
		}
		return out;
	});
}

function fillOptsForSwap(equipment: readonly SimItemSpec[], slotIndex: number, spec: DetectedSpecId | undefined): FillEmptyOpts {
	const usedUnique = new Set<number>();
	const otherGemIds: number[] = [];
	for (let i = 0; i < equipment.length; i++) {
		if (i === slotIndex) continue;
		for (const id of equipment[i]?.gems ?? []) {
			if (!(id > 0)) continue;
			otherGemIds.push(id);
			if (getGem(id)?.unique) usedUnique.add(id);
		}
	}
	const wornGems = (equipment[slotIndex]?.gems ?? []).filter(id => id > 0);
	const metaId = findMetaGemId([...otherGemIds, ...wornGems]);
	return {
		usedUnique,
		...(metaId !== undefined ? { meta: { metaId, otherGemIds } } : {}),
		...(spec !== undefined ? { spec } : {}),
	};
}

export function applyRepairedGems(equipment: readonly SimItemSpec[], socketed: SocketedItem[]): SimItemSpec[] {
	return equipment.map((spec, i) => {
		const repaired = socketed[i];
		if (!repaired || !spec.id) return spec;
		return { ...spec, gems: [...repaired.gems] };
	});
}
