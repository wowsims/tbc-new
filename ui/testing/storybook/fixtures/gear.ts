import { ScalingItemProperties } from '@generated/proto/common';
import type { UIEnchant, UIGem, UIItem } from '@generated/proto/ui';
import { EquippedItem } from '@sim/proto/equipped_item';
import { makeUIItem } from '@testing/storybook/fixtures/protos';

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
