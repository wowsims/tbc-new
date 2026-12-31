import { Faction, ItemQuality } from '@generated/proto/common';
import { UIItemSource } from '@generated/proto/ui';
import type { Sim } from '@sim/sim';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { wowheadIconUrl } from '@testing/storybook/fixtures/gear';
import { makeUIItem } from '@testing/storybook/fixtures/protos';
import { expect, fn, userEvent, within } from 'storybook/test';

import { ItemListRowView } from './ItemListRow';
import { ItemSource } from './ItemSource';

const meta = {
	title: 'Features/Gear/SelectorModal/Components/ItemListRow',
	component: ItemListRowView,
	tags: ['autodocs'],
	args: {
		name: 'Warglaive of Azzinoth',
		quality: ItemQuality.ItemQualityLegendary,
		nameDescription: '',
		iconUrl: wowheadIconUrl('inv_weapon_glave_01'),
		href: 'https://www.wowhead.com/tbc/item=32837',
		ilvl: 156,
		active: false,
		onEquip: fn(),
		source: <small>Black Temple</small>,
		ep: { ep: 42.4, equippedEP: 38 },
		favourited: false,
		favouriteTooltipId: 'favourite-tooltip',
		onToggleFavourite: fn(),
		compare: { inBatch: false, tooltipId: 'compare-tooltip', onToggle: fn() },
	},
	argTypes: { notice: { control: false }, source: { control: false } },
	decorators: [
		Story => (
			<div className="relative flex w-4xl items-center gap-4 bg-gray-900 p-2">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof ItemListRowView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ItemsTab: Story = {
	play: async ({ args, canvasElement }) => {
		await userEvent.click(within(canvasElement).getByTestId('selector-modal-list-item-link'));
		await expect(args.onEquip).toHaveBeenCalledOnce();
	},
};

export const EquippedFavourite: Story = {
	args: { active: true, favourited: true, ep: { ep: 38, equippedEP: 38 }, compare: { inBatch: true, tooltipId: 'compare-tooltip', onToggle: fn() } },
};

export const EnchantsTab: Story = {
	args: {
		name: 'Enchant Weapon - Mongoose',
		quality: ItemQuality.ItemQualityRare,
		iconUrl: wowheadIconUrl('inv_misc_note_01'),
		ilvl: undefined,
		source: (
			<small>
				Karazhan
				<br />
				Moroes
			</small>
		),
		compare: undefined,
		ep: { ep: 9.2, equippedEP: 12 },
	},
};

export const EnchantWithoutSource: Story = {
	args: {
		name: 'Enchant Weapon - Major Spirit',
		quality: ItemQuality.ItemQualityCommon,
		iconUrl: wowheadIconUrl('trade_engraving'),
		ilvl: undefined,
		source: null,
		compare: undefined,
		ep: { ep: 24, equippedEP: 12 },
	},
};

export const GemTab: Story = {
	args: {
		name: 'Bold Living Ruby',
		quality: ItemQuality.ItemQualityRare,
		iconUrl: wowheadIconUrl('inv_jewelcrafting_livingruby_03'),
		ilvl: undefined,
		source: undefined,
		compare: undefined,
		ep: { ep: 8, equippedEP: 6 },
	},
};

export const OtherSources: Story = {
	args: {
		source: (
			<ItemSource
				item={makeUIItem({
					id: 29383,
					sources: [
						UIItemSource.create({
							source: { oneofKind: 'soldBy', soldBy: { npcId: 18525, npcName: "G'eras", zoneId: 3703, faction: Faction.Unknown } },
						}),
						UIItemSource.create({
							source: { oneofKind: 'quest', quest: { id: 10888, name: 'Trial of the Naaru: Magtheridon', faction: Faction.Unknown, zoneId: 0 } },
						}),
						UIItemSource.create({
							source: { oneofKind: 'drop', drop: { difficulty: 0, npcId: 0, zoneId: 0, otherName: 'World Drop', category: '' } },
						}),
					],
				})}
				sim={{ db: { getZone: () => null, getNpc: () => null } } as unknown as Sim}
			/>
		),
	},
	play: async ({ args, canvasElement }) => {
		// The source renders under the name for a narrow list and in its column; the column's count is the last.
		const more = within(canvasElement).getAllByTestId('item-source-more').at(-1)!;
		await userEvent.hover(more);
		await within(canvasElement.ownerDocument.body).findByRole('dialog');
		await userEvent.click(more);
		await expect(args.onEquip).not.toHaveBeenCalled();
	},
};

export const TrinketWithoutEp: Story = {
	args: {
		name: 'Hourglass of the Unraveller',
		quality: ItemQuality.ItemQualityRare,
		iconUrl: wowheadIconUrl('inv_gizmo_khoriumpowercore'),
		ilvl: 115,
		nameDescription: 'Heroic',
		ep: undefined,
	},
};
