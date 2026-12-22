import { GemColor, ItemQuality } from '@generated/proto/common';
import { UIGem } from '@generated/proto/ui';
import { SortDirection } from '@sim/constants/other';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { wowheadIconUrl } from '@testing/storybook/fixtures/gear';
import { fn } from 'storybook/test';

import { ItemListSortBy } from '../../model/item_sort';
import { SelectorModalTabs } from '../../types';
import { ItemListToolbarView } from './ItemList';
import { ItemListHeaderRow } from './ItemListHeaderRow';
import { ItemListRowView } from './ItemListRow';
import { SelectorModalView } from './SelectorModal';
import { TabGemIcon } from './TabGemIcon';

const ROWS = [
	{ name: 'Warglaive of Azzinoth', quality: ItemQuality.ItemQualityLegendary, icon: 'inv_weapon_glave_01', ilvl: 156, ep: 42.4 },
	{ name: 'Dragonmaw', quality: ItemQuality.ItemQualityEpic, icon: 'inv_mace_38', ilvl: 123, ep: 38 },
	{ name: 'Glaive of the Pit', quality: ItemQuality.ItemQualityEpic, icon: 'inv_weapon_halberd16', ilvl: 125, ep: 36.1 },
];

const ItemsPane = () => (
	<>
		<ItemListToolbarView
			search=""
			onSearchChange={fn()}
			phase={1}
			onPhaseChange={fn()}
			toggles={[{ id: 'show-ep-values-selector-items', testId: 'selector-modal-show-ep-values', label: 'Show EP', value: true, onChange: fn() }]}
			remove={{ label: 'Unequip Item', onClick: fn() }}
		/>
		<ItemListHeaderRow
			label={SelectorModalTabs.Items}
			ep={{ showValues: true, tooltipId: 'ep-tooltip' }}
			sortBy={ItemListSortBy.EP}
			sortDirection={SortDirection.DESC}
			onSort={fn()}
		/>
		{ROWS.map((row, index) => (
			<div key={row.name} className="relative flex items-center gap-4 bg-gray-900 p-2">
				<ItemListRowView
					name={row.name}
					quality={row.quality}
					nameDescription=""
					iconUrl={wowheadIconUrl(row.icon)}
					href=""
					ilvl={row.ilvl}
					active={index === 1}
					onEquip={fn()}
					source={<small>Black Temple</small>}
					ep={{ ep: row.ep, equippedEP: 38 }}
					favourited={index === 0}
					favouriteTooltipId="favourite-tooltip"
					onToggleFavourite={fn()}
					compare={{ inBatch: false, tooltipId: 'compare-tooltip', onToggle: fn() }}
				/>
			</div>
		))}
	</>
);

const ENCHANTS = [
	{ name: 'Enchant Weapon - Greater Agility', quality: ItemQuality.ItemQualityUncommon, icon: 'inv_misc_note_01', ep: 18.4, static: true },
	{ name: 'Enchant Weapon - Potency', quality: ItemQuality.ItemQualityUncommon, icon: 'inv_misc_note_01', ep: 15.2, static: true },
	{ name: 'Enchant Weapon - Mongoose', quality: ItemQuality.ItemQualityRare, icon: 'inv_misc_note_01', ep: 0, static: false },
];

const EnchantsPane = () => (
	<>
		<ItemListToolbarView
			search=""
			onSearchChange={fn()}
			phase={1}
			onPhaseChange={fn()}
			toggles={[
				{ id: 'show-all-enchants-selector', testId: 'selector-modal-show-all-enchants', label: 'Show All', value: false, onChange: fn() },
				{ id: 'show-ep-values-selector-enchants', testId: 'selector-modal-show-ep-values', label: 'Show EP', value: true, onChange: fn() },
			]}
			remove={{ label: 'Remove Enchant', onClick: fn() }}
		/>
		<ItemListHeaderRow
			label={SelectorModalTabs.Enchants}
			ep={{ showValues: true, tooltipId: 'ep-tooltip' }}
			sortBy={ItemListSortBy.EP}
			sortDirection={SortDirection.DESC}
			onSort={fn()}
		/>
		{ENCHANTS.map((row, index) => (
			<div key={row.name} className="relative flex items-center gap-4 bg-gray-900 p-2">
				<ItemListRowView
					name={row.name}
					quality={row.quality}
					nameDescription=""
					iconUrl={wowheadIconUrl(row.icon)}
					href=""
					active={index === 0}
					onEquip={fn()}
					ep={{ ep: row.ep, equippedEP: row.static ? 18.4 : null }}
					favourited={index === 1}
					favouriteTooltipId="favourite-tooltip"
					onToggleFavourite={fn()}
				/>
			</div>
		))}
	</>
);

const GEMS = [
	{ name: 'Bold Crimson Spinel', quality: ItemQuality.ItemQualityEpic, icon: 'inv_jewelcrafting_crimsonspinel_02', ep: 10 },
	{ name: 'Bold Living Ruby', quality: ItemQuality.ItemQualityRare, icon: 'inv_jewelcrafting_livingruby_03', ep: 8 },
	{ name: 'Smooth Dawnstone', quality: ItemQuality.ItemQualityRare, icon: 'inv_jewelcrafting_dawnstone_03', ep: 6.4 },
];

const GemsPane = () => (
	<>
		<ItemListToolbarView
			search=""
			onSearchChange={fn()}
			phase={1}
			onPhaseChange={fn()}
			toggles={[
				{ id: 'show-matching-gems-selector', testId: 'selector-modal-show-matching-gems', label: 'Match Socket', value: false, onChange: fn() },
				{ id: 'show-ep-values-selector-gem1', testId: 'selector-modal-show-ep-values', label: 'Show EP', value: true, onChange: fn() },
			]}
			remove={{ label: 'Remove Gem', onClick: fn() }}
		/>
		<ItemListHeaderRow
			label={SelectorModalTabs.Gem1}
			ep={{ showValues: true, tooltipId: 'ep-tooltip' }}
			sortBy={ItemListSortBy.EP}
			sortDirection={SortDirection.DESC}
			onSort={fn()}
		/>
		{GEMS.map((row, index) => (
			<div key={row.name} className="relative flex items-center gap-4 bg-gray-900 p-2">
				<ItemListRowView
					name={row.name}
					quality={row.quality}
					nameDescription=""
					iconUrl={wowheadIconUrl(row.icon)}
					href=""
					active={index === 1}
					onEquip={fn()}
					ep={{ ep: row.ep, equippedEP: 8 }}
					favourited={index === 0}
					favouriteTooltipId="favourite-tooltip"
					onToggleFavourite={fn()}
				/>
			</div>
		))}
	</>
);

const SOCKETED_GEM = UIGem.create({ id: 24027, name: 'Bold Living Ruby', icon: 'inv_jewelcrafting_livingruby_03', color: GemColor.GemColorRed });

const meta = {
	title: 'Features/Gear/SelectorModal/SelectorModal',
	component: SelectorModalView,
	tags: ['autodocs'],
	args: {
		id: 'storybook-selector-modal',
		open: true,
		onOpenChange: fn(),
		title: 'Main Hand',
		tabs: [
			{ label: SelectorModalTabs.Items, pane: <ItemsPane /> },
			{ label: SelectorModalTabs.Enchants, pane: <EnchantsPane /> },
			{ label: SelectorModalTabs.Gem1, icon: <TabGemIcon gem={SOCKETED_GEM} socketColor={GemColor.GemColorRed} />, pane: <GemsPane /> },
		],
		activeTab: SelectorModalTabs.Items,
		onSelectTab: fn(),
		sequence: 1,
	},
	argTypes: { tabs: { control: false }, rail: { control: false } },
} satisfies Meta<typeof SelectorModalView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ItemsTab: Story = {};

export const EnchantsTab: Story = { args: { activeTab: SelectorModalTabs.Enchants } };

export const GemTab: Story = { args: { activeTab: SelectorModalTabs.Gem1 } };
