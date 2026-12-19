import { Database } from '@sim/proto/database';
import { enchantAppliesToItem as simEnchantAppliesToItem } from '@sim/proto/items';

import { getItem } from './items';
import { SIM_ORDER } from './slots';

export function enchantAppliesToItem(effectId: number, itemId: number): boolean {
	const item = Database.getSync().getItemById(itemId);
	if (!item) return false;
	const itemEntry = getItem(itemId);
	if (!itemEntry) return false;

	for (const slot of ALL_ITEM_SLOTS) {
		for (const enchant of Database.getSync().getEnchants(slot)) {
			if (enchant.effectId !== effectId) continue;
			if (simEnchantAppliesToItem(enchant, item)) return true;
		}
	}
	return false;
}

export function enchantStats(effectId: number): readonly number[] {
	for (const slot of ALL_ITEM_SLOTS) {
		for (const enchant of Database.getSync().getEnchants(slot)) {
			if (enchant.effectId === effectId) return enchant.stats;
		}
	}
	return [];
}

const ALL_ITEM_SLOTS = SIM_ORDER.map((_, slot) => slot);
