import type { Meta, StoryObj } from '@storybook/react-vite';
import { Table, TableCell, TableRow } from '@ui-kit/Table';

import { ProgressStatusCell, ProgressStatusHeaderCell } from './ProgressStatusCell';

const meta = {
	title: 'Kit/ProgressStatusCell',
	component: ProgressStatusCell,
	tags: ['autodocs'],
	args: { state: 'running', progress: 0.4, label: 'Hit progress', spinnerTestId: 'story-spinner', lineTestId: 'story-line' },
	decorators: [
		(Story, { args }) => (
			<div className="w-64 bg-surface p-4">
				<Table dense flush size="sm" variant="rows">
					<thead>
						<TableRow>
							<th />
							<ProgressStatusHeaderCell />
						</TableRow>
					</thead>
					<tbody>
						<TableRow className="relative" data-state={args.state}>
							<TableCell>Hit</TableCell>
							<Story />
						</TableRow>
					</tbody>
				</Table>
			</div>
		),
	],
} satisfies Meta<typeof ProgressStatusCell>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Running: Story = {};

export const Done: Story = { args: { state: 'done', progress: 1 } };

export const Pending: Story = { args: { state: 'pending', progress: 0, pendingLabel: 'Pending' } };
