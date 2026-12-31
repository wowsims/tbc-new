import type { Meta, StoryObj } from '@storybook/react-vite';

import { BulkCountError } from './BulkCountError';

const meta = {
	title: 'Features/Bulk/BulkCountRow/BulkCountError',
	component: BulkCountError,
	tags: ['autodocs'],
	args: { error: 'No equippable pair of items available for grouped bulk slot 11.' },
	decorators: [
		Story => (
			<div className="w-80">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof BulkCountError>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
