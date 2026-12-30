import type { RankedItem } from './engine/rank';

export type SortLabels<T> = { slot: (row: T) => string; source: (row: T) => string };

export type DpsSortKey = (row: RankedItem) => number;

export const SORT_COLUMN_IDS = ['item', 'delta_dps', 'slot', 'source'] as const;

export type SortColumnId = (typeof SORT_COLUMN_IDS)[number];

export const sortValue = (key: SortColumnId, row: RankedItem, labels: SortLabels<RankedItem>, dpsKey: DpsSortKey | undefined): string | number => {
	switch (key) {
		case 'item':
			return row.name.toLowerCase();
		case 'slot':
			return labels.slot(row).toLowerCase();
		case 'delta_dps':
			return dpsKey ? dpsKey(row) : row.deltaDps;
		case 'source':
			return labels.source(row).toLowerCase();
	}
};

export const compareSortValues = (a: string | number, b: string | number): number => {
	if (a === b) return 0;
	return a < b ? -1 : 1;
};
