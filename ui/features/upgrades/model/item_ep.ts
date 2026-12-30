import type { ItemRandomSuffix } from '@generated/proto/common';
import type { UIItem } from '@generated/proto/ui';
import { Database } from '@sim/proto/database';
import { EquippedItem } from '@sim/proto/equipped_item';
import type { Stats } from '@sim/proto/stats';

import type { ItemEp } from './engine/candidate-order';
import { SIM_ORDER } from './engine/slots';

type ItemLookup = (itemId: number) => UIItem | undefined;

const pageItem: ItemLookup = itemId => Database.getSync().getItemById(itemId);

const pageSuffix = (id: number): ItemRandomSuffix | undefined => Database.getSync().getRandomSuffixById(id);

function equippedItem(item: UIItem, randomSuffix: number | undefined): EquippedItem {
	const suffix = randomSuffix ? pageSuffix(randomSuffix) : undefined;
	return suffix ? new EquippedItem({ item, randomSuffix: suffix }).withDynamicStats() : new EquippedItem({ item });
}

export function itemEpFor(epWeights: Stats, lookup: ItemLookup = pageItem): ItemEp {
	const cache = new Map<string, number>();
	return (itemId, slot, randomSuffix) => {
		const key = `${itemId}:${slot}:${randomSuffix ?? 0}`;
		const cached = cache.get(key);
		if (cached !== undefined) return cached;
		const item = lookup(itemId);
		const ep = item ? equippedItem(item, randomSuffix).calcStats(SIM_ORDER.indexOf(slot)).computeEP(epWeights) : 0;
		cache.set(key, ep);
		return ep;
	};
}
