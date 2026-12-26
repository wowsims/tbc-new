import { ActionId } from '@sim/proto/action_id';
import { describe, expect, it } from 'vitest';

import type { IconEnumPickerConfig } from './configs';
import { iconEnumPickerShown } from './icon_input_values';

const FROST = { actionId: ActionId.fromSpellId(7302), value: 1 };

const configFor = (extra: Partial<IconEnumPickerConfig<object, number>> = {}): IconEnumPickerConfig<object, number> => ({
	values: [{ value: 0 }, FROST],
	equals: (a, b) => a === b,
	zeroValue: 0,
	storeSubscribe: () => () => () => {},
	getValue: () => 0,
	setValue: () => {},
	...extra,
});

// A consumables section hides when every row in it is hidden, and it has only the configs to ask.
describe('iconEnumPickerShown', () => {
	const options = {};

	it('needs a value that carries an actionId', () => {
		expect(
			iconEnumPickerShown(
				configFor({
					values: [
						{ value: 0, text: 'none' },
						{ value: 1, text: 'one' },
					],
				}),
				options,
			),
		).toBe(false);
		expect(iconEnumPickerShown(configFor(), options)).toBe(true);
	});

	it('ignores an actionId value that is itself hidden', () => {
		const hiddenOption = configFor({ values: [{ value: 0 }, { ...FROST, showWhen: () => false }] });
		expect(iconEnumPickerShown(hiddenOption, options)).toBe(false);
	});

	it('honours the config’s own showWhen as well', () => {
		expect(iconEnumPickerShown(configFor({ showWhen: () => false }), options)).toBe(false);
		expect(iconEnumPickerShown(configFor({ showWhen: () => true }), options)).toBe(true);
	});
});
