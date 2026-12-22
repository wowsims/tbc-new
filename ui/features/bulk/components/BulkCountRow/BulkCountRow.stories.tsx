import type { Meta, StoryObj } from '@storybook/react-vite';

import { BULK_COUNT_LIST_CLASS, BulkCountRow } from './BulkCountRow';

const meta = {
	title: 'Features/Bulk/BulkCountRow',
	component: BulkCountRow,
	tags: ['autodocs'],
	args: { label: 'Combinations', value: 1200, pending: false, testId: 'bulk-combinations' },
	decorators: [
		Story => (
			<div className="w-80">
				<dl className={BULK_COUNT_LIST_CLASS}>
					<Story />
				</dl>
			</div>
		),
	],
} satisfies Meta<typeof BulkCountRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Pending: Story = { args: { pending: true } };

/** A help icon after the label, laid out like the Minimum iterations row. */
export const WithHelp: Story = { args: { help: 'How the count is made.' } };
