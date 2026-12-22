import { GemColor, ItemSlot } from '@generated/proto/common';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { makeEquippedItem, makeGemmedHelm, wowheadIconUrl } from '@testing/storybook/fixtures/gear';
import { makeUIEnchant } from '@testing/storybook/fixtures/protos';
import { expect, fn, userEvent, within } from 'storybook/test';

import { SelectorModalTabs } from '../../types';
import { ItemNoticeIconView } from '../GearPicker/ItemNoticeIcon';
import { GemSocket } from './GemSocket';
import { ItemDetailCellView } from './ItemDetailCell';

const meta = {
	title: 'Features/Gear/ItemCell/ItemDetailCell',
	component: ItemDetailCellView,
	tags: ['autodocs'],
	args: {
		slot: ItemSlot.ItemSlotMainHand,
		item: makeEquippedItem(),
		iconUrl: wowheadIconUrl('inv_sword_39'),
		href: '',
		onOpen: fn(),
	},
	argTypes: {
		item: { control: false },
		sockets: { control: false },
		notice: { control: false },
		enchantNotice: { control: false },
		extraLabels: { control: false },
		action: { control: false },
	},
	decorators: [
		Story => (
			<div className="ui-gear-picker w-120">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof ItemDetailCellView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Equipped: Story = {
	play: async ({ args, canvasElement }) => {
		await userEvent.click(within(canvasElement).getByTestId('item-picker-name-container'));
		await expect(args.onOpen).toHaveBeenCalledWith(SelectorModalTabs.Items);
	},
};

const sockets = [GemColor.GemColorMeta, GemColor.GemColorRed].map(color => <GemSocket key={color} socketColor={color} gem={null} />);

export const EmptySockets: Story = { args: { slot: ItemSlot.ItemSlotHead, item: makeGemmedHelm(), iconUrl: wowheadIconUrl('inv_helmet_58'), sockets } };

export const RightColumnSockets: Story = {
	args: { ...EmptySockets.args, align: 'end' },
	decorators: [
		Story => (
			<div className="*:flex-row-reverse">
				<Story />
			</div>
		),
	],
};

export const EmptySlot: Story = { args: { item: null, iconUrl: '' } };

export const RightColumn: Story = {
	args: { align: 'end', slot: ItemSlot.ItemSlotHands, item: null, iconUrl: '' },
	decorators: [
		Story => (
			<div className="*:flex-row-reverse">
				<Story />
			</div>
		),
	],
};

export const Enchanted: Story = {
	args: { item: makeEquippedItem({ enchant: makeUIEnchant() }) },
	parameters: { smoke: false, smokeReason: 'The enchant label fetches /tbc/assets/enchants/descriptions.json' },
};

export const EnchantWithNotice: Story = {
	args: {
		item: makeEquippedItem({ enchant: makeUIEnchant() }),
		enchantNotice: <ItemNoticeIconView level="warning">This enchant effect (on-use or proc) is not implemented!</ItemNoticeIconView>,
	},
	parameters: { smoke: false, smokeReason: 'The enchant label fetches /tbc/assets/enchants/descriptions.json' },
};
