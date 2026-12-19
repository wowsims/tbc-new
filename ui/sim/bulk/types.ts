import { DistributionMetrics } from '@generated/proto/api';
import type { APLRotation } from '@generated/proto/apl';
import type { Encounter, UnitStats } from '@generated/proto/common';
import type { SavedSettings } from '@generated/proto/ui';

import type { EquippedItem } from '../proto/equipped_item';
import { Gear } from '../proto/gear';

export const WEB_ITERATIONS_LIMIT = 1_000_000;
export const NATIVE_ITERATIONS_LIMIT = 10_000_000;

export const WEB_COMBINATIONS_LIMIT = 5_000;
export const NATIVE_COMBINATIONS_LIMIT = 100_000;

/** The narrow step while candidates outside the shown rows run, then the sort step. */
export type BulkRankingStepName = 'narrow' | 'sort';

export interface TopGearResult {
	gear: Gear;
	dpsMetrics: DistributionMetrics;
	pairedErrorToBaseline?: number;
	tieGroup?: number;
}

export interface BulkBuildOverride {
	talentsString: string;
	rotation: APLRotation;
	bonusStats: UnitStats;
}

export interface BulkSimOverrides {
	encounter?: Encounter;
	/** The Settings tab's saved settings the request runs under. It is absent for the current settings. */
	settings?: SavedSettings;
	build?: BulkBuildOverride;
	/** The gear the request sims as its baseline in place of the live gear. It is absent in Gear mode and on a Builds batch's reference request. */
	baselineGear?: Gear;
	/**
	 * How many results the sim ranks and returns. It is 5 when absent, and 0 ranks every candidate.
	 * A cap that covers every candidate skips culling.
	 */
	topResults?: number;
}

export interface BulkPickerEntry {
	/** Index into the batch's item array, or -1/-2 for the two equipped slots this group covers. */
	index: number;
	item: EquippedItem;
}

export interface BulkResults {
	chains: TopGearResult[][];
	originalGearResults: TopGearResult;
	/** Frozen at run end, the count the ranking's last step ran to: the tie brackets fall back to it for a row without its own count. */
	iterations: number;
	/** Gear sets dropped for failing a stat constraint, out of the `checkedByConstraints` the check examined. */
	skippedByConstraints: number;
	checkedByConstraints: number;
}
