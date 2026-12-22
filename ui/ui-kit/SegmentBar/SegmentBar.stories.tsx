import type { Meta, StoryObj } from '@storybook/react-vite';

import { SegmentBar } from './SegmentBar';

const meta = {
	title: 'Kit/SegmentBar',
	component: SegmentBar,
	tags: ['autodocs'],
	args: {
		summary: '3:00 ±5 s',
		segments: [
			{ left: 65, width: 15, tone: 'warning', label: '35%' },
			{ left: 80, width: 20, tone: 'danger', label: '20%' },
		],
		ticks: [
			{ left: 0, label: '0:00' },
			{ left: 33.33, label: '1:00' },
			{ left: 66.67, label: '2:00' },
			{ left: 100, label: '3:00' },
		],
	},
	argTypes: { summary: { control: 'text' }, segments: { control: false }, ticks: { control: false } },
	render: args => (
		<div className="w-md p-2">
			<SegmentBar {...args} />
		</div>
	),
} satisfies Meta<typeof SegmentBar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** With neither a summary nor a labelled segment, no row sits above the bar. */
export const BarOnly: Story = {
	args: {
		summary: undefined,
		segments: [
			{ left: 10, width: 20, tone: 'warning' },
			{ left: 50, width: 10, tone: 'danger' },
		],
	},
};

/** A legend with no summary keeps to the right. */
export const LegendOnly: Story = {
	args: { summary: undefined },
};

export const Empty: Story = {
	args: { summary: undefined, segments: [], ticks: [{ left: 0, label: '0:00' }] },
};
