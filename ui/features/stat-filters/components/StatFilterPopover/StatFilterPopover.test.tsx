import { Class, PseudoStat, Stat } from '@generated/proto/common';
import i18n from '@i18n/config';
import { UnitStat } from '@sim/proto/stats';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import english from '../../../../../assets/locales/en/translation.json';
import * as pointer from '../../../../shared/pointer';
import { FilterPopover, StatFilterList } from './StatFilterPopover';

const health = UnitStat.fromStat(Stat.StatHealth);
const strength = UnitStat.fromStat(Stat.StatStrength);
const agility = UnitStat.fromStat(Stat.StatAgility);
const meleeHit = UnitStat.fromPseudoStat(PseudoStat.PseudoStatMeleeHitPercent);
const critRating = UnitStat.fromStat(Stat.StatMeleeCritRating);
const mainHandDps = UnitStat.fromPseudoStat(PseudoStat.PseudoStatMainHandDps);
const physicalDamage = UnitStat.fromStat(Stat.StatPhysicalDamage);

const universe = [health, strength, agility, meleeHit, critRating, mainHandDps, physicalDamage];

const EVERY_GROUP = ['primary', 'attributes', 'physical', 'spell', 'defense', 'resistance', 'other'];

const mountList = (props: { shown?: UnitStat[]; universe?: UnitStat[] } = {}) => {
	const onChange = vi.fn();
	render(
		<StatFilterList
			universe={props.universe ?? universe}
			shown={props.shown ?? [strength, meleeHit]}
			customised={false}
			playerClass={Class.ClassWarrior}
			onChange={onChange}
			onReset={() => {}}
			openGroups={EVERY_GROUP}
			onOpenGroupsChange={() => {}}
			idPrefix="test-filter"
		/>,
	);
	return { onChange };
};

const checkbox = (stat: UnitStat) => screen.getByRole('checkbox', { name: stat.getShortName(Class.ClassWarrior) });
const keys = (stats: ReadonlyArray<UnitStat>) => stats.map(stat => stat.getKey());
const group = (key: string) => screen.getByTestId(`test-filter-group-${key}`);
const groupTrigger = (key: string) => screen.getByTestId(`test-filter-group-${key}-trigger`);
const groupTriggers = () => screen.queryAllByTestId(/^test-filter-group-[a-z]+-trigger$/);
const groupTitle = (label: string, shown: number, total: number) => i18n.t('stat_filters.group_count', { group: label, shown, total });
const expectGroupOrder = (key: string, stats: ReadonlyArray<UnitStat>) => {
	const boxes = within(group(key)).getAllByRole('checkbox');
	expect(boxes).toHaveLength(stats.length);
	stats.forEach((stat, index) => expect(boxes[index]).toBe(checkbox(stat)));
};

describe('StatFilterList', () => {
	it('groups the universe under the character stats headings with shown/total counts, Other last and empty groups left out', () => {
		mountList();

		expect(groupTriggers().map(trigger => trigger.textContent)).toEqual([
			groupTitle(i18n.t('stat_filters.groups.primary'), 0, 1),
			groupTitle(i18n.t('sidebar.character_stats.groups.attributes'), 1, 2),
			groupTitle(i18n.t('sidebar.character_stats.groups.physical'), 1, 3),
			groupTitle(i18n.t('stat_filters.groups.other'), 0, 1),
		]);
	});

	// The test setup loads no locale, so every stat reads as its own key. The real names are what collide.
	describe('with the English names', () => {
		beforeAll(() => {
			i18n.addResourceBundle('en', 'translation', english, true, true);
		});
		afterAll(() => {
			i18n.removeResourceBundle('en', 'translation');
		});

		it('lists only the percent where a rating stat and a percent share a short name, and names every stat by its short name', () => {
			const pairs: Array<[Stat, PseudoStat, string]> = [
				[Stat.StatMeleeHitRating, PseudoStat.PseudoStatMeleeHitPercent, 'Melee Hit'],
				[Stat.StatMeleeCritRating, PseudoStat.PseudoStatMeleeCritPercent, 'Melee Crit'],
				[Stat.StatMeleeHasteRating, PseudoStat.PseudoStatMeleeHastePercent, 'Melee Haste'],
				[Stat.StatSpellHitRating, PseudoStat.PseudoStatSpellHitPercent, 'Spell Hit'],
				[Stat.StatSpellCritRating, PseudoStat.PseudoStatSpellCritPercent, 'Spell Crit'],
				[Stat.StatSpellHasteRating, PseudoStat.PseudoStatSpellHastePercent, 'Spell Haste'],
				[Stat.StatDodgeRating, PseudoStat.PseudoStatDodgePercent, 'Dodge'],
				[Stat.StatParryRating, PseudoStat.PseudoStatParryPercent, 'Parry'],
				[Stat.StatBlockRating, PseudoStat.PseudoStatBlockPercent, 'Block'],
			];
			const paired = pairs.flatMap(([rating, percent]) => [UnitStat.fromStat(rating), UnitStat.fromPseudoStat(percent)]);
			mountList({ universe: [UnitStat.fromPseudoStat(PseudoStat.PseudoStatRangedHitPercent), ...paired], shown: [] });

			for (const [, , name] of pairs) {
				expect(screen.getAllByRole('checkbox', { name })).toHaveLength(1);
			}
			expect(screen.queryByRole('checkbox', { name: /Rating|%/ })).toBeNull();
			expect(screen.getByRole('checkbox', { name: 'Ranged Hit' })).toBeTruthy();
			expect(within(group('physical')).getAllByRole('checkbox')).toHaveLength(4);
			expect(within(group('spell')).getAllByRole('checkbox')).toHaveLength(3);
			expect(within(group('defense')).getAllByRole('checkbox')).toHaveLength(3);
		});

		it('keeps the short name of a rating stat whose percent is not in the universe', () => {
			mountList({ universe: [UnitStat.fromStat(Stat.StatDodgeRating)], shown: [] });

			expect(within(group('defense')).getByRole('checkbox', { name: 'Dodge' })).toBeTruthy();
		});

		describe('where a percent row stands for the rating stat it hides', () => {
			const dodgeRating = UnitStat.fromStat(Stat.StatDodgeRating);
			const dodgePercent = UnitStat.fromPseudoStat(PseudoStat.PseudoStatDodgePercent);
			const pair = [dodgeRating, dodgePercent];
			const dodgeRow = () => screen.getByRole('checkbox', { name: 'Dodge' });

			it('reads ticked when only the hidden rating stat is shown, and counts it', () => {
				mountList({ universe: pair, shown: [dodgeRating] });

				expect(groupTrigger('defense').textContent).toBe(groupTitle(i18n.t('sidebar.character_stats.groups.defense'), 1, 1));
				expect(dodgeRow().getAttribute('aria-checked')).toBe('true');
			});

			it('shows the rating stat along with the percent when ticked', () => {
				const { onChange } = mountList({ universe: pair, shown: [] });

				fireEvent.click(dodgeRow());

				expect(keys(onChange.mock.lastCall![0])).toEqual(keys(pair));
			});

			it('hides the rating stat along with the percent when unticked', () => {
				const { onChange } = mountList({ universe: pair, shown: pair });

				fireEvent.click(dodgeRow());

				expect(onChange.mock.lastCall![0]).toEqual([]);
			});
		});
	});

	it("lists each group's stats in the group's own order, whatever the universe order", () => {
		const stat = UnitStat.fromStat;
		const pseudo = UnitStat.fromPseudoStat;
		const defense = [stat(Stat.StatResilienceRating), stat(Stat.StatDodgeRating), stat(Stat.StatParryRating), stat(Stat.StatBlockRating)];
		const spell = [
			stat(Stat.StatSpellDamage),
			stat(Stat.StatHealingPower),
			stat(Stat.StatFireDamage),
			stat(Stat.StatShadowDamage),
			stat(Stat.StatSpellHitRating),
			pseudo(PseudoStat.PseudoStatSchoolHitPercentFire),
			stat(Stat.StatSpellHasteRating),
		];
		const physical = [stat(Stat.StatMeleeHitRating), critRating, stat(Stat.StatExpertiseRating), stat(Stat.StatArmorPenetration), mainHandDps];
		mountList({ universe: [...defense, ...spell, ...physical].reverse() });

		expectGroupOrder('physical', physical);
		expectGroupOrder('spell', spell);
		expectGroupOrder('defense', defense);
	});

	it('puts the off-hand hit, crit and expertise under Physical, each after its melee stat', () => {
		const pseudo = UnitStat.fromPseudoStat;
		const ordered = [
			meleeHit,
			pseudo(PseudoStat.PseudoStatOffHandHitPercent),
			pseudo(PseudoStat.PseudoStatMeleeCritPercent),
			pseudo(PseudoStat.PseudoStatOffHandCritPercent),
			UnitStat.fromStat(Stat.StatExpertiseRating),
			pseudo(PseudoStat.PseudoStatOffHandExpertisePercent),
		];
		mountList({ universe: [...ordered].reverse() });

		expectGroupOrder('physical', ordered);
	});

	it('hands back the whole new list in universe order on a toggle', () => {
		const { onChange } = mountList();

		fireEvent.click(checkbox(critRating));
		expect(keys(onChange.mock.lastCall![0])).toEqual(keys([strength, meleeHit, critRating]));

		fireEvent.click(checkbox(strength));
		expect(keys(onChange.mock.lastCall![0])).toEqual(keys([meleeHit]));
	});

	it('shows every stat on All', () => {
		const { onChange } = mountList();

		fireEvent.click(screen.getByRole('button', { name: i18n.t('stat_filters.all') }));

		expect(keys(onChange.mock.lastCall![0])).toEqual(keys(universe));
	});
});

describe('FilterPopover tooltip', () => {
	const mountPopover = () =>
		render(
			<FilterPopover ariaLabel="Filter the stats" title="Filters" triggerTestId="trigger" testId="popover" customised={false}>
				body
			</FilterPopover>,
		);
	const tooltip = () => screen.queryByRole('tooltip');

	afterEach(() => vi.restoreAllMocks());

	it('leaves while the popover is open, which carries the same title', async () => {
		vi.spyOn(pointer, 'hasHover').mockReturnValue(true);
		mountPopover();
		fireEvent.mouseEnter(screen.getByTestId('trigger'));
		await waitFor(() => expect(tooltip()?.textContent).toBe('Filters'));

		fireEvent.click(screen.getByTestId('trigger'));
		await screen.findByTestId('popover');
		fireEvent.mouseEnter(screen.getByTestId('trigger'));
		await waitFor(() => expect(tooltip()).toBeNull());
	});

	it('is not there without hover, where a tap would open it over the popover', async () => {
		vi.spyOn(pointer, 'hasHover').mockReturnValue(false);
		mountPopover();
		fireEvent.click(screen.getByTestId('trigger'));

		expect(await screen.findByTestId('popover')).toBeTruthy();
		expect(tooltip()).toBeNull();
	});
});
