import { GemColor, ItemQuality, ItemType, ScalingItemProperties } from '@generated/proto/common';
import { type UIEnchant, UIGem, type UIItem } from '@generated/proto/ui';
import { EquippedItem } from '@sim/proto/equipped_item';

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
