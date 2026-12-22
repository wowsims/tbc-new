import i18n from '@i18n/config';
import type { Meta, StoryObj } from '@storybook/react-vite';
import {
	BOTANICA,
	dropsQuickPicksFixture,
	dropsTreeFixture,
	IRON_HAND,
	KARAZHAN,
	MALCHEZAAR,
	MECHANAR,
	SARANNIS,
	WARP_SPLINTER,
} from '@testing/storybook/fixtures/bulk-drops';
import { expect, fn, screen, userEvent, within } from 'storybook/test';

import { DropsSourcesView } from './DropsSources';

const meta = {
	title: 'Features/Bulk/DropsSources',
	component: DropsSourcesView,
	tags: ['autodocs'],
	args: {
		tree: dropsTreeFixture(),
		selectedKeys: new Set<string>(),
		onNodeSelectedChange: fn(),
		quickPicks: dropsQuickPicksFixture(),
		onQuickPick: fn(),
		onBrowse: fn(),
		items: 0,
		searchRef: { current: null },
	},
	argTypes: { tree: { control: false }, selectedKeys: { control: false }, searchRef: { control: false } },
	decorators: [
		Story => (
			<div className="w-full max-w-96">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof DropsSourcesView>;

export default meta;
type Story = StoryObj<typeof meta>;

// Nothing selected: the line under the search points at the ways to select.
export const Default: Story = {};

// Two of the three Botanica bosses, one of the two Mechanar bosses and the only raid boss: each dungeon as one
// chip with its count, and Raids as one chip. The header counts the six items they hold.
export const Selected: Story = {
	args: {
		selectedKeys: new Set([
			`drop:${BOTANICA}:${WARP_SPLINTER}`,
			`drop:${BOTANICA}:${SARANNIS}`,
			`drop:${MECHANAR}:${IRON_HAND}`,
			`drop:${KARAZHAN}:${MALCHEZAAR}`,
		]),
		items: 6,
	},
};

export const Empty: Story = { args: { tree: [], quickPicks: [] } };

// Two of the Botanica's three bosses selected: Sarannis's hit reads selected, the Botanica's partly selected and Iron-Hand's not.
export const Search: Story = {
	args: { selectedKeys: new Set([`drop:${BOTANICA}:${WARP_SPLINTER}`, `drop:${BOTANICA}:${SARANNIS}`]), items: 4 },
	play: async ({ canvasElement }) => {
		await userEvent.type(within(canvasElement).getByRole('combobox'), 'an');
		const options = await screen.findAllByRole('option');
		const hit = (label: string) => options.find(option => option.textContent.startsWith(label))?.getAttribute('aria-selected');
		await expect(hit('Commander Sarannis')).toBe('true');
		await expect(hit('The Botanica')).toBe('false');
		await expect(hit('Gatewatcher Iron-Hand')).toBe('false');
	},
};

export const SearchNoMatch: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.type(within(canvasElement).getByRole('combobox'), 'zzz');
		await expect(await screen.findByText(i18n.t('bulk_tab.drops.setup.search_sources_empty'))).toBeTruthy();
	},
};
