import { ItemSlot } from '@generated/proto/common';
import { Gear } from '@sim/proto/gear';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { makeEquippedItem, makeGemmedHelm } from '@testing/storybook/fixtures/gear';
import { withSimHost } from '@testing/storybook/fixtures/models';
import { expect, fireEvent, fn, within } from 'storybook/test';

import { BulkGearSetMenuView } from '../BulkGearSetMenu';
import { BulkGearStripView } from './BulkGearStrip';

const PARTIAL_GEAR = new Gear({
	[ItemSlot.ItemSlotMainHand]: makeEquippedItem(),
	[ItemSlot.ItemSlotHands]: makeEquippedItem({ item: { id: 29020, name: 'Warbringer Gauntlets', icon: 'inv_gauntlets_28' } }),
});

const GEAR_SETS = <BulkGearSetMenuView presets={[{ key: 'fury', label: 'Pre-BiS (Fury)', active: true, onSelect: fn() }]} saved={[]} />;

const meta = {
	title: 'Features/Bulk/BulkGearStrip',
	component: BulkGearStripView,
	tags: ['autodocs'],
	// The strip's item tooltips read the sim.
	decorators: [withSimHost()],
	args: { gear: PARTIAL_GEAR, frozenSlots: [], onOpen: fn(), gearSets: GEAR_SETS },
	argTypes: { gear: { control: false }, gearSets: { control: false } },
} satisfies Meta<typeof BulkGearStripView>;

export default meta;
type Story = StoryObj<typeof meta>;

/** As wide as the sidebar on a laptop: six icons per row. */
export const Narrow: Story = {
	decorators: [
		Story => (
			<div className="w-62">
				<Story />
			</div>
		),
	],
	play: async ({ args, canvasElement }) => {
		// A click without the hover: the empty slot's tooltip opening on hover would land after the story ends.
		fireEvent.click(within(canvasElement).getAllByTestId('bulk-gear-strip-icon')[2]);
		await expect(args.onOpen).toHaveBeenCalledWith(ItemSlot.ItemSlotShoulder);
	},
};

/** The main hand is frozen: its icon carries the lock. */
export const FrozenSlot: Story = {
	args: { frozenSlots: [ItemSlot.ItemSlotMainHand] },
	decorators: Narrow.decorators,
};

/** As wide as the sidebar on a large screen: nine icons per row. */
export const Wide: Story = {
	decorators: [
		Story => (
			<div className="w-84">
				<Story />
			</div>
		),
	],
};

/** A socketed item draws its sockets and gems over its icon. */
export const Gemmed: Story = {
	args: { gear: new Gear({ [ItemSlot.ItemSlotHead]: makeGemmedHelm() }) },
	decorators: Narrow.decorators,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getAllByTestId('gem-socket-container')).toHaveLength(2);
		await expect(canvas.getAllByTestId('gem-icon')).toHaveLength(2);
	},
};
