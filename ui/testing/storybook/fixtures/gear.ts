import { GemColor, ItemQuality, ItemType, ScalingItemProperties } from '@generated/proto/common';
import { type UIEnchant, UIGem, type UIItem } from '@generated/proto/ui';
import { ActionId } from '@sim/proto/action_id';
import { EquippedItem } from '@sim/proto/equipped_item';

import type { ItemData, ItemListType } from '../../../features/gear/types';
import { makeUIItem } from './protos';

export const wowheadIconUrl = (file: string) => `https://wow.zamimg.com/images/wow/icons/large/${file}.jpg`;

export interface EquippedItemOptions {
	item?: Partial<UIItem>;
	enchant?: UIEnchant;
	gems?: UIGem[];
}

/**
 * An `EquippedItem` around `makeUIItem`, with the base scaling entry that `EquippedItem.ilvl` reads
 * filled from the item's own `ilvl`.
 */
export const makeEquippedItem = ({ item = {}, enchant, gems }: EquippedItemOptions = {}): EquippedItem => {
	const base = makeUIItem(item);
	base.scalingOptions = { 0: ScalingItemProperties.create({ ilvl: base.ilvl }), ...base.scalingOptions };
	return new EquippedItem({ item: base, enchant, gems });
};

/** Warbringer Battle-Helm with its meta socket and its red socket gemmed. */
export const makeGemmedHelm = (): EquippedItem =>
	makeEquippedItem({
		item: {
			id: 29021,
			name: 'Warbringer Battle-Helm',
			icon: 'inv_helmet_58',
			type: ItemType.ItemTypeHead,
			quality: ItemQuality.ItemQualityEpic,
			ilvl: 120,
			gemSockets: [GemColor.GemColorMeta, GemColor.GemColorRed],
		},
		gems: [
			UIGem.create({ id: 32409, name: 'Relentless Earthstorm Diamond', icon: 'inv_misc_gem_diamond_06', color: GemColor.GemColorMeta }),
			UIGem.create({ id: 24027, name: 'Bold Living Ruby', icon: 'inv_jewelcrafting_livingruby_03', color: GemColor.GemColorRed }),
		],
	});

/** One selector-modal row for Thunderfury. A view takes the icon resolved, so nothing fills `actionId`. */
export const makeItemData = (overrides: Partial<ItemData<ItemListType, string>> = {}): ItemData<ItemListType, string> => {
	const item = makeUIItem();
	return {
		item,
		id: item.id,
		actionId: ActionId.fromItemId(item.id),
		name: item.name,
		searchText: item.name,
		quality: ItemQuality.ItemQualityLegendary,
		phase: 1,
		ilvl: item.ilvl,
		ignoreEPFilter: false,
		nameDescription: '',
		onEquip: () => undefined,
		...overrides,
	};
};
