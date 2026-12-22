import { BulkStatConstraint, BulkStatConstraintOp } from '@generated/proto/api';
import { Class, PseudoStat, Stat } from '@generated/proto/common';
import i18n from '@i18n/config';
import { SimHostProvider } from '@sim/context/SimHostContext';
import type { Player } from '@sim/player/player';
import { UnitStat } from '@sim/proto/stats';
import { bulkState, seedBulkSettings } from '@sim/settings/bulk_settings';
import { createSimStore } from '@sim/state/sim_store';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import englishTranslations from '../../../../../assets/locales/en/translation.json';
import { setBulkStatConstraints } from '../../model/gear/settings';
import { SELECTABLE_STATS } from '../../model/gear/stat_constraint_options';
import { BulkStatConstraints } from './BulkStatConstraints';

const STORE_KEY = 5;

const mount = () => {
	const store = createSimStore();
	const player = { sim: { store }, storeKey: STORE_KEY, getClass: () => Class.ClassWarrior } as unknown as Player<any>;
	seedBulkSettings(player);
	const host = { player, sim: player.sim } as never;
	const { container, getByTestId } = render(
		<SimHostProvider host={host}>
			<BulkStatConstraints />
		</SimHostProvider>,
	);
	const rows = () => Array.from(container.querySelectorAll('[data-testid="bulk-stat-constraints-row"]'));
	const controls = (row: Element) => ({
		stat: row.querySelectorAll<HTMLElement>('[role="combobox"]')[0],
		op: row.querySelectorAll<HTMLElement>('[role="combobox"]')[1],
		value: row.querySelector<HTMLInputElement>('input[type="number"]')!,
		remove: row.querySelector<HTMLElement>(`[aria-label="${i18n.t('bulk_tab.settings.stat_constraints.remove')}"]`)!,
	});
	return { player, rows, controls, add: () => fireEvent.click(getByTestId('bulk-stat-constraints-add')) };
};

/** Opens a dropdown and picks the option that reads `name`. */
const choose = async (trigger: HTMLElement, name: string) => {
	await userEvent.click(trigger);
	await userEvent.click(screen.getByRole('option', { name }));
};

const optionLabels = async (trigger: HTMLElement) => {
	await userEvent.click(trigger);
	return screen.getAllByRole('option').map(option => option.textContent);
};

const statLabel = (stat: Stat) => UnitStat.fromStat(stat).getShortName(Class.ClassWarrior);
const operator = (key: string) => i18n.t(`rotation_tab.apl.operators.${key}`);

const settingsVersion = (player: Player<any>) => bulkState(player).v.settings;

describe('BulkStatConstraints', () => {
	it('names the operator and the value of a row', () => {
		const { rows, controls, add } = mount();
		add();

		expect(screen.getByRole('combobox', { name: i18n.t('bulk_tab.settings.stat_constraints.operator') })).toBe(controls(rows()[0]).op);
		expect(screen.getByRole('spinbutton', { name: i18n.t('bulk_tab.settings.stat_constraints.value') })).toBe(controls(rows()[0]).value);
	});

	it('adds a row, edits each of its three controls, and removes it', async () => {
		const { player, rows, controls, add } = mount();
		expect(rows()).toHaveLength(0);

		add();
		expect(rows()).toHaveLength(1);

		await choose(controls(rows()[0]).stat, statLabel(Stat.StatFireResistance));
		await choose(controls(rows()[0]).op, operator('greater_than'));
		fireEvent.change(controls(rows()[0]).value, { target: { value: '175' } });

		expect(bulkState(player).statConstraints).toEqual([
			BulkStatConstraint.create({
				unitStat: { oneofKind: 'stat', stat: Stat.StatFireResistance },
				op: BulkStatConstraintOp.BulkStatConstraintOpGreaterThan,
				value: 175,
			}),
		]);

		fireEvent.click(controls(rows()[0]).remove);
		expect(rows()).toHaveLength(0);
		expect(bulkState(player).statConstraints).toEqual([]);
	});

	// Labels come from the translated stat names the rest of the UI uses, not a table of our own.
	it('explains a Defense constraint when it is selected', async () => {
		const { rows, controls, add } = mount();
		add();

		await choose(controls(rows()[0]).stat, UnitStat.fromStat(Stat.StatDefenseRating).getFullName(Class.ClassWarrior));

		const hint = i18n.t('bulk_tab.settings.stat_constraints.defense_hint');
		const stat = controls(rows()[0]).stat;
		expect(stat.closest<HTMLElement>('[title]')!.title).toBe(hint);
		expect(document.getElementById(stat.getAttribute('aria-describedby')!)!.textContent).toBe(hint);
	});

	// Operators read as the rotation editor's comparisons do, from the same translations.
	it("labels the operators with the rotation editor's comparison labels", async () => {
		const { rows, controls, add } = mount();
		add();

		expect(await optionLabels(controls(rows()[0]).op)).toEqual(['greater_than', 'greater_than_or_equal', 'less_than_or_equal', 'less_than'].map(operator));
	});

	it('offers crit reduction, a pseudo stat, and stores it as one', async () => {
		const { player, rows, controls, add } = mount();
		add();

		await choose(controls(rows()[0]).stat, UnitStat.fromPseudoStat(PseudoStat.PseudoStatReducedCritTakenPercent).getShortName(Class.ClassWarrior));

		expect(bulkState(player).statConstraints[0].unitStat).toEqual({
			oneofKind: 'pseudoStat',
			pseudoStat: PseudoStat.PseudoStatReducedCritTakenPercent,
		});
	});

	it('commits the value as it is typed, so nothing is left to commit on blur', () => {
		const { player, rows, controls, add } = mount();
		add();

		fireEvent.change(controls(rows()[0]).value, { target: { value: '5.6' } });
		const afterTyping = settingsVersion(player);
		fireEvent.blur(controls(rows()[0]).value);

		expect(bulkState(player).statConstraints[0].value).toBe(5.6);
		expect(settingsVersion(player)).toBe(afterTyping);
	});

	// A number field reports an empty value while it is cleared and while it holds only "-", so an
	// empty value is a draft, not a zero: the field keeps it and the stored value is left alone.
	it('can be cleared to type a new threshold, and reverts if left empty', () => {
		const { player, rows, controls, add } = mount();
		add();
		fireEvent.change(controls(rows()[0]).value, { target: { value: '175' } });

		fireEvent.change(controls(rows()[0]).value, { target: { value: '' } });
		expect(controls(rows()[0]).value.value).toBe('');
		expect(bulkState(player).statConstraints[0].value).toBe(175);

		fireEvent.change(controls(rows()[0]).value, { target: { value: '180' } });
		expect(bulkState(player).statConstraints[0].value).toBe(180);

		fireEvent.change(controls(rows()[0]).value, { target: { value: '' } });
		fireEvent.blur(controls(rows()[0]).value);
		expect(controls(rows()[0]).value.value).toBe('180');
		expect(bulkState(player).statConstraints[0].value).toBe(180);
	});

	it('takes a negative threshold', () => {
		const { player, rows, controls, add } = mount();
		add();

		fireEvent.change(controls(rows()[0]).value, { target: { value: '-5' } });

		expect(bulkState(player).statConstraints[0].value).toBe(-5);
		expect(controls(rows()[0]).value.value).toBe('-5');
	});

	// A row's field follows its constraint when the rows change under it.
	it('shows the right value after an earlier row is removed', () => {
		const { rows, controls, add } = mount();
		add();
		add();
		fireEvent.change(controls(rows()[0]).value, { target: { value: '10' } });
		fireEvent.change(controls(rows()[1]).value, { target: { value: '20' } });

		fireEvent.click(controls(rows()[0]).remove);

		expect(rows()).toHaveLength(1);
		expect(controls(rows()[0]).value.value).toBe('20');
	});

	// Every settings emit refreshes the combination count, which disables Simulate while it loads.
	it('does not emit a settings change when nothing changed', () => {
		const { player, add } = mount();
		add();
		const before = settingsVersion(player);

		setBulkStatConstraints(
			player,
			bulkState(player).statConstraints.map(constraint => BulkStatConstraint.clone(constraint)),
		);

		expect(settingsVersion(player)).toBe(before);
	});
});

// With the real English names, where a short name and a full name actually differ.
describe('BulkStatConstraints labels', () => {
	beforeAll(() => {
		i18n.addResourceBundle('en', 'translation', englishTranslations, true, true);
	});
	afterAll(() => {
		i18n.removeResourceBundle('en', 'translation');
	});

	it('labels every stat with its shared short name, and Defense as a rating', async () => {
		const { rows, controls, add } = mount();
		add();

		const labels = await optionLabels(controls(rows()[0]).stat);
		expect(labels).toEqual(
			SELECTABLE_STATS.map(unitStat =>
				// The stats panel shows Defense as "rating (skill)", so the short name "Defense" would not
				// say which of the two numbers the constraint compares.
				unitStat.equalsStat(Stat.StatDefenseRating) ? unitStat.getFullName(Class.ClassWarrior) : unitStat.getShortName(Class.ClassWarrior),
			),
		);
		expect(labels).toContain('Defense Rating');
		expect(labels).toContain('Fire Resistance');
	});
});
