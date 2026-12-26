import { PseudoStat, Stat } from '@generated/proto/common';
import * as Mechanics from '@sim/constants/mechanics';
import type { Player } from '@sim/player/player';
import { computeStatAttribution, Stats, UnitStat } from '@sim/proto/stats';
import { makeStatAttribution, showStat } from '@testing/storybook/fixtures/character-stats';
import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

// The loader that feeds i18next is stubbed empty under vitest, so `t` would otherwise echo the key. Only the percent
// sign is given a value.
vi.mock('@i18n/config', () => ({ default: { t: (key: string) => (key === 'sidebar.character_stats.percent_suffix' ? '%' : key) } }));

import { StatTooltipBody, type StatTooltipBodyProps } from './StatTooltipBody';
const { statDisplayString } = await import('./utils/stat_display');

const renderBody = (props: Partial<StatTooltipBodyProps> = {}) =>
	render(
		<StatTooltipBody
			hand={UnitStat.fromStat(Stat.StatStrength)}
			attribution={makeStatAttribution()}
			show={showStat}
			bonusStatValue={0}
			total="370"
			{...props}
		/>,
	);

const rows = (container: HTMLElement) =>
	[...container.querySelectorAll('[data-testid="character-stats-tooltip-row"]')].map(row => [...row.children].map(cell => cell.textContent));

describe('StatTooltipBody', () => {
	it('divides the ranged weapon speed by the final ranged haste', () => {
		const { container } = renderBody({ rangedWeaponSpeed: 3 });
		expect(rows(container).at(-1)).toEqual(['sidebar.character_stats.tooltip.eWS', `${(3 / 1.15).toFixed(2)}s`]);
	});
});

describe('StatTooltipBody with a typed bonus', () => {
	const PLAYER = { getEquippedItem: () => null, getBaseDefense: () => 350 } as unknown as Player<any>;

	interface Stages {
		/** The base and gear stages the back end sends without the bonus. */
		base?: Stats;
		gear: Stats;
		/** What the bonus adds to each stage there. */
		inBase?: Stats;
		inGear: Stats;
		bonus: Stats;
	}

	const linesOf = (stat: UnitStat, { base = new Stats(), gear, inBase = new Stats(), inGear, bonus }: Stages) => {
		const gearStage = gear.add(inGear).toProto();
		const attribution = computeStatAttribution(
			{
				baseStats: base.add(inBase).toProto(),
				gearStats: gearStage,
				talentsStats: gearStage,
				buffsStats: gearStage,
				consumesStats: gearStage,
				finalStats: gearStage,
			},
			bonus,
			new Stats(),
			{},
		);
		const show: StatTooltipBodyProps['show'] = (delta, unitStat, includeBase) => statDisplayString(PLAYER, delta, unitStat, includeBase);
		const { container } = renderBody({
			hand: stat,
			attribution,
			show,
			bonusStatValue: stat.hasRootStat() ? bonus.getStat(stat.getRootStat()) : bonus.getUnitStat(stat),
			total: show(attribution.final, stat, true),
		});
		return Object.fromEntries(rows(container).map(([label, value]) => [label!.split('.').at(-1), value]));
	};

	const percentOf = (line: string | undefined) => Number(/(-?[\d.]+)%/.exec(line ?? '0%')![1]);
	const expectSum = (lines: Record<string, string | null>) =>
		expect(
			['base', 'gear', 'talents', 'buffs', 'consumes', 'debuffs', 'bonus'].reduce((sum, key) => sum + percentOf(lines[key] ?? undefined), 0),
		).toBeCloseTo(percentOf(lines.total!), 1);

	const DUAL_WIELD = new Stats().withPseudoStat(PseudoStat.PseudoStatOffHandDps, 50);

	// What 20 of each rating adds to the gear stage for a Protection Paladin in the back end. An attack's row reads its
	// own rating, which the back end raises by as much.
	it.each<[string, Stat, PseudoStat, number, string, PseudoStat?]>([
		['melee hit', Stat.StatMeleeHitRating, PseudoStat.PseudoStatMeleeHitPercent, 1.2683, '1.27%', PseudoStat.PseudoStatMainHandHitRating],
		['off hand hit', Stat.StatMeleeHitRating, PseudoStat.PseudoStatOffHandHitPercent, 1.2683, '1.27%', PseudoStat.PseudoStatOffHandHitRating],
		['ranged hit', Stat.StatMeleeHitRating, PseudoStat.PseudoStatRangedHitPercent, 1.2683, '1.27%', PseudoStat.PseudoStatRangedHitRating],
		['spell hit', Stat.StatSpellHitRating, PseudoStat.PseudoStatSpellHitPercent, 1.58537, '1.59%'],
		['melee crit', Stat.StatMeleeCritRating, PseudoStat.PseudoStatMeleeCritPercent, 0.90593, '0.91%', PseudoStat.PseudoStatMainHandCritRating],
		['off hand crit', Stat.StatMeleeCritRating, PseudoStat.PseudoStatOffHandCritPercent, 0.90593, '0.91%', PseudoStat.PseudoStatOffHandCritRating],
		['ranged crit', Stat.StatMeleeCritRating, PseudoStat.PseudoStatRangedCritPercent, 0.90593, '0.91%', PseudoStat.PseudoStatRangedCritRating],
		['spell crit', Stat.StatSpellCritRating, PseudoStat.PseudoStatSpellCritPercent, 0.90593, '0.91%'],
		['melee haste', Stat.StatMeleeHasteRating, PseudoStat.PseudoStatMeleeHastePercent, 1.2683, '1.27%'],
		['ranged haste', Stat.StatMeleeHasteRating, PseudoStat.PseudoStatRangedHastePercent, 1.2683, '1.27%'],
		['spell haste', Stat.StatSpellHasteRating, PseudoStat.PseudoStatSpellHastePercent, 1.2683, '1.27%'],
		['dodge', Stat.StatDodgeRating, PseudoStat.PseudoStatDodgePercent, 1.05691, '1.06%'],
		['parry', Stat.StatParryRating, PseudoStat.PseudoStatParryPercent, 0.84553, '0.85%'],
		['block', Stat.StatBlockRating, PseudoStat.PseudoStatBlockPercent, 2.53659, '2.54%'],
	])('moves the percent of a %s rating bonus from Gear to Bonus', (_name, rating, percent, added, shown, attackRating) => {
		const rated = (value: number) => {
			const stats = new Stats().withStat(rating, value);
			return attackRating === undefined ? stats : stats.withPseudoStat(attackRating, value);
		};
		const lines = linesOf(UnitStat.fromPseudoStat(percent), {
			base: DUAL_WIELD,
			gear: DUAL_WIELD.add(rated(50)).withPseudoStat(percent, 3),
			inGear: rated(20).withPseudoStat(percent, added),
			bonus: new Stats().withStat(rating, 20),
		});
		expect(lines).toMatchObject({ gear: '50 (3.00%)', bonus: `20 (${shown})` });
		expectSum(lines);
	});

	// 5 racial points in Base, gear short of a whole point, and a bonus that completes it: 45 rating is 11 points, 50 is 12.
	it.each([
		['main hand', UnitStat.fromStat(Stat.StatExpertiseRating), PseudoStat.PseudoStatMainHandExpertiseRating, PseudoStat.PseudoStatExpertisePercent],
		[
			'off hand',
			UnitStat.fromPseudoStat(PseudoStat.PseudoStatOffHandExpertisePercent),
			PseudoStat.PseudoStatOffHandExpertiseRating,
			PseudoStat.PseudoStatOffHandExpertisePercent,
		],
	])('counts the whole points of expertise a bonus completes, for the %s', (_hand, stat, attackRating, percent) => {
		const racial = 5 * Mechanics.EXPERTISE_PER_QUARTER_PERCENT_REDUCTION;
		const stage = (rating: number, points: number) =>
			DUAL_WIELD.withStat(Stat.StatExpertiseRating, racial + rating)
				.withPseudoStat(attackRating, rating)
				.withPseudoStat(percent, points / 4);
		const lines = linesOf(stat, {
			base: stage(0, 5),
			gear: stage(45, 16),
			inGear: new Stats().withStat(Stat.StatExpertiseRating, 5).withPseudoStat(attackRating, 5).withPseudoStat(percent, 0.25),
			bonus: new Stats().withStat(Stat.StatExpertiseRating, 5),
		});
		expect(lines).toMatchObject({ base: '1.25%', gear: '45 (2.75%)', bonus: '5 (0.25%)', total: '50 (4.25%)' });
	});

	const FIRE_HIT = UnitStat.fromPseudoStat(PseudoStat.PseudoStatSchoolHitPercentFire);
	const fireHit = (percent: number) => new Stats().withPseudoStat(PseudoStat.PseudoStatSchoolHitPercentFire, percent);

	it("shows the percent of a spell hit rating bonus on a school's hit row, which holds it too", () => {
		const lines = linesOf(FIRE_HIT, { gear: fireHit(3), inGear: fireHit(1.58537), bonus: new Stats().withStat(Stat.StatSpellHitRating, 20) });
		expect(lines).toMatchObject({ base: '0.00%', gear: '3.00%', bonus: '1.59%', total: '4.59%' });
	});

	it("takes a school's own hit bonus out of Base, where the back end adds it", () => {
		const lines = linesOf(FIRE_HIT, { gear: fireHit(3), inBase: fireHit(2), inGear: fireHit(2), bonus: fireHit(2) });
		expect(lines).toMatchObject({ base: '0.00%', gear: '3.00%', bonus: '2.00%', total: '5.00%' });
	});

	it.each([PseudoStat.PseudoStatDodgePercent, PseudoStat.PseudoStatParryPercent, PseudoStat.PseudoStatBlockPercent])(
		'moves the avoidance whole defense levels of a defense bonus add, for pseudo stat %i',
		percent => {
			const defense = 100 * Mechanics.DEFENSE_RATING_PER_DEFENSE_LEVEL + 2;
			const lines = linesOf(UnitStat.fromPseudoStat(percent), {
				gear: new Stats().withStat(Stat.StatDefenseRating, defense).withPseudoStat(percent, 14),
				inGear: new Stats().withStat(Stat.StatDefenseRating, 20).withPseudoStat(percent, 0.36),
				bonus: new Stats().withStat(Stat.StatDefenseRating, 20),
			});
			expect(lines).toMatchObject({ gear: '14.00%', bonus: '0.36%', total: '14.36%' });
		},
	);

	const MELEE_HIT = PseudoStat.PseudoStatMeleeHitPercent;
	const hitPercent = (rating: number) => rating / Mechanics.PHYSICAL_HIT_RATING_PER_HIT_PERCENT;

	it('keeps the gear a negative bonus cancels out, and never prints a negative zero', () => {
		const rated = (rating: number) =>
			new Stats()
				.withStat(Stat.StatMeleeHitRating, rating)
				.withPseudoStat(PseudoStat.PseudoStatMainHandHitRating, rating)
				.withPseudoStat(MELEE_HIT, hitPercent(rating));
		const off = new Stats().withStat(Stat.StatMeleeHitRating, -33);
		const cancelled = linesOf(UnitStat.fromPseudoStat(MELEE_HIT), { gear: rated(33), inGear: rated(-33), bonus: off });
		expect(cancelled).toMatchObject({ gear: '33 (2.09%)', bonus: '-33 (-2.09%)', total: '0.00%' });

		const base = new Stats().withPseudoStat(MELEE_HIT, 6.3);
		const alone = linesOf(UnitStat.fromPseudoStat(MELEE_HIT), { base, gear: base, inGear: rated(-33), bonus: off });
		expect(alone.gear).toBe('0.00%');
	});

	it('gives a bonus no percent on a block row the back end holds at zero without a shield', () => {
		const bonus = new Stats().withStat(Stat.StatBlockRating, 20);
		const lines = linesOf(UnitStat.fromPseudoStat(PseudoStat.PseudoStatBlockPercent), { gear: new Stats(), inGear: bonus, bonus });
		expect(lines).toMatchObject({ gear: '0.00%', bonus: '20 (0.00%)', total: '20 (0.00%)' });
	});
});
