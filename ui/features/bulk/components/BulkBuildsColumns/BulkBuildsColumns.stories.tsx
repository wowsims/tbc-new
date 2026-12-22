import type { Meta, StoryObj } from '@storybook/react-vite';
import { buildBundlesProps, bundleListProps, encounterListProps } from '@testing/storybook/fixtures/bulk-builds';

import { BuildBundlesView } from '../BuildBundles';
import { EncounterListView } from '../EncounterList';
import { BulkBuildsColumnsView } from './BulkBuildsColumns';

const meta = {
	title: 'Features/Bulk/BulkBuildsColumns',
	component: BulkBuildsColumnsView,
	tags: ['autodocs'],
	args: {
		builds: <BuildBundlesView {...buildBundlesProps()} />,
		encounters: <EncounterListView {...encounterListProps()} />,
	},
	argTypes: {
		builds: { control: false },
		encounters: { control: false },
	},
} satisfies Meta<typeof BulkBuildsColumnsView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

// Two columns beside the sidebar and the run card, as at 1440 wide.
export const Narrow: Story = {
	decorators: [
		Story => (
			<div className="w-3xl">
				<Story />
			</div>
		),
	],
};

export const Phone: Story = {
	decorators: [
		Story => (
			<div className="w-96">
				<Story />
			</div>
		),
	],
};

const MANY_ENCOUNTERS = [
	'Default',
	'Brutallus',
	'Magtheridon',
	'Baron Geddon',
	'Golemagg the Incinerator',
	'Emperor Dagran Thaurissan',
	'High King Maulgar',
	'Gruul the Dragonkiller',
	'Prince Malchezaar',
	'Three targets',
	'Five targets',
	'Short fight',
].map((name, index) => ({ ref: { name, preset: true }, name, summary: '3:00 ±5s · 1 target', checked: index % 3 === 0, duplicate: false }));

// The encounters under a heading read across the columns their half holds.
export const ManyEncounters: Story = {
	args: { encounters: <EncounterListView {...encounterListProps({ presets: MANY_ENCOUNTERS })} /> },
};

export const EmptyLists: Story = {
	args: {
		builds: <BuildBundlesView {...buildBundlesProps({ list: bundleListProps({ rows: [] }), enchantPicks: [] })} />,
		encounters: <EncounterListView {...encounterListProps({ presets: [], saved: [] })} />,
	},
};
