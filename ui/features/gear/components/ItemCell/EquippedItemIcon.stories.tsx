import { GemColor, ItemSlot } from '@generated/proto/common';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { makeEquippedItem, wowheadIconUrl } from '@testing/storybook/fixtures/gear';
import { expect, fn, userEvent, within } from 'storybook/test';

import { EquippedItemIcon } from './EquippedItemIcon';
import { GemSocket } from './GemSocket';

const meta = {
	title: 'Features/Gear/ItemCell/EquippedItemIcon',
	component: EquippedItemIcon,
	tags: ['autodocs'],
	args: {
		slot: ItemSlot.ItemSlotHead,
		item: makeEquippedItem(),
		iconUrl: wowheadIconUrl('inv_helmet_25'),
		href: '',
		label: 'Head',
		onOpen: fn(),
	},
	argTypes: { item: { control: false }, sockets: { control: false } },
	decorators: [
		Story => (
			<div className="ui-gear-picker w-120">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof EquippedItemIcon>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithSockets: Story = {
	args: {
		sockets: [GemColor.GemColorMeta, GemColor.GemColorRed].map(color => <GemSocket key={color} socketColor={color} gem={null} />),
	},
	play: async ({ args, canvasElement }) => {
		await expect(within(canvasElement).getAllByTestId('gem-socket-container')).toHaveLength(2);
		await userEvent.click(within(canvasElement).getByTestId('item-picker-icon'));
		await expect(args.onOpen).toHaveBeenCalled();
	},
};

export const EmptySlot: Story = { args: { item: null, iconUrl: '' } };
