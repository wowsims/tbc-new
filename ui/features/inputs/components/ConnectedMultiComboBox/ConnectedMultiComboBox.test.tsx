import { FakeSource } from '@testing/inputs';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ConnectedMultiComboBox } from './ConnectedMultiComboBox';
import type { MultiComboBoxConfig } from './types';

type Settings = FakeSource<Array<number>>;

const configFor = (extra: Partial<MultiComboBoxConfig<Settings>> = {}): MultiComboBoxConfig<Settings> => ({
	id: 'fruit',
	label: 'Fruit',
	removeLabel: 'Remove',
	values: [
		{ name: 'Apple', value: 1 },
		{ name: 'Banana', value: 2 },
		{ name: 'Cherry', value: 3 },
	],
	storeSubscribe: settings => settings.subscribe,
	getValue: settings => settings.value,
	setValue: (settings, value) => settings.set(value),
	...extra,
});

const chips = () => screen.queryAllByTestId('multi-combo-box-chip').map(chip => chip.textContent);

describe('ConnectedMultiComboBox', () => {
	it('shows the source picks, writes a removal back and follows a change from outside', () => {
		const settings = new FakeSource([1, 3]);
		render(<ConnectedMultiComboBox modObject={settings} config={configFor()} />);
		expect(chips()).toEqual(['Apple', 'Cherry']);

		fireEvent.click(screen.getAllByRole('button', { name: 'Remove' })[0]);
		expect(settings.value).toEqual([3]);

		act(() => settings.set([2]));
		expect(chips()).toEqual(['Banana']);
	});

	it('writes a pick back beside the ones already there', () => {
		const settings = new FakeSource([1]);
		render(<ConnectedMultiComboBox modObject={settings} config={configFor()} />);

		fireEvent.click(screen.getByTestId('multi-combo-box-trigger'));
		fireEvent.click(screen.getByRole('option', { name: 'Cherry' }));
		expect(settings.value).toEqual([1, 3]);
		expect(chips()).toEqual(['Apple', 'Cherry']);
	});

	it('draws nothing while hidden, and keeps the picks in view but not removable while disabled', () => {
		const settings = new FakeSource([1]);
		let visible = false;
		render(<ConnectedMultiComboBox modObject={settings} config={configFor({ showWhen: () => visible, enableWhen: () => false })} />);
		expect(screen.queryByText('Fruit')).toBeNull();

		visible = true;
		act(() => settings.notify());
		expect(chips()).toEqual(['Apple']);
		expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull();
	});
});
