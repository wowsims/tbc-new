import { StatWeightsResult } from '@generated/proto/api';
import { PseudoStat, Stat } from '@generated/proto/common';
import { PHYSICAL_HIT_RATING_PER_HIT_PERCENT, SPELL_HIT_RATING_PER_HIT_PERCENT } from '@sim/constants/mechanics';
import { Stats, UnitStat } from '@sim/proto/stats';
import { describe, expect, it } from 'vitest';

import { statSampleCount, statSteps } from './stat_samples';

const AGILITY = UnitStat.fromStat(Stat.StatAgility);
const MELEE_HIT_RATING = UnitStat.fromStat(Stat.StatMeleeHitRating);
const MELEE_CRIT_RATING = UnitStat.fromStat(Stat.StatMeleeCritRating);

const step = 10 / PHYSICAL_HIT_RATING_PER_HIT_PERCENT;

// A Hunter's run: Ranged Hit % weighed in place of Melee Hit Rating, which the result carries no count or step for.
const hunterResult = () =>
	StatWeightsResult.create({
		sampleCounts: Stats.fromMap(
			{ [Stat.StatAgility]: 2000, [Stat.StatMeleeCritRating]: 2000 },
			{ [PseudoStat.PseudoStatRangedHitPercent]: 1800, [PseudoStat.PseudoStatRangedCritPercent]: 2000 },
		).toProto(),
		stepBelow: Stats.fromMap({ [Stat.StatAgility]: -10, [Stat.StatMeleeCritRating]: -10 }, { [PseudoStat.PseudoStatRangedHitPercent]: -step }).toProto(),
		stepAbove: Stats.fromMap({ [Stat.StatAgility]: 10, [Stat.StatMeleeCritRating]: 10 }, { [PseudoStat.PseudoStatRangedHitPercent]: step }).toProto(),
	});

describe('statSampleCount', () => {
	it('reads a measured stat its own count', () => {
		expect(statSampleCount(AGILITY, hunterResult())).toBe(2000);
		expect(statSampleCount(MELEE_CRIT_RATING, hunterResult())).toBe(2000);
	});

	it('gives a rating filled in from a percent that percent count', () => {
		expect(statSampleCount(MELEE_HIT_RATING, hunterResult())).toBe(1800);
	});

	it('gives a rating filled in from two percents the fewer', () => {
		const result = StatWeightsResult.create({
			sampleCounts: Stats.fromMap({}, { [PseudoStat.PseudoStatMeleeHitPercent]: 3000, [PseudoStat.PseudoStatRangedHitPercent]: 1800 }).toProto(),
		});
		expect(statSampleCount(MELEE_HIT_RATING, result)).toBe(1800);
	});

	it('reads 0 for a stat with no count and no percent behind it', () => {
		expect(statSampleCount(UnitStat.fromStat(Stat.StatStrength), hunterResult())).toBe(0);
		expect(statSampleCount(MELEE_HIT_RATING, StatWeightsResult.create())).toBe(0);
	});
});

describe('statSteps', () => {
	it('reads a measured stat its own steps', () => {
		expect(statSteps(AGILITY, hunterResult())).toEqual({ below: -10, above: 10 });
	});

	it("gives a school's hit, which Go weighs per spell hit rating point, its step in that rating", () => {
		const fireHit = UnitStat.fromPseudoStat(PseudoStat.PseudoStatSchoolHitPercentFire);
		const percentStep = 10 / SPELL_HIT_RATING_PER_HIT_PERCENT;
		const result = StatWeightsResult.create({
			stepBelow: Stats.fromMap({}, { [PseudoStat.PseudoStatSchoolHitPercentFire]: -percentStep }).toProto(),
			stepAbove: Stats.fromMap({}, { [PseudoStat.PseudoStatSchoolHitPercentFire]: percentStep }).toProto(),
		});
		const { below, above } = statSteps(fireHit, result);
		expect(below).toBeCloseTo(-10, 9);
		expect(above).toBeCloseTo(10, 9);
	});

	it('gives a filled-in rating its percent step in rating', () => {
		const { below, above } = statSteps(MELEE_HIT_RATING, hunterResult());
		expect(below).toBeCloseTo(-10, 9);
		expect(above).toBeCloseTo(10, 9);
	});
});
