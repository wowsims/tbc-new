import { getEmptySlotIconUrl } from '@features/gear/model/empty_slot_icons';
import { ItemSlot } from '@generated/proto/common';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { wowheadIconUrl } from '@testing/storybook/fixtures/gear';
import { fn } from 'storybook/test';

import { EnchantPresetDialogView } from './EnchantPresetDialog';
import { EnchantPresetTileView } from './EnchantPresetTile';

const tiles = (enchants: Array<[string, string | undefined, boolean]>) =>
	enchants.map(([name, effect, checked]) => (
		<EnchantPresetTileView key={name} name={name} effect={effect} iconUrl={wowheadIconUrl('inv_misc_note_01')} checked={checked} onToggle={fn()} />
	));

const meta = {
	title: 'Features/EnchantPresets/EnchantPresets/EnchantPresetDialog',
	component: EnchantPresetDialogView,
	tags: ['autodocs'],
	args: {
		open: true,
		onOpenChange: fn(),
		title: 'Edit enchant preset',
		name: 'Undead',
		onNameChange: fn(),
		nameTaken: false,
		canSave: true,
		onSave: fn(),
		groups: [
			{
				slot: ItemSlot.ItemSlotBack,
				label: 'Back',
				iconUrl: getEmptySlotIconUrl(ItemSlot.ItemSlotBack),
				checkedCount: 1,
				tiles: tiles([
					['Enchant Cloak - Greater Agility', 'Agility +12', true],
					['Enchant Cloak - Major Armor', 'Armor +120', false],
					['Enchant Cloak - Greater Shadow Resistance', 'Shadow Resistance +15', false],
				]),
			},
			{
				slot: ItemSlot.ItemSlotMainHand,
				label: 'Main Hand',
				iconUrl: getEmptySlotIconUrl(ItemSlot.ItemSlotMainHand),
				checkedCount: 2,
				tiles: tiles([
					['Enchant Weapon - Mongoose', undefined, true],
					['Enchant Weapon - Executioner', undefined, true],
					['Enchant Weapon - Greater Agility', 'Agility +20', false],
				]),
			},
			{
				slot: ItemSlot.ItemSlotRanged,
				label: 'Ranged',
				iconUrl: getEmptySlotIconUrl(ItemSlot.ItemSlotRanged),
				checkedCount: 0,
				tiles: tiles([['Khorium Scope', 'Weapon Damage +12', false]]),
			},
		],
		openSlots: [String(ItemSlot.ItemSlotBack), String(ItemSlot.ItemSlotMainHand)],
		onOpenSlotsChange: fn(),
		search: '',
		onSearchChange: fn(),
		showAll: false,
		onShowAllChange: fn(),
	},
	argTypes: { groups: { control: false } },
} satisfies Meta<typeof EnchantPresetDialogView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** A name another preset already has blocks the save button. */
export const NameTaken: Story = { args: { name: 'Beasts', nameTaken: true, canSave: false } };

export const NewPreset: Story = { args: { title: 'New enchant preset', name: '', canSave: false, openSlots: [] } };
