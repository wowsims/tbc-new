import { ArmorType, Faction, ItemQuality, ItemSlot, MobType, RangedWeaponType, Stat, WeaponType } from '@generated/proto/common';
import { DatabaseFilters, SourceFilterOption, UIZone } from '@generated/proto/ui';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';

import { filtersMenuRows } from '../../model/active_filters';
import { FiltersMenuView } from './FiltersMenu';

const meta = {
	title: 'Features/Gear/FiltersMenu/FiltersMenu',
	component: FiltersMenuView,
	tags: ['autodocs'],
	args: {
		rows: filtersMenuRows(ItemSlot.ItemSlotHead),
		open: true,
		onOpenChange: fn(),
		filters: DatabaseFilters.create({ sources: [SourceFilterOption.SourceCrafting], armorTypes: [ArmorType.ArmorTypePlate], maxIlvl: 115 }),
		onFiltersChange: fn(),
		armorTypes: [ArmorType.ArmorTypeMail, ArmorType.ArmorTypePlate],
		weaponTypes: [WeaponType.WeaponTypeAxe, WeaponType.WeaponTypeSword, WeaponType.WeaponTypeMace],
		rangedWeaponTypes: [RangedWeaponType.RangedWeaponTypeBow, RangedWeaponType.RangedWeaponTypeGun],
		mobTypes: [MobType.MobTypeDemon, MobType.MobTypeHumanoid, MobType.MobTypeUndead],
		itemStats: [Stat.StatStrength, Stat.StatAgility, Stat.StatStamina, Stat.StatIntellect, Stat.StatSpirit],
		itemQualities: [ItemQuality.ItemQualityUncommon, ItemQuality.ItemQualityRare, ItemQuality.ItemQualityEpic, ItemQuality.ItemQualityLegendary],
		canDualWield: true,
		raceFaction: Faction.Horde,
		raidZones: [UIZone.create({ id: 3457, name: 'Karazhan' }), UIZone.create({ id: 3606, name: 'Hyjal Summit' })],
	},
	argTypes: { filters: { control: false }, rows: { control: false } },
} satisfies Meta<typeof FiltersMenuView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ArmorSlot: Story = {};

export const WeaponSlot: Story = { args: { rows: filtersMenuRows(ItemSlot.ItemSlotMainHand) } };

export const RangedSlot: Story = { args: { rows: filtersMenuRows(ItemSlot.ItemSlotRanged) } };

export const Trinket: Story = { args: { rows: filtersMenuRows(ItemSlot.ItemSlotTrinket1) } };

// A list of every slot, as the Drops items dialog shows it.
export const EverySlot: Story = { args: { rows: ['ilvl', 'stats', 'bonus', 'armor', 'weapons', 'ranged'] } };
