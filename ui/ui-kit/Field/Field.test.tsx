import { fireEvent, render, screen, within } from '@testing-library/react';
import { BooleanPicker } from '@ui-kit/BooleanPicker';
import { Button } from '@ui-kit/Button';
import { ChoiceField } from '@ui-kit/ChoiceField';
import { Dialog } from '@ui-kit/Dialog';
import { Input } from '@ui-kit/FormControl';
import { Popover } from '@ui-kit/Popover';
import { describe, expect, it, vi } from 'vitest';

import { Field } from './Field';
import type { ControlSize, FieldProps } from './types';

const field = (props: Partial<FieldProps> = {}) =>
	render(
		<Field id="cast-delay" label="Cast Delay" className="number-picker-root" {...props}>
			<input id="cast-delay" />
		</Field>,
	);

const root = () => screen.getByTestId('input-root');

describe('Field', () => {
	it('names a group by its own label when no aria-labelledby is given', () => {
		render(
			<Field label="Elixirs" role="group">
				<button type="button">Flask</button>
			</Field>,
		);

		const group = screen.getByRole('group', { name: 'Elixirs' });
		expect(group).toBe(root());
		expect(group.getAttribute('aria-labelledby')).toBe(within(group).getByTestId('form-label').id);
	});

	it('keeps an explicit aria-labelledby on a group, and gives a field that is not a group no label reference', () => {
		const { unmount } = field({ role: 'group', 'aria-labelledby': 'buffs-label' });
		expect(root().getAttribute('aria-labelledby')).toBe('buffs-label');
		unmount();

		field();
		expect(root().hasAttribute('aria-labelledby')).toBe(false);
	});

	it('gives a group no aria-labelledby without a label', () => {
		field({ role: 'group', label: undefined });
		expect(root().hasAttribute('aria-labelledby')).toBe(false);
	});

	// `labelTooltip` is typed `string | ReactElement`, so the guard is only reachable from an untyped caller.
	it('warns instead of silently dropping a tooltip it cannot render', () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		field({ labelTooltip: (() => 'from a function') as unknown as string });
		expect(warn).toHaveBeenCalledOnce();
		expect(warn.mock.calls[0][0]).toMatch(/^Field "cast-delay": tooltip is neither/);
		expect(within(root()).getByTestId('form-label').getAttribute('data-tooltip-id')).toBeNull();
	});

	// Every markup string goes through LocaleHtml, which hands Field a React element rather than a
	// string.
	it('renders an element labelTooltip as markup instead of literal tags', async () => {
		field({
			labelTooltip: (
				<span>
					Used with the <b>Item Swap</b> action.
				</span>
			),
		});
		fireEvent.mouseEnter(screen.getByText('Cast Delay'));

		const tooltip = await screen.findByText('Item Swap');
		expect(tooltip.tagName).toBe('B');
		expect(document.body.textContent).not.toContain('<b>');
	});

	it('keeps the wrapper and hides the button when clear.show is false', () => {
		const { rerender } = field({ clear: { show: false, testId: 'clear-btn', onClear: () => {} } });
		const input = root().querySelector('input');
		expect(screen.queryByTestId('clear-btn')).toBeNull();
		expect(input).not.toBeNull();
		expect(input!.parentElement).not.toBe(root());

		rerender(
			<Field id="cast-delay" label="Cast Delay" className="number-picker-root" clear={{ show: true, testId: 'clear-btn', onClear: () => {} }}>
				<input id="cast-delay" />
			</Field>,
		);
		expect(root().querySelector('input')).toBe(input);
		expect(screen.getByTestId('clear-btn')).toBeTruthy();
	});
});

describe('control size', () => {
	const controls = (size?: ControlSize) => (
		<>
			<Input data-testid="input" size={size} />
			<Button size={size}>Run</Button>
			<BooleanPicker testId="checkbox" size={size} value={false} onChange={() => {}} />
			<ChoiceField testId="select" ariaLabel="Pick" size={size} options={[{ value: 1, label: 'One' }]} value={1} onChange={() => {}} />
		</>
	);
	const sizes = () => [
		screen.getByTestId('input').getAttribute('data-size'),
		screen.getByRole('button', { name: 'Run' }).getAttribute('data-size'),
		screen.getByTestId('checkbox').getAttribute('data-size'),
		screen.getByTestId('select').getAttribute('data-size'),
	];

	it('sizes every control inside a sized field as the field, unless the control sets its own', () => {
		const { unmount } = render(<Field size="xs">{controls()}</Field>);
		expect(sizes()).toEqual(['xs', 'xs', 'xs', 'xs']);
		unmount();

		render(<Field size="xs">{controls('md')}</Field>);
		expect(sizes()).toEqual(['md', 'md', 'md', 'md']);
	});

	it('gives a button in a dialog opened from a sized field the default size', async () => {
		render(
			<Field size="xs">
				<Dialog open onOpenChange={() => {}}>
					<Button>Inside</Button>
				</Dialog>
			</Field>,
		);
		expect((await screen.findByRole('button', { name: 'Inside' })).getAttribute('data-size')).toBe('sm');
	});

	it('gives a button in a popover opened from a sized field the default size', async () => {
		render(
			<Field size="xs">
				<Popover trigger="Open" open>
					<Button>Inside</Button>
				</Popover>
			</Field>,
		);
		expect((await screen.findByRole('button', { name: 'Inside' })).getAttribute('data-size')).toBe('sm');
	});
});
