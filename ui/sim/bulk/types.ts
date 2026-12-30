import type { BulkMetricResult, DistributionMetrics, PrecisionMetric } from '@generated/proto/api';
import type { APLRotation } from '@generated/proto/apl';
import type { Encounter, HealingModel, UnitStats } from '@generated/proto/common';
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
	/** The mean paired difference to the baseline in the ranked metric over the iterations `pairedErrorToBaseline` pairs. */
	pairedDiffToBaseline?: number;
	tieGroup?: number;
	/** Every metric but the ranked one, at the ± the row's iterations give it. */
	otherMetrics?: BulkMetricResult[];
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
	/** The gear set's own gear, before the enchant presets' enchants. */
	gearSetGear?: Gear;
	bonusStats: Stats;
	/** Set on the one setup that stands for a gear set too large to run: how many more a request would send. */
	unbuilt?: number;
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
	/** The healing model a tank's preset or saved encounter holds. It is absent on the current encounter and for a spec that is not a tank. */
	healingModel?: HealingModel;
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
	/** The healing model the player sims with, over the one of the settings the request runs under. It is absent to keep that one. */
	healingModel?: HealingModel;
	/** The settings the request runs under: the live ones with the bundle's picked groups laid over them. It is absent for the current settings. */
	settings?: SavedSettings;
	build?: BulkBuildOverride;
	/** The gear the request sims as its baseline in place of the live gear. It is absent in Gear mode and on a Builds batch's reference request. */
	baselineGear?: Gear;
	/**
	 * Sent in place of the generated ones, their ring enchants stripped without Enchanting. An empty list sends no candidate
	 * and generates none. A candidate that repeats the baseline is dropped.
	 */
	candidates?: readonly Gear[];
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
	/** Ranks every candidate against the baseline alone and returns every one, each at its own count. `topResults` goes unread. */
	rankToBaseline?: boolean;
	/** The Target ± in percent the request runs to, whatever Simulate's precision mode and target. */
	targetErrorPct?: number;
	/** The metric the candidates rank on. It is DPS when absent. */
	rankingMetric?: PrecisionMetric;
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

/**
 * The gems of the gear a Drops run measures every item against:
 * - `regemmed`: the worn gear after the gem optimizer, within the stat constraints.
 * - `regemmed_unconstrained`: the same without the stat constraints, which no gems could meet.
 * - `failed`: the worn gear as it is, since the gem optimizer found no result.
 * - `worn`: the worn gear as it is, with no gem optimizer to run.
 */
export type BulkBaselineGems = 'regemmed' | 'regemmed_unconstrained' | 'failed' | 'worn';

export interface BulkResults {
	/** The metric the requests ranked on (`BulkSimOverrides.rankingMetric`), which every row's `dpsMetrics` measure. */
	metric: PrecisionMetric;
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
	/** Set on a Drops run, whose baseline `originalGearResults` holds in the gear it was simmed in. */
	baselineGems?: BulkBaselineGems;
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

/** One Drops source card's upgrades simmed together as one gear set, in a request of its own. */
export interface BulkDropsCombined {
	/** The items the set wears, best gain first. */
	itemIds: readonly number[];
	/** The card's upgrades a slot or Unique-Equipped conflict kept out of the set. */
	leftOutIds: readonly number[];
	/** The set's paired difference in the ranked metric to that request's own baseline. */
	gain: number;
	/** The gain's 95% confidence margin from its paired error, or 0 on a row the sim could not pair. */
	margin: number;
	/** That baseline's average of the ranked metric. */
	baselineAvg: number;
	/** The set met no stat constraint once regemmed, so it has no result: `gain`, `margin` and `baselineAvg` are 0, and the card shows no figure. */
	failsConstraints?: boolean;
}
