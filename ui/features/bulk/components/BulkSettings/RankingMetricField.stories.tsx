import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';

import { RankingMetricField } from './RankingMetricField';

const meta = {
	title: 'Features/Bulk/BulkSettings/RankingMetricField',
	component: RankingMetricField,
	tags: ['autodocs'],
	args: { options: ['dps', 'tps', 'dtps', 'tmi'], value: 'dps', disabled: false, onChange: fn() },
} satisfies Meta<typeof RankingMetricField>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A tank with threat metrics shown. */
export const Default: Story = {};

/** A healing spec with healing and threat metrics shown is offered DPS, HPS and TPS, and a press reports the metric. */
export const Healer: Story = {
	args: { options: ['dps', 'hps', 'tps'], value: 'tps' },
	play: async ({ canvasElement, args }) => {
		const buttons = within(within(canvasElement).getByTestId('bulk-ranking-metric')).getAllByRole('button');
		await expect(buttons.map(button => button.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'true']);
		await userEvent.click(buttons[1]);
		await expect(args.onChange).toHaveBeenCalledWith('hps');
	},
};

export const Running: Story = { args: { disabled: true } };
