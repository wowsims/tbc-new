import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { SearchComboBox } from './SearchComboBox';

const FRUIT = ['Apple', 'Apricot', 'Banana'];

const Harness = ({ picked = [], onItemPress }: { picked?: string[]; onItemPress: (item: string, selected: boolean) => void }) => {
	const [query, setQuery] = useState('');
	const needle = query.trim().toLowerCase();
	return (
		<SearchComboBox
			query={query}
			onQueryChange={setQuery}
			groups={[{ key: 'fruit', label: 'Fruit', items: FRUIT.filter(item => item.toLowerCase().includes(needle)) }]}
			itemKey={item => item}
			itemLabel={item => item}
			isItemSelected={item => picked.includes(item)}
			onItemPress={onItemPress}
			renderItem={item => item}
			label="Find fruit"
			minQueryLength={2}
		/>
	);
};

const searchBox = () => screen.getByRole('combobox', { name: 'Find fruit' }) as HTMLInputElement;
const search = (value: string) => fireEvent.input(searchBox(), { target: { value }, inputType: 'insertText' });
const option = (name: string) => screen.getByRole('option', { name });

describe('SearchComboBox', () => {
	it('keeps the list shut and the query in place while the query is below the minimum', async () => {
		render(<Harness onItemPress={vi.fn()} />);

		search('ap');
		expect(screen.getByRole('listbox')).toBeTruthy();

		search('a');
		// Base UI clears the input after the closed list unmounts, a step later.
		await act(() => new Promise(resolve => setTimeout(resolve, 100)));

		expect(screen.queryByRole('listbox')).toBeNull();
		expect(searchBox().value).toBe('a');
	});

	it('reports a pressed option with the state it moves to and leaves the list open', () => {
		const onItemPress = vi.fn();
		render(<Harness picked={['Apricot']} onItemPress={onItemPress} />);
		search('ap');

		expect(option('Apricot').getAttribute('aria-selected')).toBe('true');

		fireEvent.click(option('Apple'));
		expect(onItemPress).toHaveBeenLastCalledWith('Apple', true);

		fireEvent.click(option('Apricot'));
		expect(onItemPress).toHaveBeenLastCalledWith('Apricot', false);

		expect(searchBox().value).toBe('ap');
		expect(searchBox().getAttribute('aria-expanded')).toBe('true');
	});

	it('picks the highlighted option with Enter', () => {
		const onItemPress = vi.fn();
		render(<Harness onItemPress={onItemPress} />);
		search('ap');

		fireEvent.keyDown(searchBox(), { key: 'ArrowDown' });
		fireEvent.keyDown(searchBox(), { key: 'Enter' });

		expect(onItemPress).toHaveBeenCalledWith('Apricot', true);
		expect(searchBox().getAttribute('aria-expanded')).toBe('true');
	});
});
