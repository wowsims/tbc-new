import { ItemSlot, type ItemSpec, ItemType } from '@generated/proto/common';
import type { EquippedItem } from '@sim/proto/equipped_item';
import { Gear } from '@sim/proto/gear';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { makeEquippedItem } from '@testing/storybook/fixtures/gear';
import { withSimHost } from '@testing/storybook/fixtures/models';
import { makeUIEnchant } from '@testing/storybook/fixtures/protos';

import { BulkResultSlots } from './BulkResultSlots';

const CRUSADER = makeUIEnchant();
const SWORD = makeEquippedItem();
const RING = makeEquippedItem({
	item: { id: 28757, name: 'Ring of a Thousand Marks', icon: 'inv_jewelry_ring_ahnqiraj_05', type: ItemType.ItemTypeFinger, ilvl: 78 },
});
const OTHER_RING = makeEquippedItem({ item: { id: 18821, name: 'Quick Strike Ring', icon: 'inv_jewelry_ring_15', type: ItemType.ItemTypeFinger, ilvl: 67 } });
const MACE = makeEquippedItem({ item: { id: 17068, name: 'Deathbringer', icon: 'inv_axe_09', ilvl: 75 } });

const CURRENT_GEAR = new Gear({ [ItemSlot.ItemSlotMainHand]: SWORD, [ItemSlot.ItemSlotFinger1]: OTHER_RING });
const ALL: readonly EquippedItem[] = [SWORD, SWORD.withEnchant(CRUSADER), RING, OTHER_RING, MACE];

// The database answers with the fixture item the spec names, with the enchant it names.
const lookupItemSpec = (spec: ItemSpec) => ALL.find(item => item.id === spec.id && (item.enchant?.effectId ?? 0) === spec.enchant) ?? null;

const meta = {
	title: 'Features/Bulk/BulkResults/BulkResultSlots',
	component: BulkResultSlots,
	tags: ['autodocs'],
	args: {
		currentGear: CURRENT_GEAR,
		gear: CURRENT_GEAR.withEquippedItem(ItemSlot.ItemSlotMainHand, MACE).withEquippedItem(ItemSlot.ItemSlotFinger1, RING),
	},
	argTypes: { gear: { control: false }, currentGear: { control: false } },
	decorators: [
		withSimHost({ sim: { db: { lookupItemSpec } }, player: { getSpec: () => 0 } }),
		Story => (
			<div className="flex flex-wrap gap-1">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof BulkResultSlots>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Each changed slot, with its name under it. */
export const Default: Story = {};

/** A Drops row names the slot beside its new item, so the cells carry no name. */
export const WithoutSlotNames: Story = { args: { slotNames: false } };

/** The same item with another enchant shows the enchant change on the worn item. */
export const EnchantChanged: Story = { args: { gear: CURRENT_GEAR.withEquippedItem(ItemSlot.ItemSlotMainHand, SWORD.withEnchant(CRUSADER)) } };
