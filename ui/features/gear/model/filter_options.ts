import type { ItemRandomSuffix, MobType, Stat } from '@generated/proto/common';
import type { UIItem } from '@generated/proto/ui';
import { carriedStats, itemGrantedStats } from '@sim/proto/items';

export interface FilterOptions {
	mobTypes: MobType[];
	itemStats: Stat[];
}

/** What the Filters menu offers for `items`, each list sorted: a stat counts when the item, one of its effects or a random suffix it can roll carries it. */
export const filterOptionsOf = (items: readonly UIItem[], suffixById: (id: number) => ItemRandomSuffix | undefined): FilterOptions => {
	const carried = new Set<Stat>(items.flatMap(item => [...itemGrantedStats(item)]));
	for (const id of new Set(items.flatMap(item => item.randomSuffixOptions))) {
		carriedStats(suffixById(id)?.stats ?? []).forEach(stat => carried.add(stat));
	}
	return {
		mobTypes: [...new Set(items.flatMap(item => item.mobTypes))].sort((a, b) => a - b),
		itemStats: [...carried].sort((a, b) => a - b),
	};
};
