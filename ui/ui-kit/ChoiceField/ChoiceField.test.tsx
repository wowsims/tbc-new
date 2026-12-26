import { hoverUntil } from '@testing/tooltip';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type Ref, useImperativeHandle, useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ChoiceField } from './ChoiceField';
import type { ChoiceEntry, ChoiceFieldProps, ChoiceOption } from './types';

interface Unit {
	id: number;
	name: string;
}

const UNITS: Array<ChoiceOption<Unit>> = [
	{ value: { id: 0, name: 'All' }, label: 'All Targets' },
	{ value: { id: 1, name: 'One' }, label: 'Target 1', icon: 'bullseye', className: 'text-class-warrior' },
	{ value: { id: 2, name: 'Two' }, label: 'Target 2', icon: { iconUrl: 'https://example.test/two.jpg', name: 'Two' } },
];

const sameId = (a: Unit | undefined, b: Unit | undefined) => a?.id === b?.id;

const MODES: Array<ChoiceOption<number>> = [
	{ value: 0, label: 'Passive', tooltip: 'Do nothing' },
	{ value: 1, label: 'Aggressive', tooltip: '<p>Attack</p> everything' },
	{ value: 2, label: 'Defensive' },
];

interface HarnessHandle<V> {
	set: (next: V) => void;
}

type HarnessProps<V> = Omit<ChoiceFieldProps<V>, 'value' | 'onChange'> & {
	initial: V;
	handle?: Ref<HarnessHandle<V>>;
};

const picks = vi.fn();

// The parent owns the value. `handle.set` is a change landing from outside the field.
const Harness = <V,>({ initial, handle, ...props }: HarnessProps<V>) => {
	const [value, setValue] = useState(initial);
	useImperativeHandle(handle, () => ({ set: setValue }), []);
	return (
		<ChoiceField<V>
			{...props}
			value={value}
			onChange={next => {
				picks(next);
				setValue(next);
			}}
		/>
	);
};

const trigger = () => screen.getByRole('combobox');
const options = () => screen.queryAllByRole('option');
const open = () => userEvent.click(trigger());

beforeEach(() => {
	picks.mockClear();
});

describe('ChoiceField', () => {
	describe('value', () => {
		it('reads the selection through `equals`, not by identity, and reports the option value itself', async () => {
			render(<Harness options={UNITS} equals={sameId} initial={{ id: 1, name: 'a different object' }} />);
			expect(trigger().textContent).toBe('Target 1');

			await open();
			expect(options().map(option => option.getAttribute('aria-selected'))).toEqual(['false', 'true', 'false']);

			await userEvent.click(options()[2]);
			expect(picks).toHaveBeenLastCalledWith(UNITS[2].value);
			expect(trigger().textContent).toBe('Target 2');
			expect(options()).toHaveLength(0);
		});

		it('treats an `undefined` value as an option like any other', async () => {
			const kinds: Array<ChoiceOption<string | undefined>> = [
				{ value: undefined, label: 'None' },
				{ value: 'and', label: 'All of' },
			];
			render(<Harness options={kinds} initial={'and' as string | undefined} />);

			await open();
			await userEvent.click(options()[0]);

			expect(picks).toHaveBeenLastCalledWith(undefined);
			expect(trigger().textContent).toBe('None');
		});
	});

	it('shows the placeholder while no option matches the value', () => {
		render(<Harness options={UNITS} equals={sameId} initial={{ id: 9, name: 'Missing' }} placeholder="Unit" />);

		expect(trigger().textContent).toBe('Unit');
	});

	it("builds no options until it is opened, and draws the selected option's icon and class on the trigger", async () => {
		render(<Harness options={UNITS} equals={sameId} initial={{ id: 1, name: 'One' }} />);
		expect(options()).toHaveLength(0);
		expect(within(trigger()).getByTestId('unit-picker-item-icon')).toBeTruthy();
		expect(trigger().classList.contains('text-class-warrior')).toBe(true);

		await open();
		expect(options()[1].classList.contains('text-class-warrior')).toBe(true);
	});

	it.each([
		['below the trigger, in flow, by default', {}, 'bottom', 'absolute'],
		['above the trigger and out of flow when asked', { side: 'top', positionMethod: 'fixed' }, 'top', 'fixed'],
	] as const)('opens %s', async (_, placement, side, position) => {
		render(<Harness options={MODES} initial={0} {...placement} />);
		await open();

		const positioner = screen.getByTestId('choice-field-positioner');
		expect(positioner.getAttribute('data-side')).toBe(side);
		expect(positioner.style.position).toBe(position);
	});

	describe('options that change', () => {
		const letters = (names: string): Array<ChoiceOption<string>> => [...names].map(name => ({ value: name, label: name }));
		// The options mount once the trigger had focus, and only a select with mounted options writes a pick back.
		const focusTrigger = async () => {
			act(() => trigger().focus());
			await waitFor(() => expect(screen.getAllByRole('option', { hidden: true }).length).toBeGreaterThan(0));
		};
		const pick = async (name: string) => {
			await open();
			await userEvent.click(screen.getByRole('option', { name }));
		};

		it('keeps a pick whose list gets shorter, and takes the next pick', async () => {
			const { rerender } = render(<Harness options={letters('ABCD')} initial="A" />);
			await focusTrigger();
			await pick('D');

			rerender(<Harness options={letters('ACD')} initial="A" />);
			expect(picks.mock.calls).toEqual([['D']]);
			expect(trigger().textContent).toBe('D');

			await pick('C');
			expect(picks.mock.calls).toEqual([['D'], ['C']]);
			expect(trigger().textContent).toBe('C');
		});

		it('keeps a pick that moves in a list of the same length, and takes the next pick', async () => {
			const { rerender } = render(<Harness options={letters('ABCD')} initial="A" />);
			await focusTrigger();
			await pick('D');

			rerender(<Harness options={letters('EDFG')} initial="A" />);
			expect(picks.mock.calls).toEqual([['D']]);
			expect(trigger().textContent).toBe('D');

			await pick('G');
			expect(picks.mock.calls).toEqual([['D'], ['G']]);
			expect(trigger().textContent).toBe('G');
		});
	});

	describe('footer', () => {
		it('sits under the options while the list is open, out of the arrow keys', async () => {
			render(<Harness options={MODES} initial={0} footer="Pick one" />);
			expect(screen.queryByText('Pick one')).toBeNull();
			await open();
			expect(options()).toHaveLength(3);
			expect(screen.getByRole('listbox').nextSibling?.textContent).toBe('Pick one');

			await userEvent.keyboard('{End}');
			await waitFor(() => expect(document.activeElement).toBe(options()[2]));
			await userEvent.keyboard('{ArrowDown}');
			expect(options()).toContain(document.activeElement);
		});

		it('shows in a field whose options open as a menu', async () => {
			const kinds: Array<ChoiceEntry<number>> = [MODES[0], { label: 'More »', submenu: [MODES[1]] }];
			render(<Harness options={kinds} initial={0} footer="Pick one" testId="kind-field" />);
			await act(() => void fireEvent.click(screen.getByTestId('kind-field')));

			expect(within(screen.getByRole('menu')).getByText('Pick one')).toBeDefined();
		});
	});

	describe('per-option tooltips', () => {
		it('shows the string tooltip of a hovered option when no renderOptionTooltip is passed', async () => {
			render(<Harness options={MODES} initial={0} />);
			await open();

			await hoverUntil(options()[0], () => screen.getByText('Do nothing'));
		});

		it("shows the picked option's tooltip when the keyboard opens the list", async () => {
			render(<Harness options={MODES} initial={0} />);
			trigger().focus();
			await userEvent.keyboard('{Enter}');

			await waitFor(() => screen.getByText('Do nothing'));
		});

		it("keeps the picked option's tooltip closed under the mouse press that opens the list, and shows it on a hover after the release", async () => {
			render(<Harness options={MODES} initial={0} />);
			const user = userEvent.setup();
			await user.pointer({ keys: '[MouseLeft>]', target: trigger() });
			await waitFor(() => expect(document.activeElement).toBe(options()[0]));
			await act(() => new Promise(resolve => setTimeout(resolve, 100)));
			expect(screen.queryByText('Do nothing')).toBeNull();

			await user.pointer({ keys: '[/MouseLeft]' });
			await hoverUntil(options()[0], () => screen.getByText('Do nothing'));
		});

		describe('renderOptionTooltip', () => {
			const PAIR: Array<ChoiceOption<number>> = [
				{ value: 0, label: 'A' },
				{ value: 1, label: 'B' },
			];

			it("shows no option's card on a submenu group's label", async () => {
				const tree = (): Array<ChoiceEntry<number>> => [PAIR[0], { label: 'More »', submenu: [PAIR[1]] }];
				render(<Harness options={PAIR} optionTree={tree} initial={0} renderOptionTooltip={() => <div>card</div>} testId="tree-field" />);
				await act(() => void fireEvent.click(screen.getByTestId('tree-field')));

				// Base UI focuses the first row on opening, which opens that row's tooltip, so the group's own anchoring is what is asserted.
				const group = screen.getByRole('menuitem');
				expect(group.hasAttribute('data-tooltip-id')).toBe(false);
				expect(group.hasAttribute('data-option-index')).toBe(false);
				expect(screen.getByRole('menuitemradio').getAttribute('data-option-index')).toBe('0');
			});

			it("shows a hovered row its own option's node when the tree orders the options differently", async () => {
				const [a, b, c]: Array<ChoiceOption<number>> = [
					{ value: 0, label: 'A' },
					{ value: 1, label: 'B' },
					{ value: 2, label: 'C' },
				];
				render(
					<Harness
						options={[a, b, c]}
						optionTree={() => [a, c, b]}
						initial={0}
						renderOptionTooltip={o => <div>card {o.label}</div>}
						testId="tree-field"
					/>,
				);
				await act(() => void fireEvent.click(screen.getByTestId('tree-field')));

				await hoverUntil(screen.getAllByRole('menuitemradio')[1], () => screen.getByText('card C'));
			});
		});
	});

	describe('submenus', () => {
		const KINDS: Array<ChoiceEntry<string>> = [
			{ value: 'none', label: 'None' },
			{
				label: 'Logic »',
				submenu: [
					{ value: 'and', label: 'All of' },
					{ value: 'or', label: 'Any of', tooltip: 'Either side' },
				],
			},
			{ label: 'Resources »', submenu: [{ label: 'Mana »', submenu: [{ value: 'mana', label: 'Current Mana' }] }] },
		];

		const menuTrigger = () => screen.getByTestId('kind-field');
		const openMenu = () => act(() => void fireEvent.click(menuTrigger()));
		const rows = () => [...screen.getByRole('menu').querySelectorAll(':scope > ul > li')] as Array<HTMLElement>;

		it('gives the menu trigger aria-describedby too, since Base UI only wires that onto a select', () => {
			const { container } = render(<Harness id="kind" label="Kind" description="Picks the kind" options={KINDS} initial="none" />);
			const description = within(container.firstElementChild as HTMLElement).getByText('Picks the kind');
			expect(screen.getByRole('button', { name: 'Kind' }).getAttribute('aria-describedby')).toBe(description.id);
		});

		it('shows the string tooltip of a hovered submenu option when no renderOptionTooltip is passed', async () => {
			render(<Harness options={KINDS} initial="none" testId="kind-field" />);
			await openMenu();
			await act(() => void fireEvent.click(within(rows()[1]).getByRole('menuitem')));

			await hoverUntil(within(screen.getByTestId('choice-field-submenu')).getAllByRole('menuitemradio')[1], () => screen.getByText('Either side'));
		});

		it('reports the option picked inside a submenu', async () => {
			render(<Harness options={KINDS} initial="none" testId="kind-field" />);
			await openMenu();
			await act(() => void fireEvent.click(within(rows()[1]).getByRole('menuitem')));

			await act(() => void fireEvent.click(within(screen.getByTestId('choice-field-submenu')).getByText('Any of')));

			expect(picks).toHaveBeenLastCalledWith('or');
		});

		it('keeps an option that opens a submenu selectable', async () => {
			const units: Array<ChoiceEntry<string>> = [{ value: 'self', label: 'Self', submenu: [{ value: 'pet', label: 'Pet' }] }];
			render(<Harness options={units} initial="pet" testId="kind-field" />);
			await openMenu();

			const owner = within(rows()[0]).getByRole('menuitem');
			expect(owner.textContent).toBe('Self »');
			await act(() => void fireEvent.click(owner));

			expect(picks).toHaveBeenLastCalledWith('self');
			expect(screen.queryByRole('menu')).toBeNull();
		});

		it('keeps the menu open after a tap on a submenu trigger, so the choices behind it stay in reach', async () => {
			const units: Array<ChoiceEntry<string>> = [{ value: 'self', label: 'Self', submenu: [{ value: 'pet', label: 'Pet' }] }];
			render(<Harness options={units} initial="pet" testId="kind-field" />);
			await openMenu();

			const owner = within(rows()[0]).getByRole('menuitem');
			await act(() => {
				fireEvent.pointerDown(owner, { pointerType: 'touch' });
				fireEvent.click(owner);
			});

			expect(picks).toHaveBeenLastCalledWith('self');
			expect(screen.queryByRole('menu')).not.toBeNull();
		});
	});

	describe('option tree', () => {
		const FLAT: Array<ChoiceOption<string>> = [
			{ value: 'none', label: 'None' },
			{ value: 'and', label: 'All of' },
			{ value: 'or', label: 'Any of' },
		];
		const tree = (): Array<ChoiceEntry<string>> => [
			{ value: 'none', label: 'None' },
			{
				label: 'Logic »',
				submenu: [
					{ value: 'and', label: 'All of' },
					{ value: 'or', label: 'Any of' },
				],
			},
		];

		const menuTrigger = () => screen.getByTestId('kind-field');
		const toggleMenu = () => act(() => void fireEvent.click(menuTrigger()));
		const rows = () => [...screen.getByRole('menu').querySelectorAll(':scope > ul > li')] as Array<HTMLElement>;

		it('shows the selection from the flat options and builds no tree until the menu opens', () => {
			const optionTree = vi.fn(tree);
			render(<Harness options={FLAT} optionTree={optionTree} initial="or" variant="link" testId="kind-field" />);

			expect(menuTrigger().textContent).toBe('Any of');
			expect(menuTrigger().getAttribute('aria-haspopup')).toBe('menu');
			expect(optionTree).not.toHaveBeenCalled();
		});

		it('builds the tree once per opening, not again while it stays open', async () => {
			const optionTree = vi.fn(tree);
			const handle = { current: null as HarnessHandle<string> | null };
			render(<Harness options={FLAT} optionTree={optionTree} initial="none" handle={handle} testId="kind-field" />);

			await toggleMenu();
			expect(rows().map(row => row.textContent)).toEqual(['None', 'Logic »']);
			expect(optionTree).toHaveBeenCalledOnce();

			act(() => handle.current!.set('and'));
			expect(optionTree).toHaveBeenCalledOnce();

			await toggleMenu();
			expect(screen.queryByRole('menu')).toBeNull();
			await toggleMenu();
			expect(optionTree).toHaveBeenCalledTimes(2);
		});
	});
});
