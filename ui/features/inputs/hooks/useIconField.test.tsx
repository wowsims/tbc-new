import { ActionId } from '@sim/proto/action_id';
import { FakeSource } from '@testing/inputs';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, expectTypeOf, it } from 'vitest';

import type { IconPickerConfig } from '../configs';
import { useIconField } from './useIconField';

class Settings extends FakeSource<number | boolean> {
	visible = true;
	setVisible(next: boolean) {
		this.visible = next;
		this.notify();
	}
}

const configFor = (states: number): IconPickerConfig<Settings, number | boolean> => ({
	actionId: ActionId.fromSpellId(1),
	states,
	storeSubscribe: settings => settings.subscribe,
	getValue: settings => settings.value,
	setValue: (settings, value) => settings.set(value),
	showWhen: settings => settings.visible,
});

describe('useIconField', () => {
	it.each([
		[2, true],
		[3, 1],
	])('writes a level of an input with %i states as %j', (states, stored) => {
		const settings = new Settings(0);
		const { result } = renderHook(() => useIconField(settings, configFor(states)));
		act(() => result.current.set(1));
		expect(settings.value).toBe(stored);
		expect(result.current.level).toBe(1);
	});

	it('zeroes a hidden on/off input and gives it back as a boolean, a stored number too', () => {
		const settings = new Settings(1);
		renderHook(() => useIconField(settings, configFor(2)));

		act(() => settings.setVisible(false));
		expect(settings.value).toBe(false);
		act(() => settings.setVisible(true));
		expect(settings.value).toBe(true);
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
