import { Class, ConsumableType, PseudoStat, Stat } from '@generated/proto/common';
import { Consumable } from '@generated/proto/db';
import { DatabaseFilters } from '@generated/proto/ui';
import i18n from '@i18n/config';
import { UnitStat } from '@sim/proto/stats';
import { createSimStore, patchSlice, type SimStore } from '@sim/state/sim_store';
import { renderWithHost } from '@testing/react';
import { act, fireEvent, screen } from '@testing-library/react';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import english from '../../../../../assets/locales/en/translation.json';

const agility = Object.assign(new Array<number>(42).fill(0), { [Stat.StatAgility]: 35 });
const expertise = Object.assign(new Array<number>(42).fill(0), { [Stat.StatExpertiseRating]: 20 });
const CONSUMABLES = [
	Consumable.create({ id: 22831, name: 'Elixir of Major Agility', type: ConsumableType.ConsumableTypeBattleElixir, lvl: 60, stats: agility }),
	Consumable.create({ id: 990002, name: 'Elixir of Expertise', type: ConsumableType.ConsumableTypeBattleElixir, lvl: 60, stats: expertise }),
];

vi.mock('@sim/proto/database', () => ({ Database: { getSync: () => ({ getConsumables: () => CONSUMABLES, getSpellEffect: () => undefined }) } }));

const { ConsumesFilters } = await import('./ConsumesFilters');

let store: SimStore;
let sim: {
	store: SimStore;
	getFilters: () => DatabaseFilters;
	setFilters: (filters: DatabaseFilters) => void;
	getMinConsumableLvl: (type: ConsumableType) => number;
};

const player = {
	getClass: () => Class.ClassWarrior,
	getSpecConfig: () => ({
		epStats: [Stat.StatStrength, Stat.StatAttackPower, Stat.StatExpertiseRating],
		displayStats: UnitStat.createDisplayStatArray([], [PseudoStat.PseudoStatMeleeHitPercent]),
	}),
};

const open = () => {
	renderWithHost(<ConsumesFilters />, { sim, player, getStorageKey: (keyPart: string) => `test${keyPart}` });
	fireEvent.click(screen.getByTestId('consumes-filters-button'));
};

const checkbox = (stat: Stat) => screen.getByRole('checkbox', { name: UnitStat.fromStat(stat).getShortName(Class.ClassWarrior) });
const showTab = (labelKey: string) => fireEvent.click(screen.getByRole('tab', { name: i18n.t(labelKey) }));
const shownInSlot = () => sim.getFilters().statFilters?.consumables?.stats.map(stat => UnitStat.fromProto(stat).getKey());

beforeEach(() => {
	store = createSimStore();
	sim = {
		store,
		getFilters: () => DatabaseFilters.clone(store.getState().sim.filters),
		setFilters: filters => patchSlice(store, 'sim', { filters: DatabaseFilters.clone(filters) }),
		getMinConsumableLvl: type => store.getState().sim.filters.minConsumableLvl[type] ?? 0,
	};
});

describe('ConsumesFilters', () => {
	beforeAll(() => {
		i18n.addResourceBundle('en', 'translation', english, true, true);
	});
	afterAll(() => {
		i18n.removeResourceBundle('en', 'translation');
	});

	it('checks the spec stats and a stat only a consumable grants unchecked', () => {
		open();

		expect(checkbox(Stat.StatStrength).getAttribute('aria-checked')).toBe('true');
		expect(checkbox(Stat.StatAgility).getAttribute('aria-checked')).toBe('false');
	});

	it('writes a toggle to the consumables slot and leaves the levels alone', () => {
		sim.setFilters(DatabaseFilters.create({ minConsumableLvl: { [ConsumableType.ConsumableTypeBattleElixir]: 50 } }));
		open();

		fireEvent.click(checkbox(Stat.StatAgility));

		expect(shownInSlot()).toContain('StatAgility');
		expect(sim.getFilters().minConsumableLvl).toEqual({ [ConsumableType.ConsumableTypeBattleElixir]: 50 });
	});

	it('marks the trigger customised while the stats or a minimum level differ from the defaults', () => {
		const customised = () => screen.getByTestId('consumes-filters-button').hasAttribute('data-customised');
		open();
		expect(customised()).toBe(false);

		fireEvent.click(checkbox(Stat.StatAgility));
		expect(customised()).toBe(true);
		fireEvent.click(screen.getByTestId('consumes-filters-stats-reset'));
		expect(customised()).toBe(false);

		act(() => sim.setFilters(DatabaseFilters.create({ minConsumableLvl: { [ConsumableType.ConsumableTypeBattleElixir]: 50 } })));
		expect(customised()).toBe(true);
	});

	it('resets the stats and the levels apart', () => {
		sim.setFilters(DatabaseFilters.create({ minConsumableLvl: { [ConsumableType.ConsumableTypeBattleElixir]: 50 } }));
		open();
		fireEvent.click(checkbox(Stat.StatAgility));

		showTab('settings_tab.consumables.filters.min_lvl');
		fireEvent.click(screen.getByTestId('consumes-filters-reset'));
		expect(sim.getFilters().minConsumableLvl).toEqual({});
		expect(shownInSlot()).toContain('StatAgility');

		showTab('stat_filters.title');
		fireEvent.click(screen.getByTestId('consumes-filters-stats-reset'));
		expect(shownInSlot()).toBeUndefined();
	});

	it('shows all food on a switch beside the levels', () => {
		open();
		showTab('settings_tab.consumables.filters.min_lvl');
		fireEvent.click(screen.getByRole('checkbox', { name: i18n.t('settings_tab.consumables.filters.show_all_food') }));
		expect(sim.getFilters().showAllFood).toBe(true);
	});
});
