import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { BooleanPicker, type BooleanPickerProps } from './BooleanPicker';

type HarnessProps = Omit<BooleanPickerProps, 'value' | 'onChange'>;

const changes = vi.fn<(next: boolean) => void>();

// The parent owns the value.
const Harness = (props: HarnessProps) => {
	const [value, setValue] = useState(false);
	return (
		<BooleanPicker
			id="use-item-swap"
			label="Enable Item Swap"
			{...props}
			value={value}
			onChange={next => {
				changes(next);
				setValue(next);
			}}
		/>
	);
};

const checkbox = () => screen.getByRole('checkbox') as HTMLButtonElement;
const isChecked = (el: HTMLElement) => el.getAttribute('aria-checked') === 'true';

beforeEach(() => {
	changes.mockClear();
});

describe('BooleanPicker', () => {
	it('keeps a disabled box focusable when asked, still disabled and untoggled, and opens the label tooltip on its focus', async () => {
		render(<Harness disabled focusableWhenDisabled labelTooltip="Needs a dual wielder" />);
		expect(checkbox().tabIndex).toBe(0);
		expect(checkbox().getAttribute('aria-disabled')).toBe('true');

		fireEvent.click(checkbox());
		// A cancelled keydown: Space does not scroll the page either.
		expect(fireEvent.keyDown(checkbox(), { key: ' ' })).toBe(false);
		fireEvent.keyUp(checkbox(), { key: ' ' });
		fireEvent.keyDown(checkbox(), { key: 'Enter' });
		expect(changes).not.toHaveBeenCalled();
		expect(isChecked(checkbox())).toBe(false);

		fireEvent.focus(checkbox());
		expect((await screen.findByRole('tooltip')).textContent).toBe('Needs a dual wielder');
		fireEvent.blur(checkbox());
		await waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull());
	});

	it('toggles the value when the label is clicked', () => {
		render(<Harness />);
		fireEvent.click(screen.getByText('Enable Item Swap'));
		expect(changes).toHaveBeenLastCalledWith(true);
	});

	it('puts the checkbox last when reverse is set, after the description', () => {
		render(<Harness id="swap" testId="root" label="Item Swap" description="Swaps mid-fight" reverse />);

		const root = screen.getByTestId('root');
		expect(root.hasAttribute('data-reverse')).toBe(true);
		// Label, description, the box, and the hidden input Base UI draws after it.
		expect([...root.children].map(child => child.tagName)).toEqual(['LABEL', 'DIV', 'SPAN', 'INPUT']);
	});

	it('renders the checkbox alone, with no Field root, when there is no label, description or layout', () => {
		const { container } = render(<Harness label={undefined} />);
		expect(container.firstElementChild).toBe(checkbox());
		expect(container.querySelector('[data-testid="boolean-picker-root"]')).toBeNull();
	});
	it('names a bare checkbox by its aria-label', () => {
		render(<Harness label={undefined} aria-label="Stratholme" />);
		expect(screen.getByRole('checkbox', { name: 'Stratholme' })).toBe(checkbox());
	});

	it('shows a mixed box and checks it on a press', async () => {
		render(<Harness indeterminate />);
		expect(checkbox().getAttribute('aria-checked')).toBe('mixed');
		expect(checkbox().hasAttribute('data-indeterminate')).toBe(true);

		fireEvent.click(checkbox());
		expect(changes).toHaveBeenLastCalledWith(true);
	});
});
