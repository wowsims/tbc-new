import { SimHostProvider } from '@sim/context/SimHostContext';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { makeStatConstraintsHost } from '@testing/storybook/fixtures/bulk-constraints';
import { type ReactNode, useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';

import { BulkStatConstraints } from './BulkStatConstraints';

const Host = ({ empty, children }: { empty: boolean; children: ReactNode }) => {
	const [host] = useState(() => makeStatConstraintsHost(empty ? [] : undefined));
	return <SimHostProvider host={host}>{children}</SimHostProvider>;
};

const meta = {
	title: 'Features/Bulk/BulkStatConstraints',
	component: BulkStatConstraints,
	tags: ['autodocs'],
	decorators: [
		(Story, { parameters }) => (
			<Host empty={parameters.empty === true}>
				<div className="w-full max-w-96">
					<Story />
				</div>
			</Host>
		),
	],
} satisfies Meta<typeof BulkStatConstraints>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Empty: Story = { parameters: { empty: true } };

export const AddRow: Story = {
	parameters: { empty: true },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByTestId('bulk-stat-constraints-add'));
		await expect(canvas.getAllByTestId('bulk-stat-constraints-row')).toHaveLength(1);
	},
};
