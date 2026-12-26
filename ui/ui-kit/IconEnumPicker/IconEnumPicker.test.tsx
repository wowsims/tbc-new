import { act, fireEvent, render, screen, within } from '@testing-library/react';
import type { ResolvedIcon } from '@ui-kit/Field/types';
import { type Ref, useImperativeHandle, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { IconEnumPicker, type IconEnumPickerProps } from './IconEnumPicker';
import { type IconEnumOption, IconEnumPickerDirection } from './types';

const frostIcon: ResolvedIcon = { iconUrl: 'frost.jpg', name: 'Frost Armor', href: 'https://www.wowhead.com/spell=7302' };
const moltenIcon: ResolvedIcon = { iconUrl: 'molten.jpg', name: 'Molten Armor', href: 'https://www.wowhead.com/spell=30482' };

const OPTIONS: Array<IconEnumOption<number>> = [
	{ value: 0, tooltip: 'No Armor' },
	{ value: 1, icon: frostIcon },
	{ value: 2, icon: moltenIcon, tooltip: 'Molten' },
];

interface HarnessHandle {
	set: (next: number) => void;
}

type HarnessProps = Partial<Omit<IconEnumPickerProps<number>, 'value' | 'onChange'>> & {
	initial?: number;
	onChange?: (next: number) => void;
	ref?: Ref<HarnessHandle>;
};

/** Holds the value the way a caller does, and lets a test move it underneath the picker. */
const Harness = ({ initial = 0, onChange, ref, ...props }: HarnessProps) => {
	const [value, setValue] = useState(initial);
	useImperativeHandle(ref, () => ({ set: setValue }), []);
	return (
		<IconEnumPicker
			options={OPTIONS}
			equals={(a, b) => a === b}
			zeroValue={0}
			{...props}
			value={value}
			onChange={next => {
				setValue(next);
				onChange?.(next);
			}}
		/>
	);
};

const mount = (props: HarnessProps = {}) => {
	const handle: { current: HarnessHandle | null } = { current: null };
	const onChange = vi.fn();
	const view = render(<Harness onChange={onChange} ref={handle} {...props} />);
	return { ...view, onChange, set: (next: number) => act(() => handle.current!.set(next)) };
};

const button = () => screen.getByTestId('icon-enum-picker-root') as HTMLAnchorElement;
const menu = () => (screen.queryByTestId('icon-enum-picker-menu') ?? null) as HTMLUListElement | null;
const items = () => Array.from(menu()!.children) as HTMLLIElement[];
const optionAnchor = (index: number) => within(items()[index]).getByTestId('icon-enum-option') as HTMLAnchorElement;
// The menu mounts when it opens, so every test that reads an option has to open it first.
const open = () =>
	act(() => {
		fireEvent.mouseEnter(button());
		fireEvent.mouseMove(button());
	});
const iconText = () => button().textContent || null;
// happy-dom re-quotes the CSSOM value, so icons are compared by name rather than by literal.
const iconOf = (element: HTMLElement) => element.style.backgroundImage.replace(/^url\(['"]?|['"]?\)$/g, '');

describe('IconEnumPicker', () => {
	it('names the trigger by the label, and opens the menu from a click on the label', () => {
		mount({ id: 'armor', label: 'Armor' });
		const label = screen.getByTestId('form-label');
		expect(button().getAttribute('aria-labelledby')).toBe(label.id);
		expect(screen.getByRole('button', { name: 'Armor' })).toBe(button());

		fireEvent.click(label);
		expect(button().getAttribute('aria-expanded')).toBe('true');
	});

	it('takes the button’s icon, href and active class from the selected value', () => {
		const { set } = mount();

		// React refuses to render a `javascript:` URL, so the button carries no `href` at all.
		expect(iconOf(button())).toBe('');
		expect(button().hasAttribute('href')).toBe(false);
		expect(button().hasAttribute('data-active')).toBe(false);

		set(2);
		expect(iconOf(button())).toBe('molten.jpg');
		expect(button().getAttribute('href')).toBe('https://www.wowhead.com/spell=30482');
		expect(button().hasAttribute('data-active')).toBe(true);

		set(0);
		expect(iconOf(button())).toBe('');
		expect(button().hasAttribute('href')).toBe(false);
		expect(button().hasAttribute('data-active')).toBe(false);
	});

	it('writes the value’s text over the swatch and over its option, and nothing for a value without one', () => {
		const { set } = mount({ options: [{ value: 0 }, { value: 1, icon: frostIcon, text: '3' }] });

		expect(iconText()).toBeNull();

		set(1);
		expect(iconText()).toBe('3');

		open();
		expect(optionAnchor(0).textContent).toBe('');
		expect(optionAnchor(1).textContent).toBe('3');
	});

	it('cancels the anchor’s navigation when an option is chosen, selects it once and closes the menu', () => {
		const { onChange } = mount();
		open();
		expect(optionAnchor(1).getAttribute('href')).toBe(frostIcon.href);
		const event = new MouseEvent('click', { bubbles: true, cancelable: true });
		act(() => {
			optionAnchor(1).dispatchEvent(event);
		});
		expect(event.defaultPrevented).toBe(true);
		expect(onChange.mock.calls).toEqual([[1]]);
		expect(button().getAttribute('aria-expanded')).toBe('false');
	});

	it('selects an option with no link once on Enter and once on Space', () => {
		const { onChange, set } = mount();
		const press = (key: string) => {
			act(() => {
				fireEvent.keyDown(optionAnchor(0), { key });
			});
			if (menu())
				act(() => {
					fireEvent.keyUp(optionAnchor(0), { key });
				});
		};

		set(1);
		open();
		expect(optionAnchor(0).hasAttribute('href')).toBe(false);
		press('Enter');
		expect(onChange.mock.calls).toEqual([[0]]);

		set(1);
		open();
		press(' ');
		expect(onChange.mock.calls).toEqual([[0], [0]]);
	});

	it('leaves a hidden option out of the menu', () => {
		const { rerender } = render(
			<IconEnumPicker
				options={[...OPTIONS.slice(0, 2), { ...OPTIONS[2], hidden: true }]}
				equals={(a, b) => a === b}
				zeroValue={0}
				value={0}
				onChange={() => {}}
			/>,
		);
		open();
		expect(items()).toHaveLength(2);

		rerender(<IconEnumPicker options={OPTIONS} equals={(a, b) => a === b} zeroValue={0} value={0} onChange={() => {}} />);
		expect(items()).toHaveLength(3);
		expect(optionAnchor(2).getAttribute('href')).toBe('https://www.wowhead.com/spell=30482');
	});

	it('shows a selected value whose option is hidden as no selection', () => {
		mount({ initial: 2, options: [{ value: 0 }, { value: 2, icon: moltenIcon, text: '2', hidden: true }] });
		expect(iconOf(button())).toBe('');
		expect(button().hasAttribute('href')).toBe(false);
		expect(iconText()).toBeNull();
	});

	it('never marks the button active while it is disabled', () => {
		mount({ initial: 2, disabled: true });
		expect(button().hasAttribute('data-active')).toBe(false);
	});

	it('falls back to backupIcon for a value no option carries', () => {
		mount({ initial: 99, backupIcon: moltenIcon });

		expect(iconOf(button())).toBe('molten.jpg');
		expect(button().getAttribute('href')).toBe('https://www.wowhead.com/spell=30482');
		// A non-zero value is active whether or not an option carries it.
		expect(button().hasAttribute('data-active')).toBe(true);
	});

	it('keeps the button focusable without an href', () => {
		mount();
		expect(button().getAttribute('tabindex')).toBe('0');
		expect(button().getAttribute('role')).toBe('button');
	});

	it('grays an iconUrl value and paints a colour value', () => {
		const { set } = mount({
			initial: 1,
			options: [
				{ value: 0, color: '#123456' },
				{ value: 1, iconUrl: 'raw.jpg' },
			],
		});
		expect(iconOf(button())).toBe('raw.jpg');
		expect(button().style.filter).toBe('grayscale(1)');

		set(0);
		expect(button().style.backgroundColor).toBe('#123456');
		expect(button().style.filter).toBe('');
	});

	it('keeps its menu closed while disabled, and does not follow its link either', () => {
		const { onChange } = mount({ initial: 1, disabled: true });
		expect(button().getAttribute('aria-disabled')).toBe('true');

		const event = new MouseEvent('click', { bubbles: true, cancelable: true });
		act(() => {
			button().dispatchEvent(event);
		});
		expect(event.defaultPrevented).toBe(true);
		expect(menu()).toBeNull();

		open();
		expect(menu()).toBeNull();
		expect(onChange).not.toHaveBeenCalled();
	});

	it('lays the menu out from numColumns, and turns it sideways for a horizontal picker', () => {
		const { unmount } = mount({ numColumns: 5 });
		open();
		expect(menu()!.style.gridTemplateColumns).toBe('repeat(5, 1fr)');
		expect(menu()!.style.gridAutoFlow).toBe('');
		unmount();

		mount({ direction: IconEnumPickerDirection.Horizontal });
		open();
		expect(menu()!.style.gridAutoFlow).toBe('column');
	});

	it('anchors the button’s and the options’ tooltips, and none where there is no text', () => {
		const { unmount } = mount({ tooltip: 'Armor' });
		const tooltipId = button().getAttribute('data-tooltip-id');
		expect(tooltipId).toBeTruthy();
		expect(button().getAttribute('data-tooltip-content')).toBe('Armor');

		open();
		expect(optionAnchor(0).getAttribute('data-tooltip-content')).toBe('No Armor');
		expect(optionAnchor(0).getAttribute('data-tooltip-id')).toBe(tooltipId);
		expect(optionAnchor(1).hasAttribute('data-tooltip-id')).toBe(false);
		unmount();

		mount();
		expect(button().hasAttribute('data-tooltip-id')).toBe(false);
	});
});
