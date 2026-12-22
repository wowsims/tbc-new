import { ArmorType } from '@generated/proto/common';
import { DatabaseFilters } from '@generated/proto/ui';
import { PlayerSpecs } from '@sim/player/specs';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { dropsItemListFixture, dropsNamesFixture } from '@testing/storybook/fixtures/bulk-drops';
import { fn } from 'storybook/test';

import { dropsDefaultFilters, dropsHiddenIds } from '../../model/drops/filters';
import { dropsOtherSources } from '../../model/drops/rail';
import { DropsItemsList } from './DropsItemsList';

const list = dropsItemListFixture();
const names = dropsNamesFixture();
const filters = dropsDefaultFilters(PlayerSpecs.getPlayerClass(PlayerSpecs.DpsWarrior));
const hiddenIds = dropsHiddenIds(list, DatabaseFilters.create({ ...filters, armorTypes: [ArmorType.ArmorTypeMail] }));
const shown = list.items.filter(entry => !hiddenIds.has(entry.item.id));
const hidden = list.items.filter(entry => hiddenIds.has(entry.item.id));

const meta = {
	title: 'Features/Bulk/DropsItemsDialog/DropsItemsList',
	component: DropsItemsList,
	tags: ['autodocs'],
	args: {
		shown: list.items,
		hidden: [],
		sheetOpen: false,
		onSheetOpenChange: fn(),
		sourcesOf: entry => dropsOtherSources(entry, undefined, names),
		onItemsSelectedChange: fn(),
		medium: true,
	},
	argTypes: { shown: { control: false }, hidden: { control: false } },
	decorators: [
		Story => (
			<div className="flex h-[480px] flex-col">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof DropsItemsList>;

export default meta;
type Story = StoryObj<typeof meta>;

// Every item shown, in as many columns as the width holds.
export const AllShown: Story = {};

// Plate left unticked: the bar under the list counts the gauntlets it hides.
export const SomeHidden: Story = { args: { shown, hidden } };

// The sheet open over the list's lower part, the rest dimmed behind it.
export const SheetOpen: Story = { args: { shown, hidden, sheetOpen: true } };

// The filters hide every item of the entry.
export const AllHidden: Story = { args: { shown: [], hidden } };

// The search leaves nothing.
export const NoMatch: Story = { args: { shown: [] } };

// Below md each row's sources sit under its name.
export const Phone: Story = { args: { shown, hidden, medium: false }, globals: { viewport: { value: 'mobile1', isRotated: false } } };
