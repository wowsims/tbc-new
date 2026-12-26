import { BulkRankingStep, BulkSimResult, DistributionMetrics } from '@generated/proto/api';
import { ItemSlot, Spec, WeaponType } from '@generated/proto/common';
import type { UIItem } from '@generated/proto/ui';

import { getClassWeaponTypes, isSpecDualWieldCapable } from '../player/classes/capabilities';
import type { Player } from '../player/player';
import { Gear } from '../proto/gear';
import { getEligibleItemSlots, getGearIdentityKey, getGearKeyWithGems } from '../proto/items';
import {
	BULK_SIM_ITEM_SLOT_TO_ITEM_SLOT_PAIRS,
	BULK_SIM_ITEM_SLOT_TO_SINGLE_ITEM_SLOT,
	BulkSimItemSlot,
	ITEM_SLOT_TO_BULK_SIM_ITEM_SLOT,
} from './constants_auto_gen';
import type { BulkRankingStepName } from './types';

export { BulkSimItemSlot, ITEM_SLOT_TO_BULK_SIM_ITEM_SLOT, BULK_SIM_ITEM_SLOT_TO_SINGLE_ITEM_SLOT, BULK_SIM_ITEM_SLOT_TO_ITEM_SLOT_PAIRS };

export const getBulkItemSlotFromSlot = (slot: ItemSlot, canDualWield: boolean): BulkSimItemSlot => {
	if (canDualWield && [ItemSlot.ItemSlotMainHand, ItemSlot.ItemSlotOffHand].includes(slot)) {
		return BulkSimItemSlot.ItemSlotHandWeapon;
	}
	return ITEM_SLOT_TO_BULK_SIM_ITEM_SLOT.get(slot)!;
};

export const getBulkPlayerCanDualWield = (player: Player<any>): boolean => {
	// A class with no melee weapon capabilities (hunters) gets no dual-wield grouping either -
	// the backend rejects its melee candidates through the same weapon table.
	return isSpecDualWieldCapable(player.getSpec()) && getClassWeaponTypes(player.getClass()).length > 0;
};

export interface BulkHands {
	canDualWield: boolean;
	splitsOffHand: boolean;
}

export const getBulkPlayerHands = (player: Player<any>): BulkHands => ({
	canDualWield: getBulkPlayerCanDualWield(player),
	// Protection Warrior alone lists the items only its off hand holds, shields above all, apart from its weapons.
	splitsOffHand: player.getSpec() === Spec.SpecProtectionWarrior,
});

export const getBulkItemSlot = (item: UIItem, slot: ItemSlot, hands: BulkHands): BulkSimItemSlot =>
	hands.splitsOffHand && slot === ItemSlot.ItemSlotOffHand && !getEligibleItemSlots(item).includes(ItemSlot.ItemSlotMainHand)
		? BulkSimItemSlot.ItemSlotOffHand
		: getBulkItemSlotFromSlot(slot, hands.canDualWield);

// Groups go in enum order. Where the off hand splits, Weapons take the main hand's place, before Off Hand and Ranged.
const bulkSlotRank = (bulkSlot: BulkSimItemSlot, hands: BulkHands): number =>
	hands.splitsOffHand && bulkSlot === BulkSimItemSlot.ItemSlotHandWeapon ? BulkSimItemSlot.ItemSlotMainHand : bulkSlot;

export const compareBulkSlots =
	(hands: BulkHands) =>
	(a: BulkSimItemSlot, b: BulkSimItemSlot): number =>
		bulkSlotRank(a, hands) - bulkSlotRank(b, hands);

const TWO_HAND_ONLY_WEAPON_TYPES: WeaponType[] = [WeaponType.WeaponTypePolearm, WeaponType.WeaponTypeStaff];

export const getBulkFreezeWeaponTypes = (player: Player<any>, slot: ItemSlot.ItemSlotMainHand | ItemSlot.ItemSlotOffHand): WeaponType[] => {
	const playerCanDualWield = getBulkPlayerCanDualWield(player);

	return Array.from(
		new Set(
			player
				.getPlayerClass()
				.weaponTypes.filter(
					eligibleWeaponType =>
						slot === ItemSlot.ItemSlotMainHand || (playerCanDualWield && !TWO_HAND_ONLY_WEAPON_TYPES.includes(eligibleWeaponType.weaponType)),
				)
				.map(eligibleWeaponType => eligibleWeaponType.weaponType),
		),
	);
};

export const cleanBulkDpsMetrics = (dpsMetrics: DistributionMetrics): DistributionMetrics => {
	dpsMetrics.hist = [];
	dpsMetrics.allValues = [];
	return dpsMetrics;
};

export const dedupeGearSets = (gearSets: Gear[], existingGearSets: Gear[] = []): Gear[] => {
	const seenGearKeys = new Set<string>();
	for (let i = 0; i < existingGearSets.length; i++) {
		seenGearKeys.add(getGearIdentityKey(existingGearSets[i].asSpec()));
	}

	const deduped: Gear[] = [];
	for (let i = 0; i < gearSets.length; i++) {
		const gear = gearSets[i];
		const gearKey = getGearIdentityKey(gear.asSpec());
		if (seenGearKeys.has(gearKey)) {
			continue;
		}
		seenGearKeys.add(gearKey);
		deduped.push(gear);
	}

	return deduped;
};

/**
 * The ranked rows but those in the baseline's gear, which the baseline row shows. Without the gem optimizer a row in the
 * equipped items is the baseline whatever its gems; with it, the equipped items with other gems are a gear set of their own.
 */
export const rowsBesideBaseline = <T extends { gear: Gear }>(rows: T[], baseGear: Gear, withGems: boolean): T[] => {
	const gearKey = withGems ? getGearKeyWithGems : getGearIdentityKey;
	const baseKey = gearKey(baseGear.asSpec());
	return rows.filter(row => gearKey(row.gear.asSpec()) !== baseKey);
};

export const bulkRankingStepName = (step: BulkRankingStep): BulkRankingStepName | null => {
	switch (step) {
		case BulkRankingStep.BulkRankingStepNarrow:
			return 'narrow';
		case BulkRankingStep.BulkRankingStepSort:
			return 'sort';
		default:
			return null;
	}
};

export const getCoreBulkSimTrackingMetrics = (result: BulkSimResult): Record<string, string | number> => {
	const metrics: Record<string, string | number> = {
		total_sim_rounds: result.stepMetrics.reduce((total, step) => total + step.inputGearSets + 1, 0),
	};

	for (const step of result.stepMetrics) {
		const stepName = bulkRankingStepName(step.step);
		if (!stepName) continue;
		metrics[`${stepName}_input_gear_sets`] = step.inputGearSets;
		metrics[`${stepName}_survivors`] = step.survivors;
		metrics[`${stepName}_iterations`] = step.iterations;
		if (step.targetErrorPct > 0) metrics[`${stepName}_target_error_pct`] = step.targetErrorPct;
		metrics[`${stepName}_concurrency`] = step.concurrency;
		metrics[`${stepName}_duration_seconds`] = Math.round(step.durationSeconds);
	}

	if (result.timings) {
		metrics.core_simming_duration_seconds = Math.round(result.timings.simmingSeconds);
		metrics.core_total_duration_seconds = Math.round(result.timings.totalSeconds);
	}

	return metrics;
};

export const throwIfAborted = (signal?: AbortSignal, errorMessage = 'Bulk Sim Aborted'): void => {
	if (signal?.aborted) {
		throw new Error(errorMessage);
	}
};
