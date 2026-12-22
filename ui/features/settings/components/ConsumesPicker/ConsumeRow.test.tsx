import type { IconEnumPickerConfig } from '@features/inputs/configs';
import { DatabaseFilters } from '@generated/proto/ui';
import { SimHostProvider } from '@sim/context/SimHostContext';
import { createSimStore, patchKeyed, PLAYER_FIELDS, type PlayerSlice, seedKeyed, type SimStore, zeroVersions } from '@sim/state/sim_store';
import { act, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ConsumeRow } from './ConsumeRow';

const KEY = 2;

/** Stands in for the player: the one flag the configs below ask about, over a store the row can select from. */
class Options {
	engineer = true;
	readonly storeKey = KEY;
	readonly sim: { store: SimStore; raid: { sim: { store: SimStore } } };

	constructor() {
		const store = createSimStore();
		seedKeyed(store, 'players', KEY, { profession1: 0, profession2: 0, v: zeroVersions(PLAYER_FIELDS) } as unknown as PlayerSlice);
		this.sim = { store, raid: { sim: { store } } };
	}

	changeProfession(next: number) {
		patchKeyed(this.sim.store, 'players', KEY, { profession1: next }, ['profession1']);
	}

	changeSomethingElse() {
		patchKeyed(this.sim.store, 'players', KEY, { name: 'Other' }, ['name']);
	}

	changeFilters() {
		this.sim.store.setState(s => ({ sim: { ...s.sim, filters: DatabaseFilters.create({ oneHandedWeapons: true }) } }));
	}
}

// The shape of the engineering explosives: one real option behind a profession check.
const configFor = (shown: (options: Options) => boolean): IconEnumPickerConfig<Options, number> =>
	({
		values: [{ value: 0 }, { actionId: {} as never, value: 1, showWhen: shown }],
		equals: (a: number, b: number) => a === b,
		zeroValue: 0,
		storeSubscribe: () => (() => () => {}) as never,
		getValue: () => 0,
		setValue: () => {},
	}) as IconEnumPickerConfig<Options, number>;

const row = (options: Options, configs: Array<IconEnumPickerConfig<Options, number>>, hidden?: boolean) => {
	render(
		<SimHostProvider host={{ player: options, sim: options.sim } as never}>
			<ConsumeRow name="engineering" configs={configs as never} hidden={hidden}>
				<div className="consumes-engi" />
			</ConsumeRow>
		</SimHostProvider>,
	);
	return screen.getByTestId('consumes-row');
};

const isHidden = (element: Element) => element.hasAttribute('hidden');

describe('ConsumeRow', () => {
	// Unmounting the row instead of hiding it would strand a selection the player can no longer use.
	it('hides the row when every picker in it is hidden, without unmounting it, and shows it again', () => {
		const options = new Options();
		const rowElem = row(options, [configFor(opts => opts.engineer), configFor(opts => opts.engineer)]);
		expect(isHidden(rowElem)).toBe(false);

		options.engineer = false;
		act(() => options.changeProfession(1));
		expect(screen.getByTestId('consumes-row')).toBe(rowElem);
		expect(isHidden(rowElem)).toBe(true);
		expect(document.querySelector('.consumes-engi')).not.toBeNull();

		options.engineer = true;
		act(() => options.changeProfession(2));
		expect(isHidden(rowElem)).toBe(false);
	});

	it('keeps the row shown while any one of its pickers is', () => {
		const options = new Options();
		const element = row(options, [configFor(opts => opts.engineer), configFor(() => true)]);

		options.engineer = false;
		act(() => options.changeProfession(1));
		expect(isHidden(element)).toBe(false);
	});

	it('names the row group with its caption', () => {
		row(new Options(), [configFor(() => true)]);
		expect(screen.getByRole('group', { name: 'settings_tab.consumables.engineering.title' })).toBeTruthy();
	});

	// A gear planner has no encounter, so it hides the drums and pet rows. Their pickers stay mounted all the same.
	it('hides a row the caller hides, whatever its pickers say, without unmounting it', () => {
		const element = row(new Options(), [configFor(() => true)], true);

		expect(isHidden(element)).toBe(true);
		expect(element.querySelector('.consumes-engi')).not.toBeNull();
	});

	it('leaves the row alone on a write to a player field no picker reads', () => {
		const options = new Options();
		const element = row(options, [configFor(opts => opts.engineer)]);

		options.engineer = false;
		act(() => options.changeSomethingElse());
		expect(isHidden(element)).toBe(false);
	});

	it('re-evaluates on a filter change, which moves what the pickers offer', () => {
		const options = new Options();
		const element = row(options, [configFor(opts => opts.engineer)]);

		options.engineer = false;
		act(() => options.changeFilters());
		expect(isHidden(element)).toBe(true);
	});
});
