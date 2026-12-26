import type { StatWeightsResult } from '@generated/proto/api';
import { PseudoStat, Stat, type UnitStats } from '@generated/proto/common';
import { PHYSICAL_HIT_RATING_PER_HIT_PERCENT, SPELL_CRIT_RATING_PER_CRIT_PERCENT, SPELL_HIT_RATING_PER_HIT_PERCENT } from '@sim/constants/mechanics';
import { UnitStat } from '@sim/proto/stats';

// A run that weighs a melee or ranged hit or crit percent drops the rating behind it, and Go's ExportWeights fills the
// rating's weights in from the percents': their sum over the rating per percent, with the same divisor. The sample
// counts and steps are not filled in, so they are read off the percents here.
const FILLED_RATINGS: ReadonlyArray<{ rating: Stat; percents: PseudoStat[]; ratingPerPercent: number }> = [
	{
		rating: Stat.StatMeleeHitRating,
		percents: [PseudoStat.PseudoStatMeleeHitPercent, PseudoStat.PseudoStatRangedHitPercent],
		ratingPerPercent: PHYSICAL_HIT_RATING_PER_HIT_PERCENT,
	},
	{
		rating: Stat.StatMeleeCritRating,
		percents: [PseudoStat.PseudoStatMeleeCritPercent, PseudoStat.PseudoStatRangedCritPercent],
		ratingPerPercent: SPELL_CRIT_RATING_PER_CRIT_PERCENT,
	},
];

const valueOf = (stats: UnitStats | undefined, stat: UnitStat) => (stats ? stat.getProtoValue(stats) : 0);

/** Go weighs a school's hit percent per spell hit rating point, so the table shows it per point too. */
export const isSchoolHitStat = (stat: UnitStat) => !stat.isStat() && PseudoStat[stat.getPseudoStat()].includes('SchoolHit');

const fillingPercents = (stat: UnitStat, result: StatWeightsResult) => {
	const filled = FILLED_RATINGS.find(({ rating }) => stat.equalsStat(rating));
	if (!filled || valueOf(result.sampleCounts, stat) !== 0) return { percents: [], ratingPerPercent: 1 };
	const percents = filled.percents.map(UnitStat.fromPseudoStat).filter(percent => valueOf(result.sampleCounts, percent) > 0);
	return { percents, ratingPerPercent: filled.ratingPerPercent };
};

/**
 * The paired samples behind the stat's weight, which size its ±. A filled-in rating takes the fewest of its percents':
 * exact for one percent, and for two on the safe side, as the filled-in stdev is the sum of theirs. 0 for a stat the run
 * did not weigh, or that matched the baseline.
 */
export const statSampleCount = (stat: UnitStat, result: StatWeightsResult): number => {
	const { percents } = fillingPercents(stat, result);
	if (!percents.length) return valueOf(result.sampleCounts, stat);
	return Math.min(...percents.map(percent => valueOf(result.sampleCounts, percent)));
};

/**
 * How far the run moved the stat below the baseline (as a negative, 0 without such a run) and above it, in the unit
 * its row is shown in: a school's hit percent, which Go steps in percent, in spell hit rating.
 */
export const statSteps = (stat: UnitStat, result: StatWeightsResult): { below: number; above: number } => {
	const { percents, ratingPerPercent } = fillingPercents(stat, result);
	if (!percents.length) {
		const scale = isSchoolHitStat(stat) ? SPELL_HIT_RATING_PER_HIT_PERCENT : 1;
		return { below: valueOf(result.stepBelow, stat) * scale, above: valueOf(result.stepAbove, stat) * scale };
	}
	// The percents move by the same step, 10 rating's worth.
	return { below: valueOf(result.stepBelow, percents[0]) * ratingPerPercent, above: valueOf(result.stepAbove, percents[0]) * ratingPerPercent };
};
