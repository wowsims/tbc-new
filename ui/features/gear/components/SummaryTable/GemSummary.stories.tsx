import { ItemSlot } from '@generated/proto/common';
import { Gear } from '@sim/proto/gear';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { makeGemmedHelm } from '@testing/storybook/fixtures/gear';
import { withSimHost } from '@testing/storybook/fixtures/models';
import { expect, fn, userEvent, within } from 'storybook/test';

import { GemSummary } from './GemSummary';

const setGear = fn();
const gemmedGear = new Gear({ [ItemSlot.ItemSlotHead]: makeGemmedHelm() });

const meta = {
	title: 'Features/Gear/SummaryTable/GemSummary',
	component: GemSummary,
	tags: ['autodocs'],
	decorators: [withSimHost({ playerSlice: { gear: gemmedGear }, player: { canDualWield2H: () => false, setGear } })],
} satisfies Meta<typeof GemSummary>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	play: async ({ canvasElement }) => {
		setGear.mockClear();
		await userEvent.click(within(canvasElement).getByTestId('summary-table-reset-button'));
		await expect(setGear).toHaveBeenCalledOnce();
	},
};
