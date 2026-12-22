import type { Meta, StoryObj } from '@storybook/react-vite';
import { bulkResultItemCell } from '@testing/storybook/fixtures/bulk-result-cells';
import { fn } from 'storybook/test';

import { BulkResultRowView } from './BulkResultRow';
import { BulkResultTieGroup } from './BulkResultTieGroup';

const meta = {
	title: 'Features/Bulk/BulkResults/Components/BulkResultTieGroup',
	component: BulkResultTieGroup,
	tags: ['autodocs'],
	args: {
		children: [
			<BulkResultRowView
				key="sword"
				showDamage
				avg={1412.37}
				plusMinus={11.8}
				isBase={false}
				delta={{ text: '+42.10 (3.07%)', tone: 'positive' }}
				significance="Difference is not significant (Z = 0.412)."
				onEquip={fn()}>
				{bulkResultItemCell('inv_sword_74', 'Spiteblade', 115, 'Main Hand')}
			</BulkResultRowView>,
			<BulkResultRowView
				key="ring"
				showDamage
				avg={1409.91}
				plusMinus={11.6}
				isBase={false}
				delta={{ text: '+39.64 (2.89%)', tone: 'positive' }}
				significance="Difference is not significant (Z = 0.412)."
				onEquip={fn()}>
				{bulkResultItemCell('inv_jewelry_ring_ahnqiraj_05', 'Ring of a Thousand Marks', 125, 'Ring 1')}
			</BulkResultRowView>,
		],
	},
	argTypes: { children: { control: false } },
} satisfies Meta<typeof BulkResultTieGroup>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
