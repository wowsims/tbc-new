import '@i18n/config';

import { ActionId } from '@sim/proto/action_id';
import { FakeSource } from '@testing/inputs';
import { filled } from '@testing/sim/hooks';
import { deferFill } from '@testing/sim/hooks';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest';

import { ConnectedIconPicker } from './ConnectedIconPicker';
import type { IconPickerConfig } from './types';

const buffId = filled(ActionId.fromSpellId(1), 'Buff', 'buff.jpg');

class Settings extends FakeSource<number | boolean> {
	visible = true;
	enabled = true;
	setVisible(next: boolean) {
		this.visible = next;
		this.notify();
	}
}

const configFor = (extra: Partial<IconPickerConfig<Settings, number | boolean>> = {}): IconPickerConfig<Settings, number | boolean> => ({
	id: 'buff-icon',
	actionId: buffId,
	states: 2,
	storeSubscribe: settings => settings.subscribe,
	getValue: settings => settings.value,
	setValue: (settings, value) => settings.set(value),
	...extra,
});

const mainAnchor = () => screen.getByTestId('icon-picker-root');

afterEach(() => vi.restoreAllMocks());

beforeEach(() => {
	vi.spyOn(ActionId.prototype, 'fill').mockImplementation(async function (this: ActionId) {
		return this;
	});
});

describe('ConnectedIconPicker', () => {
	it('draws a blank improved badge, never the counter, while the improved icon loads', async () => {
		const { resolvers } = deferFill();
		const loadingId = ActionId.fromSpellId(2);
		render(<ConnectedIconPicker modObject={new Settings(2)} config={configFor({ states: 4, improvedId: loadingId })} />);
		expect(mainAnchor().textContent).toBe('');
		expect(screen.getByTestId('icon-input-improved1').style.backgroundImage).not.toContain('improved.jpg');

		await act(async () => resolvers[0](filled(loadingId, 'Improved Buff', 'improved.jpg')));
		expect(mainAnchor().textContent).toBe('');
		expect(screen.getByTestId('icon-input-improved1').style.backgroundImage).toContain('improved.jpg');
	});

	it('reads the source as a number and follows it', () => {
		const settings = new Settings(true);
		render(<ConnectedIconPicker modObject={settings} config={configFor()} />);
		expect(mainAnchor().hasAttribute('data-active')).toBe(true);

		act(() => settings.set(false));
		expect(mainAnchor().hasAttribute('data-active')).toBe(false);
	});

	it('writes a boolean, not a number, back to the source at states 2', () => {
		const settings = new Settings(false);
		const setValue = vi.fn((s: Settings, v: number | boolean) => s.set(v));
		render(<ConnectedIconPicker modObject={settings} config={configFor({ setValue })} />);
		fireEvent.click(mainAnchor());
		expect(setValue).toHaveBeenCalledWith(settings, true);
	});

	it('writes a number back to the source above states 2', () => {
		const settings = new Settings(1);
		render(<ConnectedIconPicker modObject={settings} config={configFor({ states: 3 })} />);
		fireEvent.click(mainAnchor());
		expect(settings.value).toBe(2);
	});

	it('disables the picker on enableWhen', () => {
		const settings = new Settings(1);
		render(<ConnectedIconPicker modObject={settings} config={configFor({ states: 3, enableWhen: s => s.enabled })} />);
		expect(screen.getByTestId('icon-picker-root').hasAttribute('data-disabled')).toBe(false);

		act(() => {
			settings.enabled = false;
			settings.notify();
		});
		expect(screen.getByTestId('icon-picker-root').hasAttribute('data-disabled')).toBe(true);
	});

	it('restores the normalised value, so a numeric source is written back as a boolean at states 2', () => {
		const settings = new Settings(1);
		const setValue = vi.fn((s: Settings, v: number | boolean) => s.set(v));
		render(<ConnectedIconPicker modObject={settings} config={configFor({ setValue, showWhen: s => s.visible })} />);

		act(() => settings.setVisible(false));
		expect(setValue).toHaveBeenLastCalledWith(settings, false);

		act(() => settings.setVisible(true));
		expect(setValue).toHaveBeenLastCalledWith(settings, true);
	});
});

describe('IconPickerConfig', () => {
	type WithoutBinding = Omit<IconPickerConfig<Settings, number>, 'storeSubscribe' | 'storeField'>;
	type FieldOnly = WithoutBinding & { storeField: 'player:*' };

	it('will not accept a config that names neither a store subscription nor a store field', () => {
		expectTypeOf<WithoutBinding>().not.toExtend<IconPickerConfig<Settings, number>>();
		expectTypeOf<FieldOnly>().toExtend<IconPickerConfig<Settings, number>>();
	});
});
