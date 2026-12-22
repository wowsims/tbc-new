import { type FiltersMenuRow, resetGearFilters } from '@features/gear/model/active_filters';
import { formatSearchQuery } from '@features/gear/model/item_search';
import { DatabaseFilters } from '@generated/proto/ui';
import { Player } from '@sim/player/player';
import type { PlayerClass } from '@sim/player/player_class';
import { getEligibleItemSlots } from '@sim/proto/items';

import { formatBulkItemName } from '../results/format';
import { type DropsItem, type DropsItemList } from './items';
import { type DropsNames, dropsSourceLabel } from './sources';

// Search and these filters only change what the items dialog shows: a selected item they hide still runs.

type DropsFilterTypes = Pick<PlayerClass<any>, 'armorTypes'>;

/** The filters menu's reset: every armor type the class wears and every weapon and ranged type, with no bound set. */
export const dropsDefaultFilters = (playerClass: DropsFilterTypes): DatabaseFilters => {
	const filters = DatabaseFilters.create();
	resetGearFilters(filters, playerClass.armorTypes);
	return filters;
};

// The checks run as for the gear picker's list of the item's first slot. A random-suffix item's stats are those of the
// suffix it is sent with.
const dropsPassesFilters = ({ item, randomSuffix }: DropsItem, filters: DatabaseFilters): boolean =>
	Player.passesItemFilters(item, filters, getEligibleItemSlots(item)[0], () => (randomSuffix ? [randomSuffix] : []));

/** Every word of `search` is in the item's name, its suffix's or the name of one of its selected sources, as in the gear picker. */
export const dropsMatchesSearch = (entry: DropsItem, search: string, names: DropsNames): boolean => {
	const words = formatSearchQuery(search).split(' ').filter(Boolean);
	if (words.length === 0) return true;
	const texts = [formatBulkItemName(entry.item, entry.randomSuffix), ...entry.sourceKeys.map(key => dropsSourceLabel(key, names).label)].map(
		formatSearchQuery,
	);
	return words.every(word => texts.some(text => text.includes(word)));
};

/** The items dialog's filter rows. No source, raid or faction row: the Sources tree and the player's side decide those. */
export const DROPS_FILTER_ROWS: ReadonlyArray<FiltersMenuRow> = ['ilvl', 'stats', 'bonus', 'armor', 'weapons', 'ranged'];

/**
 * The ids of the listed items the filters hide. They stay listed, in the dialog's hidden sheet, and a selected one
 * still runs. The filters hide no worn item, which has no box and sits in no count.
 */
export const dropsHiddenIds = (list: DropsItemList, filters: DatabaseFilters): ReadonlySet<number> =>
	new Set(list.items.filter(entry => !entry.worn && !dropsPassesFilters(entry, filters)).map(entry => entry.item.id));
