import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { MultiComboBox } from './MultiComboBox';
import type { MultiComboBoxProps } from './types';

type HarnessProps = Partial<Omit<MultiComboBoxProps, 'value' | 'onChange'>> & {
	initial?: Array<number>;
};

const Harness = ({ initial = [], ...props }: HarnessProps) => {
	const [value, setValue] = useState(initial);
	return (
		<MultiComboBox
			id="fruit"
			label="Fruit"
			placeholder="Pick fruit"
			emptyText="Nothing matches"
			removeLabel="Remove"
			openLabel="Show all"
			values={[
				{ name: 'Apple', value: 1 },
				{ name: 'Banana', value: 2 },
				{ name: 'Cherry', value: 3 },
			]}
			{...props}
			value={value}
			onChange={setValue}
		/>
	);
};

const chips = () => screen.queryAllByTestId('multi-combo-box-chip').map(chip => chip.textContent);

describe('MultiComboBox', () => {
	it('keeps its picks in view while disabled, with no way to remove one', () => {
		render(<Harness initial={[1, 3]} disabled />);

		expect(chips()).toEqual(['Apple', 'Cherry']);
		for (const chip of screen.getAllByTestId('multi-combo-box-chip')) {
			expect(chip.hasAttribute('data-disabled')).toBe(false);
			expect(chip.getAttribute('aria-disabled')).toBe('true');
		}
		expect(screen.queryAllByRole('button', { name: 'Remove' })).toEqual([]);
	});

	it('shows a single pick in the field, swaps it on the next pick and keeps it when the field is emptied', async () => {
		render(<Harness initial={[1]} single />);
		const input = screen.getByTestId('multi-combo-box-input') as HTMLInputElement;
		expect(input.value).toBe('Apple');

		fireEvent.click(screen.getByTestId('multi-combo-box-trigger'));
		expect(screen.getAllByRole('option')).toHaveLength(3);
		fireEvent.change(input, { target: { value: 'che' } });
		fireEvent.click(screen.getByRole('option'));
		expect(input.value).toBe('Cherry');
		expect(chips()).toEqual([]);

		fireEvent.change(input, { target: { value: '' } });
		expect(input.value).toBe('');
		fireEvent.keyDown(input, { key: 'Escape' });
		await waitFor(() => expect(input.value).toBe('Cherry'));
	});

	it('lists options under their headings and drops a heading the query leaves empty', () => {
		const headed = () =>
			within(screen.getByTestId('multi-combo-box-list'))
				.getAllByRole('group')
				.map(group => group.textContent);
		render(
			<Harness
				single
				values={[
					{ name: 'Any', value: 0 },
					{ name: 'Apple', value: 1, group: 'Fruit' },
					{ name: 'Cherry', value: 3, group: 'Fruit' },
					{ name: 'Almond', value: 4, group: 'Nuts' },
				]}
			/>,
		);

		fireEvent.click(screen.getByTestId('multi-combo-box-trigger'));
		expect(screen.getAllByRole('option').map(option => option.textContent)).toEqual(['Any', 'Apple', 'Cherry', 'Almond']);
		expect(headed()).toEqual(['Any', 'FruitAppleCherry', 'NutsAlmond']);

		fireEvent.change(screen.getByTestId('multi-combo-box-input'), { target: { value: 'che' } });
		expect(headed()).toEqual(['FruitCherry']);
	});
});

vi.mock('@ui-kit/hooks/usePortalContainer', () => ({ usePortalContainer: () => null }));
