import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';

import { DropsRailRow } from './DropsRailRow';

const meta = {
	title: 'Features/Bulk/DropsRailRow',
	component: DropsRailRow,
	tags: ['autodocs'],
	args: {
		label: 'The Botanica',
		selected: 4,
		total: 5,
		box: { selected: 4, total: 5 },
		onSelectedChange: fn(),
		expanded: false,
		onClick: fn(),
	},
	decorators: [
		Story => (
			<div className="w-72">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof DropsRailRow>;

export default meta;
type Story = StoryObj<typeof meta>;

// An open parent on the items dialog's rail, with its selected and listed counts.
export const Rail: Story = { args: { active: true } };

// A rail row by slot, which has no chevron, every item of it worn.
export const RailNothingToSelect: Story = { args: { label: 'Hands', selected: 0, total: 0, box: { selected: 0, total: 0 }, expanded: undefined } };
