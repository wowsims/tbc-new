import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ToggleGroup } from './ToggleGroup';

const OPTIONS = [
	{ value: 'one', label: 'One' },
	{ value: 'two', label: 'Two' },
	{ value: 'three', label: 'Three' },
] as const;

const mount = (value: 'one' | 'two' | 'three') => {
	const onChange = vi.fn();
	return { onChange, ...render(<ToggleGroup options={OPTIONS} value={value} onChange={onChange} aria-label="Pick one" />) };
};

const pressed = () => screen.getAllByRole('button').map(button => button.getAttribute('aria-pressed'));

describe('ToggleGroup', () => {
	it('presses the option it is given, not the one that was clicked last', () => {
		const { onChange } = mount('two');

		expect(pressed()).toEqual(['false', 'true', 'false']);
		fireEvent.click(screen.getByRole('button', { name: 'Three' }));
		expect(onChange).toHaveBeenCalledWith('three');
		expect(pressed()).toEqual(['false', 'true', 'false']);
	});

	it('reports nothing for the option already pressed', () => {
		const { onChange } = mount('one');

		fireEvent.click(screen.getByRole('button', { name: 'One' }));
		expect(onChange).not.toHaveBeenCalled();
	});
});
