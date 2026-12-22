import type { Meta, StoryObj } from '@storybook/react-vite';
import { SummaryTableRow } from '@ui-kit/SummaryTableRow';
import { fn } from 'storybook/test';

import { SummaryTable } from './SummaryTable';

const meta = {
	title: 'Features/Gear/SummaryTable/SummaryTable',
	component: SummaryTable,
	tags: ['autodocs'],
	args: {
		title: 'Gem Summary',
		modifier: 'summary-table--gems',
		empty: false,
		reset: { label: 'Reset Gems', onReset: fn() },
		children: (
			<>
				<SummaryTableRow>
					<div>Bold Living Ruby</div>
					<div>5</div>
				</SummaryTableRow>
				<SummaryTableRow>
					<div>Glinting Noble Topaz</div>
					<div>2</div>
				</SummaryTableRow>
			</>
		),
	},
	argTypes: { children: { control: false } },
} satisfies Meta<typeof SummaryTable>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
