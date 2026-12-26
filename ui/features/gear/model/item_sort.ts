import { ItemSlot } from '@generated/proto/common';
import { UIEnchant as Enchant, UIItem as Item } from '@generated/proto/ui';
import { SortDirection } from '@sim/constants/other';
import { baseIlvl } from '@sim/proto/items';

import { ItemDataFields, ItemListType, SelectorModalTabs } from '../types';

export enum ItemListSortBy {
	EP,
	ILVL,
}

// Procs are most of what trinkets offer, so the trinket slots show no EP and sort by level. Enchants keep EP and sort by it,
// so a proc enchant reads 0 and sinks.
export const slotSortsByEP = (slot: ItemSlot): boolean => ![ItemSlot.ItemSlotTrinket1, ItemSlot.ItemSlotTrinket2].includes(slot);

export const isGemTab = (label: SelectorModalTabs): boolean => [SelectorModalTabs.Gem1, SelectorModalTabs.Gem2, SelectorModalTabs.Gem3].includes(label);

export const tabHasLevel = (label: SelectorModalTabs): boolean => label === SelectorModalTabs.Items;

export const tabHasSource = (label: SelectorModalTabs): boolean => label === SelectorModalTabs.Items || label === SelectorModalTabs.Enchants;

export const defaultSortBy = (slot: ItemSlot): ItemListSortBy => (slotSortsByEP(slot) ? ItemListSortBy.EP : ItemListSortBy.ILVL);

const levelOf = (item: Item | Enchant): number => ('lvl' in item ? item.lvl : baseIlvl(item));

export type SortOptions<T extends ItemListType> = {
	sortBy: ItemListSortBy;
	sortDirection: SortDirection;
	computeEP: (item: T) => number;
	isFavourited: (itemData: ItemDataFields<T>) => boolean;
};

export const sortItemIdxs = <T extends ItemListType>(
	itemIdxs: Array<number>,
	itemData: Array<ItemDataFields<T>>,
	{ sortBy, sortDirection, computeEP, isFavourited }: SortOptions<T>,
): number[] => {
	const ordered = (itemA: T, itemB: T) =>
		sortDirection === SortDirection.DESC ? ([itemB, itemA] as unknown as [Item, Item]) : ([itemA, itemB] as unknown as [Item, Item]);

	let sortFn = (itemA: T, itemB: T) => {
		const [first, second] = ordered(itemA, itemB);
		const diff = computeEP(first as unknown as T) - computeEP(second as unknown as T);
		// if EP is same, sort by ilvl
		if (Math.abs(diff) < 0.01) return levelOf(first) - levelOf(second);
		return diff;
	};
	switch (sortBy) {
		case ItemListSortBy.ILVL:
			sortFn = (itemA: T, itemB: T) => {
				const [first, second] = ordered(itemA, itemB);
				return levelOf(first) - levelOf(second);
			};
			break;
	}

	return itemIdxs.sort((dataA, dataB) => {
		const itemA = itemData[dataA];
		const itemB = itemData[dataB];
		if (isFavourited(itemA) && !isFavourited(itemB)) return -1;
		if (isFavourited(itemB) && !isFavourited(itemA)) return 1;

		return sortFn(itemA.item, itemB.item);
	});
};
