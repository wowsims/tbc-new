import type { Meta, StoryObj } from '@storybook/react-vite';

import { BulkGemLine } from './BulkGemLine';

const meta = {
	title: 'Features/Bulk/BulkGemLine',
	component: BulkGemLine,
	tags: ['autodocs'],
	args: { gems: ['1× Relentless Earthstorm Diamond', '3× Bold Living Ruby'] },
} satisfies Meta<typeof BulkGemLine>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** A whole set's gems wrap under its item names. */
export const Wrapping: Story = {
	args: {
		gems: ['1× Relentless Earthstorm Diamond', '6× Bold Living Ruby', '2× Inscribed Noble Topaz', '1× Rigid Dawnstone'],
	},
	decorators: [
		Story => (
			<div className="w-48">
				<Story />
			</div>
		),
	],
};
