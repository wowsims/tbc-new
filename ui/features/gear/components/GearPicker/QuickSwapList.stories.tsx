import type { Meta, StoryObj } from '@storybook/react-vite';
import { makeGemmedHelm } from '@testing/storybook/fixtures/gear';
import { makeUIEnchant } from '@testing/storybook/fixtures/protos';
import { expect, fn, userEvent, within } from 'storybook/test';

import { QuickSwapList } from './QuickSwapList';

const meta = {
	title: 'Features/Gear/GearPicker/Components/QuickSwapList',
	component: QuickSwapList,
	tags: ['autodocs'],
	args: {
		title: 'Favorite Enchants',
		emptyMessage: 'Favorite enchants to see them here.',
		entries: [],
		onItemClick: fn(),
		footerButton: { label: 'Open Enchants', onClick: fn() },
	},
	argTypes: { entries: { control: false } },
	decorators: [
		Story => (
			<div className="w-54 bg-gray-900">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof QuickSwapList>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {
	play: async ({ args, canvasElement }) => {
		await userEvent.click(within(canvasElement).getByRole('button', { name: 'Open Enchants' }));
		await expect(args.footerButton.onClick).toHaveBeenCalledOnce();
	},
};

export const FavouriteGems: Story = {
	args: {
		title: 'Favorite Gems',
		emptyMessage: 'Favorite gems to see them here.',
		entries: makeGemmedHelm().gems.flatMap((gem, index) => (gem ? [{ item: gem, active: index === 1 }] : [])),
		footerButton: { label: 'Open Gems', onClick: fn() },
	},
	parameters: { smoke: false, smokeReason: 'ActionId.fill() needs the item database' },
};

export const FavouriteEnchants: Story = {
	args: { entries: [{ item: makeUIEnchant(), active: true }] },
	parameters: { smoke: false, smokeReason: 'ActionId.fill() needs the item database' },
};
