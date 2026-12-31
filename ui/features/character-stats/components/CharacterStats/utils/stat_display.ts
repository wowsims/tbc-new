import { PseudoStat, Stat } from '@generated/proto/common';
import i18n from '@i18n/config';
import type { Player } from '@sim/player/player';
import { type Stats, UnitStat } from '@sim/proto/stats';
import { TONE_TEXT } from '@ui-kit/utils/colors';

const SCHOOL_DAMAGE_STATS = [
	Stat.StatArcaneDamage,
	Stat.StatFireDamage,
	Stat.StatFrostDamage,
	Stat.StatHolyDamage,
	Stat.StatNatureDamage,
	Stat.StatShadowDamage,
];

export const SPEED_MULTIPLIERS = [PseudoStat.PseudoStatMeleeSpeedMultiplier, PseudoStat.PseudoStatRangedSpeedMultiplier];

/** The rating the sim states for each attack, and the percent of the one row keyed by a rating, by the row's key. */
const ATTACK_VALUES: ReadonlyMap<string, { rating: PseudoStat; percent?: PseudoStat }> = new Map(
	(
		[
			[UnitStat.fromPseudoStat(PseudoStat.PseudoStatMeleeHitPercent), { rating: PseudoStat.PseudoStatMainHandHitRating }],
			[UnitStat.fromPseudoStat(PseudoStat.PseudoStatMeleeCritPercent), { rating: PseudoStat.PseudoStatMainHandCritRating }],
			[UnitStat.fromPseudoStat(PseudoStat.PseudoStatOffHandHitPercent), { rating: PseudoStat.PseudoStatOffHandHitRating }],
			[UnitStat.fromPseudoStat(PseudoStat.PseudoStatOffHandCritPercent), { rating: PseudoStat.PseudoStatOffHandCritRating }],
			[UnitStat.fromPseudoStat(PseudoStat.PseudoStatRangedHitPercent), { rating: PseudoStat.PseudoStatRangedHitRating }],
			[UnitStat.fromPseudoStat(PseudoStat.PseudoStatRangedCritPercent), { rating: PseudoStat.PseudoStatRangedCritRating }],
			[
				UnitStat.fromStat(Stat.StatExpertiseRating),
				{ rating: PseudoStat.PseudoStatMainHandExpertiseRating, percent: PseudoStat.PseudoStatExpertisePercent },
			],
			[UnitStat.fromPseudoStat(PseudoStat.PseudoStatOffHandExpertisePercent), { rating: PseudoStat.PseudoStatOffHandExpertiseRating }],
		] as const
	).map(([stat, values]) => [stat.getKey(), values]),
);

/** `includeBase` says the delta covers the base stage, which is where the base defense skill and the speed multipliers' 1 belong. */
export const statDisplayString = (player: Player<any>, deltaStats: Stats, unitStat: UnitStat, includeBase?: boolean): string => {
	const rootStat = unitStat.hasRootStat() ? unitStat.getRootStat() : null;
	const attack = ATTACK_VALUES.get(unitStat.getKey());
	let points = attack ? deltaStats.getPseudoStat(attack.rating) : rootStat !== null ? deltaStats.getStat(rootStat) : null;
	const percent =
		attack?.percent !== undefined ? deltaStats.getPseudoStat(attack.percent) : unitStat.convertDefaultUnitsToPercent(deltaStats.getUnitStat(unitStat));
	const percentSuffix = i18n.t('sidebar.character_stats.percent_suffix');

	if (unitStat.equalsStat(Stat.StatDefenseRating)) {
		// Defense is a skill level, not a percentage: no suffix and no decimals, and the rating is always shown.
		return `${Math.round(points!)} (${(percent! + (includeBase ? player.getBaseDefense() : 0)).toFixed(0)})`;
	}
	if (rootStat === Stat.StatBlockValue) {
		if (points! > 0) {
			points! *= deltaStats.getPseudoStat(PseudoStat.PseudoStatBlockValueMultiplier) || 1;
		}
	} else if (rootStat && SCHOOL_DAMAGE_STATS.includes(rootStat)) {
		// School damage reads as "total (+school)".
		const total = points! + deltaStats.getStat(Stat.StatSpellDamage);
		const school = `+${points!.toFixed(0)}`;
		return total === 0 ? school : `${Math.round(total)} (${school})`;
	} else if (unitStat.isPseudoStat() && SPEED_MULTIPLIERS.includes(unitStat.getPseudoStat())) {
		// A speed multiplier reads as a signed percentage over 1. A stage delta without the base stage
		// is already the change.
		const change = (deltaStats.getPseudoStat(unitStat.getPseudoStat()) - (includeBase ? 1 : 0)) * 100;
		return (change >= 0 ? '+' : '') + change.toFixed(2) + percentSuffix;
	}

	const rating = points === null ? 0 : Math.round(points);
	if (percent === null) return points === null ? '' : String(rating);
	const percentText = percent.toFixed(2) + percentSuffix;
	return rating === 0 ? percentText : `${rating} (${percentText})`;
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
	return `${prefix} ${twoDecimalPercent(Math.abs(critImmuneDelta))}`;
};

export const bonusTone = (value: number): 'neutral' | 'positive' | 'negative' => (value === 0 ? 'neutral' : value > 0 ? 'positive' : 'negative');

export const bonusStatClass = (bonusStatValue: number): string => {
	const tone = bonusTone(bonusStatValue);
	return tone === 'neutral' ? 'text-white' : TONE_TEXT[tone];
};

/** Only crit over the melee crit cap is a problem: being under it is the normal state. */
export const critCapClass = (capDelta: number): string => (critCapState(capDelta) === 'over_by' ? TONE_TEXT.negative : 'text-white');

/** Crit immunity is short-of-cap, so a positive delta is the bad one, and zero is tested to two decimals. */
export const critImmunityClass = (capDelta: number): string =>
	capDelta.toFixed(2) === '0.00' ? 'text-white' : TONE_TEXT[capDelta > 0 ? 'negative' : 'positive'];
