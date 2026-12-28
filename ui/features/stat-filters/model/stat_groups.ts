import { Class, PseudoStat, Stat } from '@generated/proto/common';
import { UnitStat } from '@sim/proto/stats';
import { pushTo } from '@sim/utils/collections';

/** In the character stats panel, `primary` (health and mana) shows without a header and the rest are collapsible. */
export type StatGroupKey = 'primary' | 'attributes' | 'physical' | 'spell' | 'defense' | 'resistance';

/** The groups the character stats panel and the stat filters sort stats into, each in display order. */
export const STAT_GROUPS: ReadonlyArray<{ key: StatGroupKey; stats: ReadonlyArray<UnitStat> }> = [
	{ key: 'primary', stats: [UnitStat.fromStat(Stat.StatHealth), UnitStat.fromStat(Stat.StatMana)] },
	{
		key: 'attributes',
		stats: [
			UnitStat.fromStat(Stat.StatStrength),
			UnitStat.fromStat(Stat.StatAgility),
			UnitStat.fromStat(Stat.StatStamina),
			UnitStat.fromStat(Stat.StatIntellect),
			UnitStat.fromStat(Stat.StatSpirit),
		],
	},
	{
		key: 'physical',
		stats: [
			UnitStat.fromStat(Stat.StatAttackPower),
			UnitStat.fromStat(Stat.StatFeralAttackPower),
			UnitStat.fromStat(Stat.StatRangedAttackPower),
			UnitStat.fromPseudoStat(PseudoStat.PseudoStatMeleeHitPercent),
			UnitStat.fromPseudoStat(PseudoStat.PseudoStatMeleeCritPercent),
			UnitStat.fromPseudoStat(PseudoStat.PseudoStatMeleeHastePercent),
			UnitStat.fromPseudoStat(PseudoStat.PseudoStatRangedHitPercent),
			UnitStat.fromPseudoStat(PseudoStat.PseudoStatRangedCritPercent),
			UnitStat.fromPseudoStat(PseudoStat.PseudoStatRangedHastePercent),
			UnitStat.fromPseudoStat(PseudoStat.PseudoStatMeleeSpeedMultiplier),
			UnitStat.fromPseudoStat(PseudoStat.PseudoStatRangedSpeedMultiplier),
			UnitStat.fromStat(Stat.StatExpertiseRating),
			UnitStat.fromStat(Stat.StatArmorPenetration),
		],
	},
	{
		key: 'spell',
		stats: [
			UnitStat.fromStat(Stat.StatSpellDamage),
			UnitStat.fromStat(Stat.StatHealingPower),
			UnitStat.fromStat(Stat.StatArcaneDamage),
			UnitStat.fromStat(Stat.StatFireDamage),
			UnitStat.fromStat(Stat.StatFrostDamage),
			UnitStat.fromStat(Stat.StatHolyDamage),
			UnitStat.fromStat(Stat.StatNatureDamage),
			UnitStat.fromStat(Stat.StatShadowDamage),
			UnitStat.fromPseudoStat(PseudoStat.PseudoStatSpellHitPercent),
			UnitStat.fromPseudoStat(PseudoStat.PseudoStatSchoolHitPercentArcane),
			UnitStat.fromPseudoStat(PseudoStat.PseudoStatSchoolHitPercentFire),
			UnitStat.fromPseudoStat(PseudoStat.PseudoStatSchoolHitPercentFrost),
			UnitStat.fromPseudoStat(PseudoStat.PseudoStatSchoolHitPercentHoly),
			UnitStat.fromPseudoStat(PseudoStat.PseudoStatSchoolHitPercentNature),
			UnitStat.fromPseudoStat(PseudoStat.PseudoStatSchoolHitPercentShadow),
			UnitStat.fromPseudoStat(PseudoStat.PseudoStatSpellCritPercent),
			UnitStat.fromPseudoStat(PseudoStat.PseudoStatSpellHastePercent),
			UnitStat.fromStat(Stat.StatSpellPenetration),
			UnitStat.fromStat(Stat.StatMP5),
		],
	},
	{
		key: 'defense',
		stats: [
			UnitStat.fromStat(Stat.StatArmor),
			UnitStat.fromStat(Stat.StatBonusArmor),
			UnitStat.fromStat(Stat.StatResilienceRating),
			UnitStat.fromStat(Stat.StatDefenseRating),
			UnitStat.fromPseudoStat(PseudoStat.PseudoStatDodgePercent),
			UnitStat.fromPseudoStat(PseudoStat.PseudoStatParryPercent),
			UnitStat.fromPseudoStat(PseudoStat.PseudoStatBlockPercent),
			UnitStat.fromStat(Stat.StatBlockValue),
		],
	},
	{
		key: 'resistance',
		stats: [
			UnitStat.fromStat(Stat.StatArcaneResistance),
			UnitStat.fromStat(Stat.StatFireResistance),
			UnitStat.fromStat(Stat.StatFrostResistance),
			UnitStat.fromStat(Stat.StatNatureResistance),
			UnitStat.fromStat(Stat.StatShadowResistance),
		],
	},
];

/** The off-hand percent of each melee stat, by the melee stat's key: the character stats panel shows both in one row. */
export const OFF_HAND_PERCENTS: ReadonlyMap<string, UnitStat> = new Map([
	[UnitStat.fromPseudoStat(PseudoStat.PseudoStatMeleeHitPercent).getKey(), UnitStat.fromPseudoStat(PseudoStat.PseudoStatOffHandHitPercent)],
	[UnitStat.fromPseudoStat(PseudoStat.PseudoStatMeleeCritPercent).getKey(), UnitStat.fromPseudoStat(PseudoStat.PseudoStatOffHandCritPercent)],
	[UnitStat.fromStat(Stat.StatExpertiseRating).getKey(), UnitStat.fromPseudoStat(PseudoStat.PseudoStatOffHandExpertisePercent)],
]);

/** The rating each percent is bought with, listed after its percent. The ranged percents share the melee ratings. */
const RATING_OF_PERCENT: ReadonlyMap<string, UnitStat> = new Map(
	(
		[
			[PseudoStat.PseudoStatMeleeHitPercent, Stat.StatMeleeHitRating],
			[PseudoStat.PseudoStatMeleeCritPercent, Stat.StatMeleeCritRating],
			[PseudoStat.PseudoStatMeleeHastePercent, Stat.StatMeleeHasteRating],
			[PseudoStat.PseudoStatSpellHitPercent, Stat.StatSpellHitRating],
			[PseudoStat.PseudoStatSpellCritPercent, Stat.StatSpellCritRating],
			[PseudoStat.PseudoStatSpellHastePercent, Stat.StatSpellHasteRating],
			[PseudoStat.PseudoStatDodgePercent, Stat.StatDodgeRating],
			[PseudoStat.PseudoStatParryPercent, Stat.StatParryRating],
			[PseudoStat.PseudoStatBlockPercent, Stat.StatBlockRating],
		] as const
	).map(([percent, rating]) => [UnitStat.fromPseudoStat(percent).getKey(), UnitStat.fromStat(rating)]),
);

const WEAPON_DPS = [PseudoStat.PseudoStatMainHandDps, PseudoStat.PseudoStatOffHandDps, PseudoStat.PseudoStatRangedDps].map(stat =>
	UnitStat.fromPseudoStat(stat),
);

/**
 * The groups the stat filter popovers sort stats into, each in display order: the character stats groups with the
 * off-hand percents, the ratings and the weapon DPS, which the panel has no rows for.
 */
const FILTER_GROUPS: ReadonlyArray<{ key: StatGroupKey; stats: ReadonlyArray<UnitStat> }> = STAT_GROUPS.map(({ key, stats }) => ({
	key,
	stats: [
		...stats.flatMap(stat => {
			const offHand = OFF_HAND_PERCENTS.get(stat.getKey());
			const rating = RATING_OF_PERCENT.get(stat.getKey());
			return [stat, ...(offHand ? [offHand] : []), ...(rating ? [rating] : [])];
		}),
		...(key === 'physical' ? WEAPON_DPS : []),
	],
}));

const groupByKey = new Map(FILTER_GROUPS.flatMap(({ key, stats }) => stats.map(stat => [stat.getKey(), key] as const)));

const statGroupOf = (stat: UnitStat): StatGroupKey | 'other' => groupByKey.get(stat.getKey()) ?? 'other';

const shortNameOf = (stat: UnitStat) => stat.getShortName(Class.ClassUnknown);

/**
 * The rating stats in `universe` that a percent in it takes the row of, by the percent's key: a rating stat and a
 * percent pseudo stat with one short name (Melee Hit rating and Melee Hit percent) are one row, the percent's.
 */
export const ratingsByPercentKey = (universe: ReadonlyArray<UnitStat>): Map<string, UnitStat[]> => {
	const percentByName = new Map(universe.filter(stat => stat.isPseudoStat() && stat.getKey().includes('Percent')).map(stat => [shortNameOf(stat), stat]));
	const ratings = new Map<string, UnitStat[]>();
	for (const stat of universe.filter(stat => stat.isStat())) {
		const percent = percentByName.get(shortNameOf(stat));
		if (percent) pushTo(ratings, percent.getKey(), stat);
	}
	return ratings;
};

/**
 * The groups a stat filter popover lists for `universe`, each with only its stats in it, Other last and empty groups left
 * out.
 */
export const filterGroupsOf = (universe: ReadonlyArray<UnitStat>): Array<{ key: StatGroupKey | 'other'; stats: ReadonlyArray<UnitStat> }> => {
	const inUniverse = new Set(universe.map(stat => stat.getKey()));
	const ratingKeysInPercentRows = new Set([...ratingsByPercentKey(universe).values()].flat().map(stat => stat.getKey()));
	const grouped = FILTER_GROUPS.map(({ key, stats }) => ({
		key,
		stats: stats.filter(stat => inUniverse.has(stat.getKey()) && !ratingKeysInPercentRows.has(stat.getKey())),
	}));
	const other = { key: 'other' as const, stats: universe.filter(stat => statGroupOf(stat) === 'other') };
	return [...grouped, other].filter(group => group.stats.length > 0);
};

/** The groups that hold at least one shown stat: the ones a popover opens with when nothing is stored for its panel. */
export const defaultOpenFilterGroups = (universe: ReadonlyArray<UnitStat>, shown: ReadonlyArray<UnitStat>): Array<StatGroupKey | 'other'> => {
	const shownKeys = new Set(shown.map(stat => stat.getKey()));
	return filterGroupsOf(universe)
		.filter(group => group.stats.some(stat => shownKeys.has(stat.getKey())))
		.map(group => group.key);
};
