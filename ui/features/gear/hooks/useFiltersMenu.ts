import { DatabaseFilters, type UIItem } from '@generated/proto/ui';
import { usePlayer } from '@sim/context/SimHostContext';
import { useMemo } from 'react';

import { type FilterOptions, filterOptionsOf } from '../model/filter_options';
import { type FiltersMenuPlayerProps, useFiltersMenuPlayerProps } from './useFiltersMenuPlayerProps';

export interface FiltersMenuSource {
	filters: DatabaseFilters;
	setFilters: (filters: DatabaseFilters) => void;
	/** The list the menu narrows, whose bonuses and stats it offers. Keep it stable across renders. */
	items: readonly UIItem[];
}

export interface FiltersMenuWiring extends FiltersMenuPlayerProps, FilterOptions {
	filters: DatabaseFilters;
	/** Hands over an edit, which is applied to a copy of the filters and stored. */
	onFiltersChange: (edit: (filters: DatabaseFilters) => void) => void;
}

/**
 * The Filters menu's props for a list: what the player's class offers, the bonuses and stats the items carry,
 * and an edit that applies itself to a copy of `filters` and stores it. It reads no raid zones, as it runs before the
 * database is loaded; a list that shows the raids row passes them itself.
 */
export const useFiltersMenu = ({ filters, setFilters, items }: FiltersMenuSource): FiltersMenuWiring => {
	const player = usePlayer();
	const playerProps = useFiltersMenuPlayerProps(player);
	const options = useMemo(() => filterOptionsOf(items, id => player.sim.db.getRandomSuffixById(id)), [items, player]);
	return {
		filters,
		onFiltersChange: edit => {
			const next = DatabaseFilters.clone(filters);
			edit(next);
			setFilters(next);
		},
		...playerProps,
		...options,
	};
};
