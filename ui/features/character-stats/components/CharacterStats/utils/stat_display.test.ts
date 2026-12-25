import { ItemSlot, PseudoStat, Stat } from '@generated/proto/common';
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
type RacialBonuses = Parameters<typeof statDisplayString>[1];

const NO_RACIALS: RacialBonuses = { hasRacialHitBonus: false, activeRacialExpertiseBonuses: [false, false], rangedImbueStatOffsets: new Stats() };

const fakePlayer = (overrides: Record<string, unknown> = {}) =>
	({
		getBaseDefense: () => Mechanics.CHARACTER_LEVEL * 5,
		getEquippedItem: () => null,
		...overrides,
	}) as unknown as Player<any>;

const show = (stats: Stats, unitStat: UnitStat, includeBase?: boolean, includeGear?: boolean, includeConsumes?: boolean, racial = NO_RACIALS) =>
	statDisplayString(fakePlayer(), racial, stats, unitStat, includeBase, includeGear, includeConsumes);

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

	it('offsets the sharpening-stone crit rating back out of the ranged crit row at the consumes stage', () => {
		const rangedCrit = UnitStat.fromPseudoStat(PseudoStat.PseudoStatRangedCritPercent);
		const stats = new Stats()
			.withStat(Stat.StatMeleeCritRating, Mechanics.PHYSICAL_CRIT_RATING_PER_CRIT_PERCENT)
			.withPseudoStat(PseudoStat.PseudoStatRangedCritPercent, 1);
		const racial = { ...NO_RACIALS, rangedImbueStatOffsets: new Stats().withStat(Stat.StatMeleeCritRating, -14) };

		expect(show(stats, rangedCrit, false, false, false, racial)).toBe('22 (1.00%)');
		expect(show(stats, rangedCrit, false, false, true, racial)).toBe('8 (1.00%)');
	});

	it('adds the ranged hit enchant rating at the gear stage only', () => {
		const rangedHit = UnitStat.fromPseudoStat(PseudoStat.PseudoStatRangedHitPercent);
		const stats = new Stats().withPseudoStat(PseudoStat.PseudoStatRangedHitPercent, 2);
		const scoped = fakePlayer({ getEquippedItem: (slot: ItemSlot) => (slot === ItemSlot.ItemSlotRanged ? { enchant: { effectId: 2523 } } : null) });

		expect(statDisplayString(scoped, NO_RACIALS, stats, rangedHit, false, true)).toBe('30 (2.00%)');
		expect(statDisplayString(scoped, NO_RACIALS, stats, rangedHit)).toBe('2.00%');
	});

	it('strips the Draenei racial hit rating from the base row', () => {
		const meleeHit = UnitStat.fromPseudoStat(PseudoStat.PseudoStatMeleeHitPercent);
		const stats = new Stats()
			.withStat(Stat.StatMeleeHitRating, Mechanics.PHYSICAL_HIT_RATING_PER_HIT_PERCENT * 2)
			.withPseudoStat(PseudoStat.PseudoStatMeleeHitPercent, 2);
		const racial = { ...NO_RACIALS, hasRacialHitBonus: true };

		expect(show(stats, meleeHit, true, false, false, racial)).toBe('16 (2.00%)');
		expect(show(stats, meleeHit, false, false, false, racial)).toBe('32 (2.00%)');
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
