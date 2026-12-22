import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ConnectedChoiceField } from './ConnectedChoiceField';

// Base UI opens and picks on the whole press, not on a bare click.
const click = async (element: Element) => {
	await act(async () => {
		fireEvent.pointerDown(element, { button: 0, pointerType: 'mouse' });
		fireEvent.mouseDown(element, { button: 0 });
	});
	await act(async () => {
		fireEvent.pointerUp(element, { button: 0, pointerType: 'mouse' });
		fireEvent.mouseUp(element, { button: 0 });
		fireEvent.click(element);
	});
};

const values = [
	{ name: 'Passive', value: 0 },
	{ name: 'Aggressive', value: 1 },
];

describe('ConnectedChoiceField', () => {
	it('offers the config values, shows the source value and writes a pick back', async () => {
		let stored = 1;
		const listeners = new Set<() => void>();
		const setValue = vi.fn((_source: object, value: number) => {
			stored = value;
			listeners.forEach(listener => listener());
		});
		render(
			<ConnectedChoiceField
				modObject={{}}
				config={{
					id: 'pet-mode',
					values,
					storeSubscribe: () => (onChange: () => void) => {
						listeners.add(onChange);
						return () => listeners.delete(onChange);
					},
					getValue: () => stored,
					setValue,
				}}
			/>,
		);
		const trigger = () => screen.getByRole('combobox');
		expect(trigger().textContent).toBe('Aggressive');

		await click(trigger());
		expect(screen.getAllByRole('option').map(option => option.textContent)).toEqual(['Passive', 'Aggressive']);
		await click(screen.getByRole('option', { name: 'Passive' }));

		expect(setValue).toHaveBeenCalledWith({}, 0);
		expect(trigger().textContent).toBe('Passive');
	});
});
