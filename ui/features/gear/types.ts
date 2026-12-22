import { ItemQuality, ItemRandomSuffix, ItemSlot } from '@generated/proto/common';
import { UIEnchant as Enchant, UIGem as Gem, UIItem as Item } from '@generated/proto/ui';
import i18n from '@i18n/config';
import { ActionId } from '@sim/proto/action_id';
import { EquippedItem } from '@sim/proto/equipped_item';
import { StoreSubscribe } from '@sim/state/subscriptions';

export type ItemListType = Item | Enchant | Gem | ItemRandomSuffix;

// Everything a row carries except its rendered name, so the helpers that sort, search and favourite
// rows take this rather than a rendered row.
export interface ItemDataFields<T extends ItemListType> {
	item: T;
	searchText: string;
	id: number;
	actionId: ActionId;
	quality: ItemQuality;
	phase: number;
	ilvl?: number;
	ignoreEPFilter: boolean;
	nameDescription: string;
	onEquip: (item: T) => void;
}

export interface ItemData<T extends ItemListType, TName = string | HTMLElement> extends ItemDataFields<T> {
	name: TName;
}

export interface GearData {
	equipItem: (equippedItem: EquippedItem | null) => void;
	getEquippedItem: () => EquippedItem | null;
	// Fires when the equipped item for this slot changes.
	subscribe: StoreSubscribe;
	// Each pick adds an item rather than replacing one, so the picker offers items only, with nothing to remove.
	addOnly?: boolean;
	// The slots whose items the list merges, each item once at its first listing slot's EP. The opened slot alone when absent.
	itemSlots?: readonly ItemSlot[];
	// The list leaves out an item this answers false for. Every item of the listed slots when absent.
	listsItem?: (item: Item) => boolean;
}

export enum SelectorModalTabs {
	Items = 'Items',
	RandomSuffixes = 'Random Suffix',
	Enchants = 'Enchants',
	Gem1 = 'Gem1',
	Gem2 = 'Gem2',
	Gem3 = 'Gem3',
}

// Helper function to get translated tab labels
export function getTranslatedTabLabel(tab: SelectorModalTabs): string {
	switch (tab) {
		case SelectorModalTabs.Items:
			return i18n.t('gear_tab.gear_picker.tabs.items');
		case SelectorModalTabs.RandomSuffixes:
			return i18n.t('gear_tab.gear_picker.tabs.random_suffix');
		case SelectorModalTabs.Enchants:
			return i18n.t('gear_tab.gear_picker.tabs.enchants');
		case SelectorModalTabs.Gem1:
			return i18n.t('gear_tab.gear_picker.tabs.gem1');
		case SelectorModalTabs.Gem2:
			return i18n.t('gear_tab.gear_picker.tabs.gem2');
		case SelectorModalTabs.Gem3:
			return i18n.t('gear_tab.gear_picker.tabs.gem3');
		default:
			return tab;
	}
}
