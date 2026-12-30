import { PrecisionMetric } from '@generated/proto/api';
import type { Meta, StoryObj } from '@storybook/react-vite';

import { BulkOtherMetrics } from './BulkOtherMetrics';

const significant = { z: 6.2, isDiff: true };

const meta = {
	title: 'Features/Bulk/BulkOtherMetrics',
	component: BulkOtherMetrics,
	tags: ['autodocs'],
	args: {
		metrics: [
			{ metric: PrecisionMetric.PrecisionMetricTps, baselineAvg: 1210.4, avg: 1234.5, plusMinus: 3.1, diff: 24.1, significance: significant },
			{ metric: PrecisionMetric.PrecisionMetricDtps, baselineAvg: 402.6, avg: 396.2, plusMinus: 1.4, diff: -6.4, significance: significant },
			{ metric: PrecisionMetric.PrecisionMetricTmi, baselineAvg: 58.1, avg: 58.4, plusMinus: 0.6, diff: 0.3, significance: { z: 0.9, isDiff: false } },
		],
	},
	argTypes: { metrics: { control: 'object' } },
	decorators: [
		Story => (
			<div className="w-52">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof BulkOtherMetrics>;

export default meta;
type Story = StoryObj<typeof meta>;

/** More threat and less damage taken read as gains. The TMI difference is within its error, so it has no colour. */
export const Default: Story = {};

/** The current gear's row. */
export const CurrentGear: Story = { args: { isBase: true } };

/** Outdated results. */
export const NoColor: Story = { args: { noColor: true } };
