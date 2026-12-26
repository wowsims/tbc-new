import { ActionId } from '@sim/proto/action_id';
import { FakeSource } from '@testing/inputs';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, expectTypeOf, it, vi } from 'vitest';

import type { IconEnumPickerConfig } from '../configs';
import { useIconEnumField } from './useIconEnumField';

/** Stands in for the player: the armor value, plus the flags the configs read. */
class Options extends FakeSource<number> {
	engineer = true;
	visible = true;
	setEngineer(next: boolean) {
		this.engineer = next;
		this.notify();
	}
	setVisible(next: boolean) {
		this.visible = next;
		this.notify();
	}
}

const FROST = { actionId: ActionId.fromSpellId(7302), value: 1 };
const MOLTEN = { actionId: ActionId.fromSpellId(30482), value: 2, showWhen: (options: Options) => options.engineer };

const mount = (options: Options, extra: Partial<IconEnumPickerConfig<Options, number>> = {}) => {
	const setValue = vi.fn((obj: Options, next: number) => obj.set(next));
	const config: IconEnumPickerConfig<Options, number> = {
		values: [{ value: 0 }, FROST, MOLTEN],
		equals: (a, b) => a === b,
		zeroValue: 0,
		storeSubscribe: obj => obj.subscribe,
		getValue: obj => obj.value,
		setValue,
		showWhen: obj => obj.visible,
		...extra,
	};
	const { result } = renderHook(() => useIconEnumField(options, config));
	return { result, written: () => setValue.mock.calls.map(([, next]) => next) };
};

describe('useIconEnumField', () => {
	it('zeroes the selection when the option holding it is hidden', () => {
		const options = new Options(2);
		mount(options);
		expect(options.value).toBe(2);

		act(() => options.setEngineer(false));
		expect(options.value).toBe(0);
	});

	it('zeroes once when the picker and the option holding the selection hide in the same notification', () => {
		const options = new Options(2);
		const { written } = mount(options);

		act(() => {
			options.visible = false;
			options.engineer = false;
			options.notify();
		});
		expect(written()).toEqual([0]);

		// Back in view with the option still hidden: the put-aside value comes back and is zeroed in the same pass.
		act(() => options.setVisible(true));
		expect(options.value).toBe(0);
		expect(written()).toEqual([0, 2, 0]);
	});

	it('keeps what the source makes of the value it gets back', () => {
		const options = new Options(2);
		mount(options, {
			values: [{ value: 0 }, { ...FROST, showWhen: obj => !obj.engineer }, MOLTEN],
			// As Player.setConsumes turns a weapon stone into the one that fits.
			setValue: (obj, next) => obj.set(next === 2 && !obj.engineer ? 1 : next),
		});

		act(() => options.setVisible(false));
		act(() => {
			options.engineer = false;
			options.setVisible(true);
		});
		expect(options.value).toBe(1);
	});

	it('leaves the value alone across its own showWhen under keepWhenHidden', () => {
		const options = new Options(2);
		const { result, written } = mount(options, { keepWhenHidden: true });

		act(() => options.setVisible(false));
		expect(result.current.hidden).toBe(true);
		act(() => options.setVisible(true));
		expect(result.current.hidden).toBe(false);
		expect(written()).toEqual([]);
	});
});

describe('IconEnumPickerConfig', () => {
	type WithoutBinding = Omit<IconEnumPickerConfig<Options, number>, 'storeSubscribe' | 'storeField'>;
	type FieldOnly = WithoutBinding & { storeField: 'player:*' };

	it('will not accept a config that names neither a store subscription nor a store field', () => {
		expectTypeOf<WithoutBinding>().not.toExtend<IconEnumPickerConfig<Options, number>>();
		expectTypeOf<FieldOnly>().toExtend<IconEnumPickerConfig<Options, number>>();
	});
});
