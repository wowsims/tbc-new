import { ActionId } from '@sim/proto/action_id';
import { FakeSource } from '@testing/inputs';
import { filled } from '@testing/sim/hooks';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest';

import type { IconEnumPickerConfig } from '../../icon_enum_picker_config';
import { iconEnumPickerShown } from '../../icon_input_values';
import { ConnectedIconEnumPicker } from './ConnectedIconEnumPicker';

const frostId = filled(ActionId.fromSpellId(7302), 'Frost Armor', 'frost.jpg');
const moltenId = filled(ActionId.fromSpellId(30482), 'Molten Armor', 'molten.jpg');

/** Stands in for the player: the armor value, plus the flags the configs read. */
class Options extends FakeSource<number> {
	engineer = true;
	visible = true;
	enabled = true;
	columns = 2;
	constructor() {
		super(0);
	}
	override set(next: number) {
		// The real facades drop equal writes (`Player.setConsumes` returns early), so the guard mirrors that here.
		if (this.value === next) return;
		super.set(next);
	}
	setEngineer(next: boolean) {
		this.engineer = next;
		this.notify();
	}
	setVisible(next: boolean) {
		this.visible = next;
		this.notify();
	}
}

const configFor = (extra: Partial<IconEnumPickerConfig<Options, number>> = {}): IconEnumPickerConfig<Options, number> => ({
	values: [
		{ value: 0, tooltip: 'No Armor' },
		{ actionId: frostId, value: 1 },
		{ actionId: moltenId, value: 2, tooltip: 'Molten' },
	],
	equals: (a, b) => a === b,
	zeroValue: 0,
	storeSubscribe: options => options.subscribe,
	getValue: options => options.value,
	setValue: (options, next) => options.set(next),
	...extra,
});

const withEngineerOnly = () =>
	configFor({ values: [{ value: 0 }, { actionId: frostId, value: 1 }, { actionId: moltenId, value: 2, showWhen: (obj: Options) => obj.engineer }] });

const mount = (options: Options, config: IconEnumPickerConfig<Options, number> = configFor()) =>
	render(<ConnectedIconEnumPicker modObject={options} config={config} />);

const root = () => screen.queryByTestId('icon-enum-picker-root');
const button = () => root() as HTMLAnchorElement;
const menu = () => screen.queryByTestId('icon-enum-picker-menu') as HTMLUListElement | null;
const items = () => Array.from(menu()!.children) as HTMLLIElement[];
const optionAnchor = (index: number) => within(items()[index]).getByTestId('icon-enum-option') as HTMLAnchorElement;
const open = () =>
	act(() => {
		fireEvent.mouseEnter(button());
		fireEvent.mouseMove(button());
	});
const iconOf = (element: HTMLElement) => element.style.backgroundImage.replace(/^url\(['"]?|['"]?\)$/g, '');

beforeEach(() => {
	vi.spyOn(ActionId.prototype, 'fill').mockImplementation(async function (this: ActionId) {
		return this;
	});
});
afterEach(() => {
	vi.restoreAllMocks();
});

describe('ConnectedIconEnumPicker', () => {
	it('resolves each value’s action id into its option’s icon and link', () => {
		const options = new Options();
		options.value = 2;
		mount(options);
		expect(iconOf(button())).toBe('molten.jpg');
		expect(button().getAttribute('href')).toBe(ActionId.makeSpellUrl(30482));

		open();
		expect(items().map((_item, index) => iconOf(optionAnchor(index)))).toEqual(['', 'frost.jpg', 'molten.jpg']);
		expect(optionAnchor(1).getAttribute('href')).toBe(ActionId.makeSpellUrl(7302));
	});

	it('leaves the button unlinked, with its icon, for an id that names neither an item nor a spell', () => {
		const options = new Options();
		options.value = 1;
		mount(
			options,
			configFor({ values: [{ value: 0 }, { actionId: filled(ActionId.empty('No Pet', 'questionmark.jpg'), 'No Pet', 'questionmark.jpg'), value: 1 }] }),
		);
		expect(iconOf(button())).toBe('questionmark.jpg');
		expect(button().hasAttribute('href')).toBe(false);
	});

	it('fills the selected option at mount, the others once the menu first opens, and a hidden one never', async () => {
		const fill = vi.spyOn(ActionId.prototype, 'fill').mockImplementation(async function (this: ActionId) {
			return filled(this, `Spell ${this.spellId}`, `${this.spellId}.jpg`);
		});
		const filledSpells = () => new Set(fill.mock.contexts.map(actionId => (actionId as ActionId).spellId));
		const options = new Options();
		options.value = 2;
		mount(
			options,
			configFor({
				values: [
					{ actionId: ActionId.fromSpellId(101), value: 1 },
					{ actionId: ActionId.fromSpellId(102), value: 2 },
					{ actionId: ActionId.fromSpellId(103), value: 3 },
					{ actionId: ActionId.fromSpellId(104), value: 4, showWhen: () => false },
				],
			}),
		);
		await act(async () => {});
		expect(filledSpells()).toEqual(new Set([102]));
		expect(iconOf(button())).toBe('102.jpg');

		open();
		await act(async () => {});
		expect(filledSpells()).toEqual(new Set([101, 102, 103]));
		expect(items().map((_item, index) => iconOf(optionAnchor(index)))).toEqual(['101.jpg', '102.jpg', '103.jpg']);
		expect(iconOf(button())).toBe('102.jpg');
	});

	it('writes the chosen value to the source', () => {
		const options = new Options();
		mount(options);
		open();
		act(() => {
			fireEvent.click(optionAnchor(2));
		});
		expect(options.value).toBe(2);
	});

	it('unmounts a value whose showWhen is false and brings the option back with it', () => {
		const options = new Options();
		mount(options, withEngineerOnly());
		open();
		expect(items()).toHaveLength(3);

		act(() => options.setEngineer(false));
		expect(items()).toHaveLength(2);

		act(() => options.setEngineer(true));
		expect(items()).toHaveLength(3);
		expect(optionAnchor(2).getAttribute('href')).toBe(ActionId.makeSpellUrl(30482));
	});

	it('zeroes the selection when the option holding it is hidden', () => {
		const options = new Options();
		options.value = 2;
		mount(options, withEngineerOnly());
		expect(options.value).toBe(2);

		act(() => options.setEngineer(false));
		expect(options.value).toBe(0);
	});

	it('zeroes once when the picker and the option holding the selection hide in the same notification', () => {
		const options = new Options();
		options.value = 2;
		const setValue = vi.fn((obj: Options, next: number) => obj.set(next));
		mount(
			options,
			configFor({
				showWhen: (obj: Options) => obj.visible,
				setValue,
				values: [{ value: 0 }, { actionId: frostId, value: 1 }, { actionId: moltenId, value: 2, showWhen: (obj: Options) => obj.engineer }],
			}),
		);

		act(() => {
			options.visible = false;
			options.engineer = false;
			options.notify();
		});
		expect(setValue.mock.calls.map(([, next]) => next)).toEqual([0]);

		// Back in view with the option still hidden: the put-aside value comes back and is zeroed in the same pass.
		act(() => options.setVisible(true));
		expect(options.value).toBe(0);
		expect(setValue.mock.calls.map(([, next]) => next)).toEqual([0, 2, 0]);
	});

	it('leaves the value alone across its own showWhen under keepWhenHidden', () => {
		const options = new Options();
		options.value = 2;
		mount(options, configFor({ showWhen: (obj: Options) => obj.visible, keepWhenHidden: true }));

		act(() => options.setVisible(false));
		expect(root()).toBeNull();
		expect(options.value).toBe(2);

		act(() => options.setVisible(true));
		expect(root()).toBeTruthy();
		expect(options.value).toBe(2);
	});

	it('reads a values function again on every opening of the menu, with no notification between', () => {
		const options = new Options();
		options.value = 1;
		const frost = { actionId: frostId, value: 1 };
		const molten = { actionId: moltenId, value: 2 };
		let ordered = [frost, molten];
		mount(options, configFor({ values: () => ordered }));
		const shownOrder = () => items().map((_item, index) => iconOf(optionAnchor(index)));
		open();
		expect(shownOrder()).toEqual(['frost.jpg', 'molten.jpg']);
		// Choosing the value already held closes the menu without a write, so nothing notifies.
		act(() => {
			fireEvent.click(optionAnchor(0));
		});
		expect(button().getAttribute('aria-expanded')).toBe('false');
		ordered = [molten, frost];
		open();
		expect(shownOrder()).toEqual(['molten.jpg', 'frost.jpg']);
	});

	it('falls back to backupIconUrl for a value the list does not carry', () => {
		const options = new Options();
		options.value = 99;
		mount(options, configFor({ backupIconUrl: () => moltenId }));

		expect(iconOf(button())).toBe('molten.jpg');
		expect(button().getAttribute('href')).toBe(ActionId.makeSpellUrl(30482));
		expect(button().hasAttribute('data-active')).toBe(true);
	});
});

// A `.consumes-row` hides when every picker in it is hidden, and it has only the configs to ask.
describe('iconEnumPickerShown', () => {
	const options = new Options();

	it('needs a value that carries an actionId', () => {
		expect(
			iconEnumPickerShown(
				configFor({
					values: [
						{ value: 0, color: 'grey' },
						{ value: 1, iconUrl: 'raw.jpg' },
					],
				}),
				options,
			),
		).toBe(false);
		expect(iconEnumPickerShown(configFor(), options)).toBe(true);
	});

	it('ignores an actionId value that is itself hidden', () => {
		const hiddenOption = configFor({ values: [{ value: 0 }, { actionId: frostId, value: 1, showWhen: () => false }] });
		expect(iconEnumPickerShown(hiddenOption, options)).toBe(false);
	});

	it('honours the config’s own showWhen as well', () => {
		expect(iconEnumPickerShown(configFor({ showWhen: () => false }), options)).toBe(false);
		expect(iconEnumPickerShown(configFor({ showWhen: () => true }), options)).toBe(true);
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
