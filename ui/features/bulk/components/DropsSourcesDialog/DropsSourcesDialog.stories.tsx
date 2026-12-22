import type { Meta, StoryObj } from '@storybook/react-vite';
import { BOTANICA, dropsAllSourcesTreeFixture, FREYWINN, IRON_HAND, MECHANAR, SARANNIS, WARP_SPLINTER } from '@testing/storybook/fixtures/bulk-drops';
import { expect, fn, userEvent, within } from 'storybook/test';

import { DropsSourcesDialogView } from './DropsSourcesDialog';

const meta = {
	title: 'Features/Bulk/DropsSourcesDialog',
	component: DropsSourcesDialogView,
	tags: ['autodocs'],
	args: {
		open: true,
		onOpenChange: fn(),
		target: 'drop_dungeon',
		tree: dropsAllSourcesTreeFixture(),
		selectedKeys: new Set([
			`drop:${BOTANICA}:${WARP_SPLINTER}`,
			`drop:${BOTANICA}:${SARANNIS}`,
			`drop:${MECHANAR}:${IRON_HAND}`,
			'drop:0:other:World Drop',
		]),
		onNodeSelectedChange: fn(),
	},
	argTypes: { tree: { control: false }, selectedKeys: { control: false } },
} satisfies Meta<typeof DropsSourcesDialogView>;

export default meta;
type Story = StoryObj<typeof meta>;

// Opened from the Dungeons chip, with both dungeons partly selected.
export const Default: Story = {};

// Opened with no target: the first tab, Raids.
export const FirstTab: Story = { args: { target: null } };

// Opened from The Botanica's chip: its tile starts with its bosses folded out, and its box has focus.
export const FromChip: Story = { args: { target: `drop:${BOTANICA}` } };

export const NothingSelected: Story = { args: { selectedKeys: new Set() } };

// The Botanica wholly selected, The Mechanar not at all: each tile's box in its two other states.
export const ZoneSelected: Story = {
	args: { selectedKeys: new Set([WARP_SPLINTER, SARANNIS, FREYWINN].map(npc => `drop:${BOTANICA}:${npc}`)) },
	play: async ({ args, canvasElement }) => {
		const dialog = within(canvasElement.ownerDocument.body);
		const botanica = dialog.getByText('The Botanica').closest<HTMLElement>('[data-testid="check-tile"]')!;
		await expect(within(botanica).getByRole('checkbox').getAttribute('aria-checked')).toBe('true');
		await userEvent.click(dialog.getByText('The Mechanar'));
		await expect(args.onNodeSelectedChange).toHaveBeenLastCalledWith(expect.objectContaining({ label: 'The Mechanar' }), true);
	},
};

// A phone's width: the dialog fills the screen and the tiles stack in one column.
export const Phone: Story = { globals: { viewport: { value: 'mobile1', isRotated: false } } };

export const NoSources: Story = { args: { tree: [] } };
