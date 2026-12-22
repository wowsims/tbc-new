import { ArmorType, Faction, MobType, RangedWeaponType, Stat, WeaponType } from '@generated/proto/common';
import { DatabaseFilters } from '@generated/proto/ui';
import { PlayerSpecs } from '@sim/player/specs';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { dropsItemListFixture, dropsNamesFixture, dropsTreeFixture } from '@testing/storybook/fixtures/bulk-drops';
import { fn } from 'storybook/test';

import { dropsDefaultFilters, dropsHiddenIds } from '../../model/drops/filters';
import { DROPS_RAIL_ALL } from '../../model/drops/rail';
import { DropsItemsDialogView } from './DropsItemsDialog';

const list = dropsItemListFixture();
const filters = dropsDefaultFilters(PlayerSpecs.getPlayerClass(PlayerSpecs.DpsWarrior));
const mailOnly = DatabaseFilters.create({ ...filters, armorTypes: [ArmorType.ArmorTypeMail] });
const filtersMenu = {
	filters,
	onFiltersChange: fn(),
	armorTypes: [ArmorType.ArmorTypeCloth, ArmorType.ArmorTypeLeather, ArmorType.ArmorTypeMail, ArmorType.ArmorTypePlate],
	weaponTypes: [WeaponType.WeaponTypeAxe, WeaponType.WeaponTypeSword, WeaponType.WeaponTypeMace],
	rangedWeaponTypes: [RangedWeaponType.RangedWeaponTypeBow, RangedWeaponType.RangedWeaponTypeGun],
	mobTypes: [MobType.MobTypeUndead],
	itemStats: [Stat.StatStrength, Stat.StatAgility, Stat.StatStamina],
	canDualWield: true,
	raceFaction: Faction.Alliance,
	raidZones: [],
};

const meta = {
	title: 'Features/Bulk/DropsItemsDialog',
	component: DropsItemsDialogView,
	tags: ['autodocs'],
	args: {
		open: true,
		onOpenChange: fn(),
		list,
		grouping: 'slot',
		onGroupingChange: fn(),
		tree: dropsTreeFixture(),
		names: dropsNamesFixture(),
		hidden: new Set(),
		filtersMenu,
		onItemsSelectedChange: fn(),
	},
	argTypes: { list: { control: false }, tree: { control: false }, names: { control: false }, filtersMenu: { control: false } },
} satisfies Meta<typeof DropsItemsDialogView>;

export default meta;
type Story = StoryObj<typeof meta>;

// All open on the rail: every listed item once, the worn one greyed out and the deselected one unchecked.
export const BySlot: Story = {};

// The rail lists the bosses. An item under two of them still shows once under All.
export const BySource: Story = { args: { grouping: 'source' } };

// Plate left unticked takes the gauntlets out of the list. The bar under it counts them, and so does the rail.
export const Filtered: Story = { args: { filtersMenu: { ...filtersMenu, filters: mailOnly }, hidden: dropsHiddenIds(list, mailOnly) } };

// The card's Show them opens the dialog on All with the hidden sheet open over the list.
export const HiddenShown: Story = { args: { ...Filtered.args, target: DROPS_RAIL_ALL, showHidden: true } };

// A phone's width: the rail is a row of chips that scrolls sideways, and each row's sources sit under its name.
export const Phone: Story = { globals: { viewport: { value: 'mobile1', isRotated: false } } };
