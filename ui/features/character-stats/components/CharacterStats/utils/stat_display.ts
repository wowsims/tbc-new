import { ItemSlot, PseudoStat, Race, Stat, WeaponType } from '@generated/proto/common';
import i18n from '@i18n/config';
import * as Mechanics from '@sim/constants/mechanics';
import type { Player } from '@sim/player/player';
import type { Stats, UnitStat } from '@sim/proto/stats';
import { TONE_TEXT } from '@ui-kit/utils/colors';

/** Enchant that grants +30 ranged hit rating; the server folds it into the pseudo stat but not the rating. */
const SCOPE_HIT_ENCHANT_EFFECT_ID = 2523;
/** Enchant that grants +28 ranged crit rating, same story. */
const SCOPE_CRIT_ENCHANT_EFFECT_ID = 2724;
/** Human/Orc weapon expertise is 5 expertise rating, which reads as 1.25%. */
const RACIAL_EXPERTISE_RATING = Mechanics.EXPERTISE_PER_QUARTER_PERCENT_REDUCTION * 5;
const RACIAL_EXPERTISE_PERCENT = 5 * 0.25;

const SCHOOL_DAMAGE_STATS = [
	Stat.StatArcaneDamage,
	Stat.StatFireDamage,
	Stat.StatFrostDamage,
	Stat.StatHolyDamage,
	Stat.StatNatureDamage,
	Stat.StatShadowDamage,
];

export const SPEED_MULTIPLIERS = [PseudoStat.PseudoStatMeleeSpeedMultiplier, PseudoStat.PseudoStatRangedSpeedMultiplier];

/**
 * The per-player values the display maths needs that are not in the delta `Stats` themselves.
 * Read once per snapshot so a row never re-derives them.
 */
export interface RacialBonuses {
	/** Draenei: the racial hit is baked into the rating, and is subtracted before it is shown. */
	hasRacialHitBonus: boolean;
	/** Human/Orc weapon expertise, main hand then off hand. */
	activeRacialExpertiseBonuses: boolean[];
	/** Sharpening stones credit melee crit rating that the ranged rows have to offset back out. */
	rangedImbueStatOffsets: Stats;
}

export const readRacialBonuses = (player: Player<any>): RacialBonuses => ({
	hasRacialHitBonus: player.getRace() === Race.RaceDraenei,
	activeRacialExpertiseBonuses: player.getActiveRacialExpertiseBonuses(),
	rangedImbueStatOffsets: player.getRangedImbueStatOffsets(),
});

/**
 * TBC's five-parameter form. `includeBase`/`includeGear`/`includeConsumes` say which stage the
 * delta being rendered covers, because several stats are only correct once the stage that hides
 * them is known: the base defense skill, the Draenei hit rating, the racial expertise rating, the
 * scope enchants, and the sharpening-stone crit offset.
 */
export const statDisplayString = (
	player: Player<any>,
	racial: RacialBonuses,
	deltaStats: Stats,
	unitStat: UnitStat,
	includeBase?: boolean,
	includeGear?: boolean,
	includeConsumes?: boolean,
): string => {
	const rootStat = unitStat.hasRootStat() ? unitStat.getRootStat() : null;
	let rootRatingValue = rootStat !== null ? deltaStats.getStat(rootStat) : null;
	let percentDecimals = 2;
	let derivedPercentOrPointsValue = unitStat.convertDefaultUnitsToPercent(deltaStats.getUnitStat(unitStat));
	let displayPrefix = '';
	let displaySuffix = i18n.t('sidebar.character_stats.percent_suffix');

	if (unitStat.equalsStat(Stat.StatDefenseRating)) {
		// Defense is a skill level, not a percentage: no suffix, no decimals, and the rating is
		// always shown even at zero.
		displaySuffix = '';
		percentDecimals = 0;
		if (includeBase) {
			derivedPercentOrPointsValue! += player.getBaseDefense();
		}
	} else if (rootStat === Stat.StatMeleeHitRating && includeBase && racial.hasRacialHitBonus) {
		// Remove the rating display and only show %
		if (rootRatingValue !== null && rootRatingValue > 0) {
			rootRatingValue -= Mechanics.PHYSICAL_HIT_RATING_PER_HIT_PERCENT;
		}
	} else if (unitStat.equalsStat(Stat.StatExpertiseRating) && includeBase) {
		const [mhWeaponExpertiseActive, ohWeaponExpertiseActive] = racial.activeRacialExpertiseBonuses;

		// Remove the rating display and only show %
		if (rootRatingValue !== null && rootRatingValue > 0 && mhWeaponExpertiseActive) {
			rootRatingValue -= RACIAL_EXPERTISE_RATING;
		}

		const matchesBothHands = mhWeaponExpertiseActive && ohWeaponExpertiseActive;
		const offHand = player.getEquippedItem(ItemSlot.ItemSlotOffHand);
		if (
			!matchesBothHands &&
			(mhWeaponExpertiseActive || ohWeaponExpertiseActive) &&
			offHand !== null &&
			offHand.item.weaponType !== WeaponType.WeaponTypeShield &&
			offHand.item.weaponType !== WeaponType.WeaponTypeOffHand
		) {
			// The two hands disagree, so the row shows both.
			const hideRootRating = rootRatingValue === null || (rootRatingValue === 0 && derivedPercentOrPointsValue !== null);
			const rootRatingString = hideRootRating ? '' : String(Math.round(rootRatingValue!));
			const mhPercentString = `${derivedPercentOrPointsValue!.toFixed(percentDecimals)}` + displaySuffix;
			const ohPercentValue = derivedPercentOrPointsValue! + (ohWeaponExpertiseActive ? RACIAL_EXPERTISE_PERCENT : -RACIAL_EXPERTISE_PERCENT);
			const ohPercentString = `${ohPercentValue.toFixed(percentDecimals)}` + displaySuffix;
			const wrappedPercentString = hideRootRating ? `${mhPercentString} / ${ohPercentString}` : ` (${mhPercentString} / ${ohPercentString})`;
			return rootRatingString + wrappedPercentString;
		}
	} else if (includeGear && rootRatingValue !== null && unitStat.equalsPseudoStat(PseudoStat.PseudoStatRangedHitPercent)) {
		if (player.getEquippedItem(ItemSlot.ItemSlotRanged)?.enchant?.effectId === SCOPE_HIT_ENCHANT_EFFECT_ID) {
			rootRatingValue += 30;
		}
	} else if (rootRatingValue !== null && unitStat.equalsPseudoStat(PseudoStat.PseudoStatRangedCritPercent)) {
		if (includeGear && player.getEquippedItem(ItemSlot.ItemSlotRanged)?.enchant?.effectId === SCOPE_CRIT_ENCHANT_EFFECT_ID) {
			rootRatingValue += 28;
		}

		// Remove the sharpening stone rating display and only show %
		if (includeConsumes && rootStat !== null) {
			rootRatingValue += racial.rangedImbueStatOffsets.getStat(rootStat);
		}
	} else if (rootStat == Stat.StatBlockValue) {
		if (rootRatingValue !== null && rootRatingValue > 0) {
			rootRatingValue *= deltaStats.getPseudoStat(PseudoStat.PseudoStatBlockValueMultiplier) || 1;
		}
	} else if (rootStat && SCHOOL_DAMAGE_STATS.includes(rootStat)) {
		// School damage reads as "total (+school)": the rating column carries the school's own
		// value plus generic spell damage, the parenthesised value is the school-only bonus.
		if (rootRatingValue !== null) {
			displayPrefix = '+';
			displaySuffix = '';
			percentDecimals = 0;
			derivedPercentOrPointsValue = rootRatingValue;
			rootRatingValue += deltaStats.getStat(Stat.StatSpellDamage);
		}
	} else if (unitStat.isPseudoStat() && SPEED_MULTIPLIERS.includes(unitStat.getPseudoStat())) {
		// A speed multiplier reads as a signed percentage over 1. A stage delta without the base stage
		// is already the change.
		const change = (deltaStats.getPseudoStat(unitStat.getPseudoStat()) - (includeBase ? 1 : 0)) * 100;
		return (change >= 0 ? '+' : '') + change.toFixed(2) + displaySuffix;
	}

	const hideRootRating =
		(rootRatingValue === null || (rootRatingValue === 0 && derivedPercentOrPointsValue !== null)) && !unitStat.equalsStat(Stat.StatDefenseRating);
	const rootRatingString = hideRootRating ? '' : String(Math.round(rootRatingValue!));
	const percentOrPointsString =
		derivedPercentOrPointsValue === null ? '' : displayPrefix + `${derivedPercentOrPointsValue.toFixed(percentDecimals)}` + displaySuffix;
	const wrappedPercentOrPointsString = hideRootRating || derivedPercentOrPointsValue === null ? percentOrPointsString : ` (${percentOrPointsString})`;
	return rootRatingString + wrappedPercentOrPointsString;
};

export const shouldShowMeleeCritCap = (player: Player<any>): boolean => player.getPlayerSpec().isMeleeDpsSpec;

export const shouldShowCritImmunity = (player: Player<any>): boolean => player.getPlayerSpec().isTankSpec;

export const twoDecimalPercent = (value: number): string => `${value.toFixed(2)}%`;

/** Where the crit sits against the melee crit cap, to the two decimals the sheet shows. */
export const critCapState = (capDelta: number): 'exact' | 'over_by' | 'under_by' => {
	if (Math.abs(capDelta) < 0.005) return 'exact';
	return capDelta > 0 ? 'over_by' : 'under_by';
};

export const meleeCritCapDisplayString = (capDelta: number): string => {
	const state = critCapState(capDelta);
	const label = i18n.t(`sidebar.character_stats.crit_cap.${state}`);
	return state === 'exact' ? label : `${label} ${twoDecimalPercent(Math.abs(capDelta))}`;
};

/** Reads the opposite way round to the melee crit cap: the delta is cap minus total, so positive means short of it. */
export const critImmunityCapDisplayString = (player: Player<any>): string => {
	const critImmuneDelta = player.getCritImmunity();

	if (critImmuneDelta.toFixed(2) === '0.00') {
		return i18n.t('sidebar.character_stats.crit_cap.exact');
	}

	const prefix = critImmuneDelta > 0 ? i18n.t('sidebar.character_stats.crit_cap.under_by') : i18n.t('sidebar.character_stats.crit_cap.over_by');
	return `${prefix} ${Math.abs(critImmuneDelta).toFixed(2)}%`;
};

export const bonusTone = (value: number): 'neutral' | 'positive' | 'negative' => (value === 0 ? 'neutral' : value > 0 ? 'positive' : 'negative');

export const bonusStatClass = (bonusStatValue: number): string => {
	const tone = bonusTone(bonusStatValue);
	return tone === 'neutral' ? 'text-white' : TONE_TEXT[tone];
};

/** Only crit over the melee crit cap is a problem: being under it is the normal state. */
export const critCapClass = (capDelta: number): string => (critCapState(capDelta) === 'over_by' ? TONE_TEXT.negative : 'text-white');

/** Crit immunity is short-of-cap, so a positive delta is the bad one; zero is tested to two decimals. */
export const critImmunityClass = (capDelta: number): string =>
	capDelta.toFixed(2) === '0.00' ? 'text-white' : TONE_TEXT[capDelta > 0 ? 'negative' : 'positive'];
