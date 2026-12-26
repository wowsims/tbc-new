import { PseudoStat, Stat, UnitStats } from '@generated/proto/common';
import { describe, expect, it, vi } from 'vitest';

// `stats.ts` only needs localization for display names, and `@i18n/localization` drags the whole
// i18next bootstrap in with it. Stubbing it keeps this file about the stat model.
vi.mock('@i18n/localization', () => ({
	translateStat: (stat: unknown) => String(stat),
	translatePseudoStat: (pseudoStat: unknown) => String(pseudoStat),
}));

import * as Mechanics from '../constants/mechanics';
import { displayStatOrder, Stats, UnitStat } from './stats';

describe('UnitStat', () => {
	// The MoP placeholder evaluated `displayStatOrder` at module scope against MoP's PseudoStat set
	// and threw inside getRootStat on TBC's, taking every transitive importer down with it.
	it('builds displayStatOrder at module scope over TBC 42-stat shape', () => {
		expect(displayStatOrder.length).toBeGreaterThan(0);
		expect(new Stats().asProtoArray().length).toBe(42);
	});

	it('converts the six school hit pseudo-stats as spell hit and leaves their root null', () => {
		const schools = [
			PseudoStat.PseudoStatSchoolHitPercentArcane,
			PseudoStat.PseudoStatSchoolHitPercentFire,
			PseudoStat.PseudoStatSchoolHitPercentFrost,
			PseudoStat.PseudoStatSchoolHitPercentHoly,
			PseudoStat.PseudoStatSchoolHitPercentNature,
			PseudoStat.PseudoStatSchoolHitPercentShadow,
		];
		for (const school of schools) {
			expect(UnitStat.fromPseudoStat(school).hasRootStat()).toBe(false);
			expect(UnitStat.fromPseudoStat(school).convertRatingToPercent(Mechanics.SPELL_HIT_RATING_PER_HIT_PERCENT)).toBeCloseTo(1);
		}
	});

	// TBC splits melee and spell ratings where MoP unifies them; a shared conversion constant here
	// is the kind of wrong answer that never fails to compile.
	it('converts melee and spell ratings with their own TBC constants', () => {
		expect(UnitStat.fromStat(Stat.StatMeleeHitRating).convertRatingToPercent(Mechanics.PHYSICAL_HIT_RATING_PER_HIT_PERCENT)).toBeCloseTo(1);
		expect(UnitStat.fromStat(Stat.StatSpellHitRating).convertRatingToPercent(Mechanics.SPELL_HIT_RATING_PER_HIT_PERCENT)).toBeCloseTo(1);
		expect(Mechanics.PHYSICAL_HIT_RATING_PER_HIT_PERCENT).not.toBe(Mechanics.SPELL_HIT_RATING_PER_HIT_PERCENT);
	});

	it("roots each hand's percents at the one rating, and an attack's own rating at none", () => {
		const rootOf = (pseudoStat: PseudoStat) => UnitStat.getRootStat(pseudoStat);
		expect([PseudoStat.PseudoStatOffHandHitPercent, PseudoStat.PseudoStatOffHandCritPercent].map(rootOf)).toEqual([
			Stat.StatMeleeHitRating,
			Stat.StatMeleeCritRating,
		]);
		expect([PseudoStat.PseudoStatExpertisePercent, PseudoStat.PseudoStatOffHandExpertisePercent].map(rootOf)).toEqual([
			Stat.StatExpertiseRating,
			Stat.StatExpertiseRating,
		]);
		const ratings = [PseudoStat.PseudoStatMainHandHitRating, PseudoStat.PseudoStatRangedCritRating, PseudoStat.PseudoStatOffHandExpertiseRating];
		expect(ratings.map(rootOf)).toEqual([null, null, null]);
	});

	it('loads stats saved before the per-attack values with each value where it was', () => {
		const saved = new Array(27).fill(0).map((_, i) => i + 1);
		const loaded = Stats.fromProto(UnitStats.create({ pseudoStats: saved }));
		expect(saved.map((_, i) => loaded.getPseudoStat(i))).toEqual(saved);
		expect(loaded.getPseudoStat(PseudoStat.PseudoStatOffHandExpertiseRating)).toBe(0);
	});

	it('counts whole points of expertise as the sim does', () => {
		const point = Mechanics.EXPERTISE_PER_QUARTER_PERCENT_REDUCTION;
		const points = (rating: number) => UnitStat.fromStat(Stat.StatExpertiseRating).convertRatingToPercent(rating)! * 4;
		expect([10 * point + 5 * point, 205, 204].map(points)).toEqual([15, 52, 51]);
	});

	// The inverse of the parentStat case below: convertRatingToPercent has no branch for
	// ReducedCritTakenPercent either, so it returns null. convertEpToRatingScale declares
	// `number` and asserted that null away with `!`, handing callers a null that only blew up
	// once something did arithmetic on it - the Prot Paladin soft-cap tooltip called .toFixed()
	// on it and took the sidebar down on hover.
	it('falls back to the raw EP value when a stat has no percent conversion', () => {
		const unitStat = UnitStat.fromPseudoStat(PseudoStat.PseudoStatReducedCritTakenPercent);
		expect(unitStat.convertRatingToPercent(1)).toBeNull();
		expect(unitStat.convertEpToRatingScale(12.5)).toBe(12.5);
		expect(() => unitStat.convertEpToRatingScale(0).toFixed(2)).not.toThrow();
	});

	// TBC-only second parameter: ReducedCritTakenPercent has two possible rating sources.
	it('needs a parentStat to turn ReducedCritTakenPercent back into a rating', () => {
		const unitStat = UnitStat.fromPseudoStat(PseudoStat.PseudoStatReducedCritTakenPercent);
		expect(unitStat.convertPercentToRating(1)).toBeNull();
		expect(unitStat.convertPercentToRating(1, Stat.StatResilienceRating)).toBeCloseTo(Mechanics.RESILIENCE_RATING_PER_CRIT_REDUCTION_CHANCE);
		expect(unitStat.convertPercentToRating(1, Stat.StatDefenseRating)).toBeCloseTo(
			Mechanics.DEFENSE_RATING_PER_DEFENSE_LEVEL / Mechanics.MISS_DODGE_PARRY_BLOCK_CRIT_CHANCE_PER_DEFENSE,
		);
	});
});

describe('Stats.computeGapToCap', () => {
	it('divides a haste gap by the matching speed multiplier', () => {
		const stats = new Stats().withPseudoStat(PseudoStat.PseudoStatMeleeHastePercent, 10).withPseudoStat(PseudoStat.PseudoStatMeleeSpeedMultiplier, 2);
		expect(stats.computeGapToCap(UnitStat.fromPseudoStat(PseudoStat.PseudoStatMeleeHastePercent), 20)).toBeCloseTo(5);
	});

	it('never reports an exactly-zero gap', () => {
		const stats = new Stats().withStat(Stat.StatMeleeHitRating, 100);
		expect(stats.computeGapToCap(UnitStat.fromStat(Stat.StatMeleeHitRating), 100)).toBeGreaterThan(0);
	});
});
