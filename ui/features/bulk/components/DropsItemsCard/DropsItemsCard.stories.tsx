import type { Meta, StoryObj } from '@storybook/react-vite';
import { DESELECTED_ITEM_ID, DRACORIAN, dropsItemListFixture } from '@testing/storybook/fixtures/bulk-drops';
import { fn } from 'storybook/test';

import { DropsItemsCardView } from './DropsItemsCard';

const meta = {
	title: 'Features/Bulk/DropsItemsCard',
	component: DropsItemsCardView,
	tags: ['autodocs'],
	args: { list: dropsItemListFixture(), hidden: new Set(), onChoose: fn(), onShowHidden: fn(), onClear: fn() },
	argTypes: { list: { control: false } },
	decorators: [
		Story => (
			<div className="w-full max-w-170">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof DropsItemsCardView>;

export default meta;
type Story = StoryObj<typeof meta>;

// The selected count leaves out the worn item and the deselected one. Each slot the list reaches gets a tile with its selected count.
export const Default: Story = {};

// Two gauntlets fail the dialog's filters, one of them selected. The line counts both, and the Hands tile's tooltip adds the count.
export const HiddenByFilters: Story = { args: { hidden: new Set([DRACORIAN, DESELECTED_ITEM_ID]) } };

// No source selected: the button waits for a first item.
export const Empty: Story = { args: { list: { ...dropsItemListFixture(), items: [] } } };
