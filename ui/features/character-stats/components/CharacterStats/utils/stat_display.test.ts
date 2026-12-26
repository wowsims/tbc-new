import { PseudoStat, Stat } from '@generated/proto/common';
import * as Mechanics from '@sim/constants/mechanics';
import type { Player } from '@sim/player/player';
import { Stats, UnitStat } from '@sim/proto/stats';
import { describe, expect, it, vi } from 'vitest';

// The loader that feeds i18next is stubbed empty under vitest, so `t` would otherwise echo the key.
const STRINGS: Record<string, string> = {
	'sidebar.character_stats.percent_suffix': '%',
	'sidebar.character_stats.crit_cap.exact': 'Exact',
	'sidebar.character_stats.crit_cap.over_by': 'Over by',
	'sidebar.character_stats.crit_cap.under_by': 'Under by',
};
vi.mock('@i18n/config', () => ({ default: { t: (key: string) => STRINGS[key] ?? key } }));

const { bonusStatClass, critCapClass, critImmunityCapDisplayString, critImmunityClass, meleeCritCapDisplayString, statDisplayString } =
	await import('./stat_display');

const fakePlayer = (overrides: Record<string, unknown> = {}) =>
	({
		getBaseDefense: () => Mechanics.CHARACTER_LEVEL * 5,
		getEquippedItem: () => null,
		...overrides,
	}) as unknown as Player<any>;

const show = (stats: Stats, unitStat: UnitStat, includeBase?: boolean) => statDisplayString(fakePlayer(), stats, unitStat, includeBase);

describe('statDisplayString, defense rating', () => {
	const defense = UnitStat.fromStat(Stat.StatDefenseRating);

	it('renders as a skill level with no percent suffix and no decimals', () => {
		const stats = new Stats().withStat(Stat.StatDefenseRating, Mechanics.DEFENSE_RATING_PER_DEFENSE_LEVEL * 10);
		expect(show(stats, defense)).toBe('24 (10)');
	});

	it('adds the base defense skill when the delta includes the base stage', () => {
		const stats = new Stats().withStat(Stat.StatDefenseRating, Mechanics.DEFENSE_RATING_PER_DEFENSE_LEVEL * 10);
		expect(show(stats, defense, true)).toBe('24 (360)');
	});

	it('shows the skill level at zero, which the percent-bearing stats hide', () => {
		expect(show(new Stats(), defense)).toBe('0 (0)');
		expect(show(new Stats(), UnitStat.fromPseudoStat(PseudoStat.PseudoStatDodgePercent))).toBe('0.00%');
	});
});

describe('statDisplayString, speed multipliers', () => {
	const melee = UnitStat.fromPseudoStat(PseudoStat.PseudoStatMeleeSpeedMultiplier);
	const ranged = UnitStat.fromPseudoStat(PseudoStat.PseudoStatRangedSpeedMultiplier);
	const multiplier = (unitStat: UnitStat, value: number) => new Stats().withPseudoStat(unitStat.getPseudoStat(), value);

	it('reads a total as a signed percentage over 1', () => {
		expect(show(multiplier(melee, 1.3), melee, true)).toBe('+30.00%');
		expect(show(multiplier(melee, 1), melee, true)).toBe('+0.00%');
		expect(show(multiplier(ranged, 0.9), ranged, true)).toBe('-10.00%');
	});

	it('reads a stage delta without the base stage as the change itself', () => {
		expect(show(multiplier(melee, 0.1), melee)).toBe('+10.00%');
		expect(show(multiplier(ranged, 0), ranged)).toBe('+0.00%');
	});
});

describe('statDisplayString, TBC-only stats', () => {
	it('scales block value by the block-value multiplier pseudo stat', () => {
		const stats = new Stats().withStat(Stat.StatBlockValue, 100).withPseudoStat(PseudoStat.PseudoStatBlockValueMultiplier, 1.3);
		expect(show(stats, UnitStat.fromStat(Stat.StatBlockValue))).toBe('130');
	});

	it('renders a school damage stat as the school-plus-spell-damage total with the school bonus in brackets', () => {
		const stats = new Stats().withStat(Stat.StatFireDamage, 50).withStat(Stat.StatSpellDamage, 200);
		expect(show(stats, UnitStat.fromStat(Stat.StatFireDamage))).toBe('250 (+50)');
	});
});

describe('statDisplayString, attacks', () => {
	const { fromPseudoStat, fromStat } = UnitStat;
	const EXPERTISE = fromStat(Stat.StatExpertiseRating);

	// The sim sends every attack its own rating and percent. The one rating stat, which holds what the racials add to
	// expertise and a stone's crit for the melee attacks alone, is in no row.
	it.each([
		['melee hit', fromPseudoStat(PseudoStat.PseudoStatMeleeHitPercent), PseudoStat.PseudoStatMainHandHitRating, PseudoStat.PseudoStatMeleeHitPercent],
		['melee crit', fromPseudoStat(PseudoStat.PseudoStatMeleeCritPercent), PseudoStat.PseudoStatMainHandCritRating, PseudoStat.PseudoStatMeleeCritPercent],
		['expertise', EXPERTISE, PseudoStat.PseudoStatMainHandExpertiseRating, PseudoStat.PseudoStatExpertisePercent],
		['off hand hit', fromPseudoStat(PseudoStat.PseudoStatOffHandHitPercent), PseudoStat.PseudoStatOffHandHitRating, PseudoStat.PseudoStatOffHandHitPercent],
		[
			'off hand crit',
			fromPseudoStat(PseudoStat.PseudoStatOffHandCritPercent),
			PseudoStat.PseudoStatOffHandCritRating,
			PseudoStat.PseudoStatOffHandCritPercent,
		],
		[
			'off hand expertise',
			fromPseudoStat(PseudoStat.PseudoStatOffHandExpertisePercent),
			PseudoStat.PseudoStatOffHandExpertiseRating,
			PseudoStat.PseudoStatOffHandExpertisePercent,
		],
		['ranged hit', fromPseudoStat(PseudoStat.PseudoStatRangedHitPercent), PseudoStat.PseudoStatRangedHitRating, PseudoStat.PseudoStatRangedHitPercent],
		['ranged crit', fromPseudoStat(PseudoStat.PseudoStatRangedCritPercent), PseudoStat.PseudoStatRangedCritRating, PseudoStat.PseudoStatRangedCritPercent],
	])('reads the %s row as the rating and percent the sim states for that attack', (_name, unitStat, rating, percent) => {
		const stats = new Stats()
			.withStat(Stat.StatMeleeHitRating, 999)
			.withStat(Stat.StatMeleeCritRating, 999)
			.withStat(Stat.StatExpertiseRating, 999)
			.withPseudoStat(percent, 4.5);
		expect(show(stats.withPseudoStat(rating, 30), unitStat, true)).toBe('30 (4.50%)');
		expect(show(stats, unitStat, true)).toBe('4.50%');
		expect(show(stats.withPseudoStat(rating, 4e-15), unitStat, true)).toBe('4.50%');
	});
});

describe('crit immunity readout', () => {
	// The delta is cap minus total, so a positive delta means the character is SHORT of the cap.
	it('inverts the over/under wording against the melee crit cap', () => {
		expect(critImmunityCapDisplayString(fakePlayer({ getCritImmunity: () => 1.5 }))).toBe('Under by 1.50%');
		expect(critImmunityCapDisplayString(fakePlayer({ getCritImmunity: () => -1.5 }))).toBe('Over by 1.50%');
	});

	it('reads as exact once the delta rounds to zero at two decimals', () => {
		expect(critImmunityCapDisplayString(fakePlayer({ getCritImmunity: () => 0.001 }))).toBe('Exact');
	});

	it('colours a shortfall as bad and a surplus as good, with the same two-decimal zero test', () => {
		expect(critImmunityClass(0.001)).toBe('text-white');
		expect(critImmunityClass(1.5)).toBe('text-danger');
		expect(critImmunityClass(-1.5)).toBe('text-success');
	});
});

describe('bonusStatClass', () => {
	it('is neutral at zero, green above it and red below', () => {
		expect(bonusStatClass(0)).toBe('text-white');
		expect(bonusStatClass(12)).toBe('text-success');
		expect(bonusStatClass(-12)).toBe('text-danger');
	});
});

describe('melee crit cap readout', () => {
	it('colours only crit over the cap', () => {
		expect(critCapClass(0)).toBe('text-white');
		expect(critCapClass(12)).toBe('text-danger');
		expect(critCapClass(-12)).toBe('text-white');
	});

	it('reads a delta that rounds to zero at two decimals as exact, on either side of the cap', () => {
		for (const delta of [0.001, -0.001]) {
			expect(meleeCritCapDisplayString(delta)).toBe('Exact');
			expect(critCapClass(delta)).toBe('text-white');
		}
		expect(meleeCritCapDisplayString(1.5)).toBe('Over by 1.50%');
		expect(meleeCritCapDisplayString(-1.5)).toBe('Under by 1.50%');
	});
});
