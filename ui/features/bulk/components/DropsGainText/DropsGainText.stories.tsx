import type { Meta, StoryObj } from '@storybook/react-vite';

import { DropsGainText } from './DropsGainText';

const meta = {
	title: 'Features/Bulk/DropsGainText',
	component: DropsGainText,
	tags: ['autodocs'],
	args: { pct: 4, value: 780 },
	argTypes: { tone: { control: 'inline-radio', options: ['positive', 'muted'] } },
} satisfies Meta<typeof DropsGainText>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** A combined gain with its margin. */
export const WithMargin: Story = { args: { pct: 2.43, marginPct: 0.12, value: 768.2 } };

/** A gain within its margin. */
export const Unproven: Story = { args: { pct: 0.06, marginPct: 0.11, value: 752.1, tone: 'muted' } };
