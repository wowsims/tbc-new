import type { Meta, StoryObj } from '@storybook/react-vite';
import { dropsItemListFixture, dropsNamesFixture, dropsTreeFixture } from '@testing/storybook/fixtures/bulk-drops';
import { fn } from 'storybook/test';

import { dropsRailGroups, dropsRailParents } from '../../model/drops/rail';
import { DropsItemsRail } from './DropsItemsRail';

const list = dropsItemListFixture();
const parents = dropsRailParents(list, dropsTreeFixture(), dropsNamesFixture());
const bySlot = dropsRailGroups(list, 'slot', []);
const bySource = dropsRailGroups(list, 'source', parents);
const [parent] = parents;
const [leaf] = parent.leaves;
const phone = { viewport: { value: 'mobile1', isRotated: false } };

const meta = {
	title: 'Features/Bulk/DropsItemsDialog/DropsItemsRail',
	component: DropsItemsRail,
	tags: ['autodocs'],
	args: {
		grouping: 'slot',
		groups: bySlot,
		parents: [],
		openGroup: bySlot[0],
		expanded: new Set(),
		onOpen: fn(),
		onToggleParent: fn(),
		hidden: new Set(),
		onItemsSelectedChange: fn(),
		medium: true,
	},
	argTypes: {
		groups: { control: false },
		parents: { control: false },
		openGroup: { control: false },
		expanded: { control: false },
		hidden: { control: false },
	},
	decorators: [
		Story => (
			<div className="flex h-96 max-md:flex-col">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof DropsItemsRail>;

export default meta;
type Story = StoryObj<typeof meta>;

// A row per slot under All, each with a box and its selected and listed counts.
export const BySlot: Story = {};

// The first dungeon expanded to its bosses, one of them open.
export const BySource: Story = {
	args: { grouping: 'source', groups: bySource, parents, openGroup: leaf, expanded: new Set([parent.group.key]) },
};

// Below md the rail is a row of chips with no boxes.
export const PhoneBySlot: Story = { args: { medium: false }, globals: phone };

// By source a chip per dungeon, and a second row under it holds the open dungeon's bosses.
export const PhoneBySource: Story = { args: { ...BySource.args, medium: false }, globals: phone };
