import { FakeSource } from '@testing/inputs';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ChoiceOption } from '@ui-kit/ChoiceField';
import { describe, expect, it } from 'vitest';

import type { InputConfig } from '../../input';
import { ConnectedChoiceField } from './ConnectedChoiceField';
import type { ChoiceFieldConfig } from './types';

const values = [
	{ name: 'Passive', value: 0, tooltip: 'Do nothing' },
	{ name: 'Aggressive', value: 1, tooltip: 'Attack everything' },
	{ name: 'Defensive', value: 2, tooltip: 'Attack when attacked' },
];

const enumConfig = (extra: Partial<ChoiceFieldConfig<FakeSource<number>>> = {}): ChoiceFieldConfig<FakeSource<number>> => ({
	id: 'pet-mode',
	label: 'Pet Mode',
	values,
	storeSubscribe: settings => settings.subscribe,
	getValue: settings => settings.value,
	setValue: (settings, value) => settings.set(value),
	...extra,
});

const KINDS: Array<ChoiceOption<number>> = [
	{ value: 0, label: 'None' },
	{ value: 1, label: 'Cast' },
	{ value: 2, label: 'Wait' },
];

const trigger = () => screen.getByRole('combobox');
const pick = async (label: string) => {
	await userEvent.click(trigger());
	await userEvent.click(screen.getByRole('option', { name: label }));
};

describe('ConnectedChoiceField', () => {
	describe('an enum config', () => {
		it('offers the config values, shows the source value and writes back a number through setValue', async () => {
			const settings = new FakeSource(1);
			render(<ConnectedChoiceField modObject={settings} config={enumConfig()} />);
			expect(trigger().textContent).toBe('Aggressive');

			await userEvent.click(trigger());
			expect(screen.getAllByRole('option').map(option => [option.textContent, option.getAttribute('data-tooltip-content')])).toEqual([
				['Passive', 'Do nothing'],
				['Aggressive', 'Attack everything'],
				['Defensive', 'Attack when attacked'],
			]);
			await userEvent.click(screen.getByRole('option', { name: 'Defensive' }));

			expect(settings.value).toBe(2);
			expect(trigger().textContent).toBe('Defensive');
		});
	});

	describe('options', () => {
		it('bridges a stored type to the option type through sourceToValue and valueToSource', async () => {
			interface Stored {
				kind: number;
			}
			const settings = new FakeSource<Stored>({ kind: 1 });
			const config: InputConfig<FakeSource<Stored>, Stored, number> & { id: string } = {
				id: 'kind',
				storeSubscribe: target => target.subscribe,
				getValue: target => target.value,
				setValue: (target, value) => target.set(value),
				sourceToValue: stored => stored.kind,
				valueToSource: kind => ({ kind }),
			};
			render(<ConnectedChoiceField modObject={settings} config={config} options={KINDS} />);
			expect(trigger().textContent).toBe('Cast');

			await pick('Wait');
			expect(settings.value).toEqual({ kind: 2 });
		});
	});

	describe('bound to its source', () => {
		it('shows a change from outside at once, and leaves an open list open', async () => {
			const settings = new FakeSource(1);
			render(<ConnectedChoiceField modObject={settings} config={enumConfig()} />);
			await userEvent.click(trigger());

			act(() => settings.set(2));
			expect(trigger().textContent).toBe('Defensive');
			expect(screen.getAllByRole('option')).toHaveLength(3);
		});

		it('shows the first option for a value outside the list, and leaves the source alone', () => {
			const settings = new FakeSource(99);
			render(<ConnectedChoiceField modObject={settings} config={enumConfig()} />);
			expect(trigger().textContent).toBe('Passive');
			expect(settings.value).toBe(99);
		});

		it('draws nothing while hidden, and comes back with the source value', () => {
			const settings = new FakeSource(2);
			let visible = true;
			render(<ConnectedChoiceField modObject={settings} config={enumConfig({ showWhen: () => visible })} />);

			visible = false;
			act(() => settings.notify());
			expect(screen.queryByText('Pet Mode')).toBeNull();

			visible = true;
			act(() => settings.notify());
			expect(trigger().textContent).toBe('Defensive');
			expect(settings.value).toBe(2);
		});

		it('is disabled while enableWhen says no', () => {
			render(<ConnectedChoiceField modObject={new FakeSource(1)} config={enumConfig({ enableWhen: () => false })} testId="pet-mode" />);
			expect((trigger() as HTMLButtonElement).disabled).toBe(true);
			expect(screen.getByTestId('pet-mode').hasAttribute('data-disabled')).toBe(true);
		});

		it('describes the trigger and opens the label tooltip', async () => {
			render(
				<ConnectedChoiceField
					modObject={new FakeSource(1)}
					config={enumConfig({ description: 'Set per fight', labelTooltip: 'What the <b>pet</b> does' })}
				/>,
			);
			expect(document.getElementById(trigger().getAttribute('aria-describedby')!)!.textContent).toBe('Set per fight');

			fireEvent.mouseEnter(screen.getByText('Pet Mode'));
			expect((await screen.findByRole('tooltip')).textContent).toBe('What the pet does');
		});
	});
});
