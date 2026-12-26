import type { Meta, StoryObj } from '@storybook/react-vite';
import { CRIT_CAP_INFO } from '@testing/storybook/fixtures/character-stats';
import { Table } from '@ui-kit/Table';

import { CritCapRow } from './CritCapRow';

const meta = {
	title: 'Features/CharacterStats/Components/CritCapRow',
	component: CritCapRow,
	tags: ['autodocs'],
	args: { info: CRIT_CAP_INFO },
	argTypes: { info: { control: false }, offHandInfo: { control: false } },
	decorators: [
		Story => (
			<Table variant="plain" className="max-w-64">
				<tbody>
					<Story />
				</tbody>
			</Table>
		),
	],
} satisfies Meta<typeof CritCapRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const OverCap: Story = { args: { info: { ...CRIT_CAP_INFO, delta: 0.8 } } };

export const BlockAndProcCrit: Story = { args: { info: { ...CRIT_CAP_INFO, block: 5, specOffset: 1.5, critCap: 70.6, delta: -1.9 } } };

export const DualWield: Story = {
	args: { info: { ...CRIT_CAP_INFO, delta: 0.8 }, offHandInfo: { ...CRIT_CAP_INFO, remainingHit: 0, critCap: 78.3, delta: -0.4 } },
};
