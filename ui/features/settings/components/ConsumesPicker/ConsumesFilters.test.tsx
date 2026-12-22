import { Class, ConsumableType, PseudoStat, Stat } from '@generated/proto/common';
import { Consumable } from '@generated/proto/db';
import { DatabaseFilters } from '@generated/proto/ui';
import { UnitStat } from '@sim/proto/stats';
import { createSimStore, patchSlice, type SimStore } from '@sim/state/sim_store';
import { renderWithHost } from '@testing/react';
import { fireEvent, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ConsumesFilters } from './ConsumesFilters';

const { CONSUMABLES } = vi.hoisted(() => ({ CONSUMABLES: [] as Array<Consumable> }));
CONSUMABLES.push(
	Consumable.create({
		id: 22831,
		name: 'Elixir of Major Agility',
		type: ConsumableType.ConsumableTypeBattleElixir,
		stats: Object.assign(new Array<number>(42).fill(0), { [Stat.StatAgility]: 35 }),
	}),
);

vi.mock('@sim/proto/database', () => ({
	Database: { getSync: () => ({ getConsumablesByType: (type: ConsumableType) => CONSUMABLES.filter(consumable => consumable.type === type) }) },
}));

let sim: { store: SimStore; getFilters: () => DatabaseFilters; setFilters: (filters: DatabaseFilters) => void };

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
const shownInSlot = () => sim.getFilters().statFilters?.consumables?.stats.map(stat => UnitStat.fromProto(stat).getKey());
const customised = () => screen.getByTestId('consumes-filters-button').hasAttribute('data-customised');

beforeEach(() => {
	const store = createSimStore();
	sim = {
		store,
		getFilters: () => DatabaseFilters.clone(store.getState().sim.filters),
		setFilters: filters => patchSlice(store, 'sim', { filters: DatabaseFilters.clone(filters) }),
	};
});

describe('ConsumesFilters', () => {
	it('checks the spec stats and a stat only a consumable grants unchecked', () => {
		open();

		expect(checkbox(Stat.StatStrength).getAttribute('aria-checked')).toBe('true');
		expect(checkbox(Stat.StatAgility).getAttribute('aria-checked')).toBe('false');
	});

	it('writes a toggle to the consumables slot, marks the trigger customised, and resets both', () => {
		open();
		expect(customised()).toBe(false);

		fireEvent.click(checkbox(Stat.StatAgility));
		expect(shownInSlot()).toContain('StatAgility');
		expect(customised()).toBe(true);

		fireEvent.click(screen.getByTestId('consumes-filters-stats-reset'));
		expect(shownInSlot()).toBeUndefined();
		expect(customised()).toBe(false);
	});
});
