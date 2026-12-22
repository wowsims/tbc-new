import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, fn, screen, userEvent, within } from 'storybook/test';

import { SearchComboBox } from './SearchComboBox';
import type { SearchComboBoxProps } from './types';

const PRODUCE = [
	{ key: 'fruit', label: 'Fruit', items: ['Apple', 'Banana', 'Cherry', 'Grape', 'Orange', 'Pear'] },
	{ key: 'vegetables', label: 'Vegetables', items: ['Carrot', 'Garlic', 'Onion', 'Pepper', 'Spinach'] },
];

type StoryProps = Omit<SearchComboBoxProps<string>, 'query' | 'onQueryChange' | 'groups' | 'isItemSelected'> & { picked?: string[] };

const SearchComboBoxStory = ({ picked: initialPicked = [], onItemPress, ...props }: StoryProps) => {
	const [query, setQuery] = useState('');
	const [picked, setPicked] = useState(initialPicked);
	const needle = query.trim().toLowerCase();
	const groups = PRODUCE.map(group => ({ ...group, items: group.items.filter(item => item.toLowerCase().includes(needle)) })).filter(
		group => group.items.length > 0,
	);
	return (
		<SearchComboBox
			{...props}
			query={query}
			onQueryChange={setQuery}
			groups={groups}
			isItemSelected={item => picked.includes(item)}
			onItemPress={(item, selected) => {
				setPicked(selected ? [...picked, item] : picked.filter(other => other !== item));
				onItemPress(item, selected);
			}}
		/>
	);
};

const meta = {
	title: 'Kit/SearchComboBox',
	component: SearchComboBoxStory,
	tags: ['autodocs'],
	args: {
		label: 'Find produce',
		placeholder: 'Find a fruit or vegetable',
		emptyText: 'Nothing matches.',
		icon: 'magnifying-glass',
		minQueryLength: 2,
		itemKey: item => item,
		itemLabel: item => item,
		renderItem: item => <span className="min-w-0 grow truncate">{item}</span>,
		onItemPress: fn(),
	},
	argTypes: {
		itemKey: { control: false },
		itemLabel: { control: false },
		renderItem: { control: false },
		inputRef: { control: false },
		picked: { control: false },
	},
	decorators: [
		Story => (
			<div className="w-full max-w-96">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof SearchComboBoxStory>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const WithoutIcon: Story = { args: { icon: undefined } };

// Both groups match, and a press picks an option and leaves the list open for the next.
export const Search: Story = {
	args: { picked: ['Garlic'] },
	play: async ({ args, canvasElement }) => {
		await userEvent.type(within(canvasElement).getByRole('combobox'), 'ar');
		const options = await screen.findAllByRole('option');
		await expect(options.map(option => option.textContent)).toEqual(['Pear', 'Carrot', 'Garlic']);
		await expect(screen.getByRole('group', { name: 'Vegetables' })).toBeTruthy();
		await expect(options[2].getAttribute('aria-selected')).toBe('true');
		await userEvent.click(options[0]);
		await expect(args.onItemPress).toHaveBeenCalledWith('Pear', true);
		await expect(screen.getByRole('listbox')).toBeTruthy();
	},
};

export const NoMatch: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.type(within(canvasElement).getByRole('combobox'), 'zz');
		await expect(await screen.findByText('Nothing matches.')).toBeTruthy();
	},
};
