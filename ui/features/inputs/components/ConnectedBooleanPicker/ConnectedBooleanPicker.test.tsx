import { FakeSource } from '@testing/inputs';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ConnectedBooleanPicker } from './ConnectedBooleanPicker';
import type { BooleanPickerConfig } from './types';

type Settings = FakeSource<boolean>;

const configFor = (extra: Partial<BooleanPickerConfig<Settings>> = {}): BooleanPickerConfig<Settings> => ({
	id: 'use-item-swap',
	label: 'Enable Item Swap',
	storeSubscribe: settings => settings.subscribe,
	getValue: settings => settings.value,
	setValue: (settings, value) => settings.set(value),
	...extra,
});

const checkbox = () => screen.getByRole('checkbox') as HTMLButtonElement;
const isChecked = (el: HTMLElement) => el.getAttribute('aria-checked') === 'true';

describe('ConnectedBooleanPicker', () => {
	it('shows the source value and writes back through setValue', () => {
		const settings = new FakeSource(true);
		render(<ConnectedBooleanPicker modObject={settings} config={configFor()} />);
		expect(isChecked(checkbox())).toBe(true);

		fireEvent.click(checkbox());
		expect(settings.value).toBe(false);
		expect(isChecked(checkbox())).toBe(false);
	});

	it('subscribes once and unsubscribes on unmount', () => {
		const settings = new FakeSource(false);
		const { unmount } = render(<ConnectedBooleanPicker modObject={settings} config={configFor()} />);
		expect(settings.listenerCount).toBe(1);
		unmount();
		expect(settings.listenerCount).toBe(0);
	});

	it('shows a change from outside at once', () => {
		const settings = new FakeSource(false);
		render(<ConnectedBooleanPicker modObject={settings} config={configFor()} />);
		act(() => settings.set(true));
		expect(isChecked(checkbox())).toBe(true);
	});

	it('draws nothing while hidden, and comes back with the source value', () => {
		const settings = new FakeSource(true);
		let visible = true;
		render(<ConnectedBooleanPicker modObject={settings} config={configFor({ showWhen: () => visible })} />);

		visible = false;
		act(() => settings.notify());
		expect(screen.queryByText('Enable Item Swap')).toBeNull();
		expect(settings.value).toBe(true);

		visible = true;
		act(() => settings.notify());
		expect(isChecked(checkbox())).toBe(true);
	});

	it('takes no click while enableWhen says no, and marks its root', () => {
		const settings = new FakeSource(false);
		render(<ConnectedBooleanPicker modObject={settings} config={configFor({ enableWhen: () => false })} />);
		expect(checkbox().getAttribute('aria-disabled')).toBe('true');
		expect(screen.getByTestId('boolean-picker-root').hasAttribute('data-disabled')).toBe(true);

		fireEvent.click(checkbox());
		expect(settings.value).toBe(false);
	});

	it('describes the checkbox and opens the label tooltip', async () => {
		render(
			<ConnectedBooleanPicker modObject={new FakeSource(false)} config={configFor({ description: 'Swaps mid-fight', labelTooltip: 'At <b>20%</b>' })} />,
		);
		expect(document.getElementById(checkbox().getAttribute('aria-describedby')!)!.textContent).toBe('Swaps mid-fight');

		fireEvent.mouseEnter(screen.getByText('Enable Item Swap'));
		expect((await screen.findByRole('tooltip')).textContent).toBe('At 20%');
	});
});
