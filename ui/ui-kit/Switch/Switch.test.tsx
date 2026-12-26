import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { Switch, type SwitchProps } from './Switch';

const mount = (props: Partial<SwitchProps> = {}) => {
	const onChange = vi.fn();
	render(<Switch value={false} onChange={onChange} label="Static" {...props} />);
	return { onChange, root: screen.getByTestId('switch'), control: screen.getByRole('switch') };
};

describe('Switch', () => {
	it('is named by its label and reports the flipped value on a click of the label', () => {
		const { onChange } = mount();

		fireEvent.click(screen.getByText('Static'));
		expect(onChange).toHaveBeenCalledWith(true);
		expect(screen.getByRole('switch', { name: 'Static' }).getAttribute('aria-checked')).toBe('false');
	});

	it('shows the value it is given', () => {
		const { control } = mount({ value: true });

		expect(control.getAttribute('aria-checked')).toBe('true');
	});

	it('defaults to the label after the track, small, in the accent tone', () => {
		const { root } = mount();

		expect([root.dataset.labelPlacement, root.dataset.size, root.dataset.tone]).toEqual(['end', 'sm', 'accent']);
	});

	it('carries the label placement, size and tone it is given', () => {
		const { root } = mount({ labelPlacement: 'start', size: 'xs', tone: 'neutral' });

		expect([root.dataset.labelPlacement, root.dataset.size, root.dataset.tone]).toEqual(['start', 'xs', 'neutral']);
	});

	it('reports nothing while disabled', () => {
		const { onChange, control } = mount({ disabled: true });

		fireEvent.click(control);
		expect(onChange).not.toHaveBeenCalled();
	});

	it('takes an aria-label when it has no visible label', () => {
		mount({ label: undefined, 'aria-label': 'Static values' });

		expect(screen.getByRole('switch', { name: 'Static values' })).toBe(screen.getByTestId('switch-control'));
	});
});
