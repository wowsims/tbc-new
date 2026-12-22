import type { Meta, StoryObj } from '@storybook/react-vite';
import { type DropsRowFixture, dropsRowsFixture } from '@testing/storybook/fixtures/bulk-drops';
import { dropsResultRow } from '@testing/storybook/fixtures/bulk-result-cells';

import { DropsSlotSection } from './DropsSlotSection';

const [cosmos, , centering, , maiden] = dropsRowsFixture();

const meta = {
	title: 'Features/Bulk/DropsSlotSection',
	component: DropsSlotSection<DropsRowFixture>,
	tags: ['autodocs'],
	args: { label: 'Hands', upgrades: 1, chains: [[centering], [maiden]], renderRow: row => dropsResultRow(row) },
	argTypes: { chains: { control: false }, renderRow: { control: false } },
} satisfies Meta<typeof DropsSlotSection<DropsRowFixture>>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** A dual wielder's item in either hand, the two rows tied. The tie group stays inside the box. */
export const WithTieGroup: Story = {
	args: {
		label: 'Weapons',
		chains: [[cosmos, { ...cosmos, label: { ...cosmos.label!, slot: 'Off Hand' }, avg: 779.4 }]],
	},
};

export const NoUpgrade: Story = { args: { upgrades: 0, chains: [[maiden]] } };
