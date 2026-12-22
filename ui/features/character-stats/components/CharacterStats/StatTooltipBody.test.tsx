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
			stat={UnitStat.fromStat(Stat.StatStrength)}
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
	const RACIAL = { hasRacialHitBonus: false, activeRacialExpertiseBonuses: [false, false], rangedImbueStatOffsets: new Stats() };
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
		const show: StatTooltipBodyProps['show'] = (delta, unitStat, ...stage) => statDisplayString(PLAYER, RACIAL, delta, unitStat, ...stage);
		const { container } = renderBody({
			stat,
			attribution,
			show,
			bonusStatValue: stat.hasRootStat() ? bonus.getStat(stat.getRootStat()) : bonus.getUnitStat(stat),
			total: show(attribution.final, stat, true, true, true),
		});
		return Object.fromEntries(rows(container).map(([label, value]) => [label!.split('.').at(-1), value]));
	};

	const percentOf = (line: string | undefined) => Number(/(-?[\d.]+)%/.exec(line ?? '0%')![1]);
	const expectSum = (lines: Record<string, string | null>) =>
		expect(
			['base', 'gear', 'talents', 'buffs', 'consumes', 'debuffs', 'bonus'].reduce((sum, key) => sum + percentOf(lines[key] ?? undefined), 0),
		).toBeCloseTo(percentOf(lines.total!), 1);

	// What 20 of each rating adds to the gear stage for a Protection Paladin in the back end.
	it.each([
		['melee hit', Stat.StatMeleeHitRating, PseudoStat.PseudoStatMeleeHitPercent, 1.2683, '1.27%'],
		['ranged hit', Stat.StatMeleeHitRating, PseudoStat.PseudoStatRangedHitPercent, 1.2683, '1.27%'],
		['spell hit', Stat.StatSpellHitRating, PseudoStat.PseudoStatSpellHitPercent, 1.58537, '1.59%'],
		['melee crit', Stat.StatMeleeCritRating, PseudoStat.PseudoStatMeleeCritPercent, 0.90593, '0.91%'],
		['ranged crit', Stat.StatMeleeCritRating, PseudoStat.PseudoStatRangedCritPercent, 0.90593, '0.91%'],
		['spell crit', Stat.StatSpellCritRating, PseudoStat.PseudoStatSpellCritPercent, 0.90593, '0.91%'],
		['melee haste', Stat.StatMeleeHasteRating, PseudoStat.PseudoStatMeleeHastePercent, 1.2683, '1.27%'],
		['ranged haste', Stat.StatMeleeHasteRating, PseudoStat.PseudoStatRangedHastePercent, 1.2683, '1.27%'],
		['spell haste', Stat.StatSpellHasteRating, PseudoStat.PseudoStatSpellHastePercent, 1.2683, '1.27%'],
		['dodge', Stat.StatDodgeRating, PseudoStat.PseudoStatDodgePercent, 1.05691, '1.06%'],
		['parry', Stat.StatParryRating, PseudoStat.PseudoStatParryPercent, 0.84553, '0.85%'],
		['block', Stat.StatBlockRating, PseudoStat.PseudoStatBlockPercent, 2.53659, '2.54%'],
	])('moves the percent of a %s rating bonus from Gear to Bonus', (_name, rating, percent, added, shown) => {
		const lines = linesOf(UnitStat.fromPseudoStat(percent), {
			gear: new Stats().withStat(rating, 50).withPseudoStat(percent, 3),
			inGear: new Stats().withStat(rating, 20).withPseudoStat(percent, added),
			bonus: new Stats().withStat(rating, 20),
		});
		expect(lines).toMatchObject({ gear: '50 (3.00%)', bonus: `20 (${shown})` });
		expectSum(lines);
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
		const worn = new Stats().withStat(Stat.StatMeleeHitRating, 33).withPseudoStat(MELEE_HIT, hitPercent(33));
		const off = new Stats().withStat(Stat.StatMeleeHitRating, -33);
		const cancelled = linesOf(UnitStat.fromPseudoStat(MELEE_HIT), { gear: worn, inGear: off.withPseudoStat(MELEE_HIT, -hitPercent(33)), bonus: off });
		expect(cancelled).toMatchObject({ gear: '33 (2.09%)', bonus: '-33 (-2.09%)', total: '0.00%' });

		const base = new Stats().withPseudoStat(MELEE_HIT, 6.3);
		const alone = linesOf(UnitStat.fromPseudoStat(MELEE_HIT), { base, gear: base, inGear: off.withPseudoStat(MELEE_HIT, -hitPercent(33)), bonus: off });
		expect(alone.gear).toBe('0.00%');
	});

	it('gives a bonus no percent on a block row the back end holds at zero without a shield', () => {
		const bonus = new Stats().withStat(Stat.StatBlockRating, 20);
		const lines = linesOf(UnitStat.fromPseudoStat(PseudoStat.PseudoStatBlockPercent), { gear: new Stats(), inGear: bonus, bonus });
		expect(lines).toMatchObject({ gear: '0.00%', bonus: '20 (0.00%)', total: '20 (0.00%)' });
	});
});
