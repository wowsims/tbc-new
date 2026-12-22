import { DistributionMetrics } from '@generated/proto/api';
import type { APLRotation } from '@generated/proto/apl';
import type { Encounter, UnitStats } from '@generated/proto/common';
import type { SavedSettings } from '@generated/proto/ui';

import type { EquippedItem } from '../proto/equipped_item';
import { Gear } from '../proto/gear';
import type { Stats } from '../proto/stats';

export const WEB_ITERATIONS_LIMIT = 1_000_000;
export const NATIVE_ITERATIONS_LIMIT = 10_000_000;

export const WEB_COMBINATIONS_LIMIT = 5_000;
export const NATIVE_COMBINATIONS_LIMIT = 100_000;

/** The narrow step while candidates outside the shown rows run, then the sort step. */
export type BulkRankingStepName = 'narrow' | 'sort';

export interface TopGearResult {
	/** The request's index of the candidate the row ranks. */
	candidateIndex?: number;
	gear: Gear;
	dpsMetrics: DistributionMetrics;
	pairedErrorToBaseline?: number;
	tieGroup?: number;
}

export interface BulkTalentSetup {
	/** Empty for the current talents, which the views label themselves. */
	name: string;
	talentsString: string;
	isCurrent: boolean;
}

export interface BulkGearSetup {
	/** Empty for the current gear, which the views label themselves. */
	gearSet: string;
	gear: Gear;
	/** Set on a setup a request sends without its ring enchants: the gear it holds, which its result rows carry. */
	ownGear?: Gear;
	bonusStats: Stats;
	/** The name the user gave the Builds bundle that sends it. It is absent when that bundle has none. */
	bundle?: string;
}

export interface BulkRotationSetup {
	/** Empty for the current rotation, which the views label themselves. */
	name: string;
	isCurrent: boolean;
	/** As picked, before a Simple or Auto rotation is resolved for a gear set and talents. */
	rotation: APLRotation;
}

export interface BulkEncounterSetup {
	/** Empty for the current encounter, which the views label themselves. */
	name: string;
	isCurrent: boolean;
	encounter: Encounter;
}

export interface BulkPlayerSettingsSetup {
	/** Empty for the current settings, which the views label themselves. */
	name: string;
	isCurrent: boolean;
	/** Null for the current settings, which send none. */
	settings: SavedSettings | null;
}

export interface BulkBuildOverride {
	talentsString: string;
	/** Resolved for the build's talents and gear. */
	rotation: APLRotation;
	bonusStats: UnitStats;
	/** The picked rotation's Simple defensive cooldown, which the live player sends whatever its rotation's type. */
	hpPercentForDefensives: number;
}

export interface BulkSimOverrides {
	encounter?: Encounter;
	/** The Settings tab's saved settings the request runs under. It is absent for the current settings. */
	settings?: SavedSettings;
	build?: BulkBuildOverride;
	/** The gear the request sims as its baseline in place of the live gear. It is absent in Gear mode and on a Builds batch's reference request. */
	baselineGear?: Gear;
	/**
	 * A Builds request that sends `baselineGear` among its candidates: the lowest-index one the gem pre-pass and the stat
	 * constraints keep is the baseline (BulkSimRequest.baseline_from_candidates). It is absent on the reference request.
	 */
	baselineFromCandidates?: boolean;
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

/** A gear set and the talents, rotation and settings it ran with. Only rows from the reference request carry the paired error and tie group. */
export interface BulkRankedResult extends TopGearResult {
	talents: BulkTalentSetup;
	rotation: BulkRotationSetup;
	/** Null on Gear-mode rows, on the current gear's reference row and on the live gear the reference request regemmed. */
	gearSetup: BulkGearSetup | null;
	/** Null on Gear-mode rows. */
	settings: BulkPlayerSettingsSetup | null;
}

export interface BulkResults {
	chains: BulkRankedResult[][];
	/** The row every gain is measured against: the current gear's, or the best row when the batch did not sim the current setup. */
	originalGearResults: BulkRankedResult;
	/** False when the reference is the best row. */
	referenceIsCurrent: boolean;
	/** The gear worn when the batch ran, which the rows list their item changes against. */
	currentGear: Gear;
	/** Frozen at run end, the count the ranking's last step ran to: the tie brackets fall back to it for a row without its own count. */
	iterations: number;
	/** Gear sets dropped for failing a stat constraint, out of the `checkedByConstraints` the check examined. */
	skippedByConstraints: number;
	checkedByConstraints: number;
}

export interface BulkEncounterResults {
	/** Empty for the current encounter, which the views label themselves. */
	name: string;
	isCurrent: boolean;
	/** Seconds. */
	duration: number;
	durationVariation: number;
	results: BulkResults;
}
