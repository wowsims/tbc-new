import i18n from '@i18n/config';
import { translateBulkSlotName } from '@i18n/localization';
import type { BulkSimItemSlot } from '@sim/bulk/utils';

import { type DropsItem, type DropsItemList, dropsItemsBySlot, dropsItemsBySourceParent } from './items';
import { type DropsNames, dropsSourceLabel, type DropsSourceNode } from './sources';

export type DropsGrouping = 'slot' | 'source';

export const DROPS_RAIL_ALL = 'all';

/**
 * One entry of the items dialog's rail. `source` is the source key of a source group, which its rows leave out of their
 * own sources. A source group sits under its `parent`, a group of its own that holds every item of its source groups.
 */
export interface DropsRailGroup {
	key: string;
	source?: string;
	parent?: string;
	title: string;
	items: readonly DropsItem[];
}

export interface DropsRailParent {
	group: DropsRailGroup;
	leaves: DropsRailGroup[];
}

const parentKey = (key: string) => `parent:${key}`;

export const dropsSlotRailKey = (slot: BulkSimItemSlot) => `slot:${slot}`;

export const dropsRailParents = (list: DropsItemList, tree: readonly DropsSourceNode[], names: DropsNames): DropsRailParent[] =>
	dropsItemsBySourceParent(list, tree, names).map(parent => ({
		group: { key: parentKey(parent.key), title: parent.label, items: parent.items },
		leaves: parent.leaves.map(({ key, label, items }) => ({ key, source: key, parent: parentKey(parent.key), title: label.label, items })),
	}));

/** All, then a group per slot or each parent followed by its sources. All lists the list itself, which holds each item once whatever the grouping. */
export const dropsRailGroups = (list: DropsItemList, grouping: DropsGrouping, parents: readonly DropsRailParent[]): DropsRailGroup[] => [
	{ key: DROPS_RAIL_ALL, title: i18n.t('bulk_tab.drops.setup.all'), items: list.items },
	...(grouping === 'slot'
		? dropsItemsBySlot(list).map(({ slot, items }) => ({ key: dropsSlotRailKey(slot), title: translateBulkSlotName(slot), items }))
		: parents.flatMap(parent => [parent.group, ...parent.leaves])),
];

/** The labels of the item's selected sources but `source`, the source group its row sits in. */
export const dropsOtherSources = (entry: DropsItem, source: string | undefined, names: DropsNames): string[] =>
	entry.sourceKeys.filter(key => key !== source).map(key => dropsSourceLabel(key, names).label);

export interface DropsRailState {
	grouping: DropsGrouping;
	openKey: string;
	/** From md up the rail is the tree of rows, where a parent only expands. Below md it is a row of chips. */
	medium: boolean;
	/** The parents expanded in the md-up rail. */
	expanded: ReadonlySet<string>;
}

/**
 * The keys of the entries a press can open, in rail order, which the arrow keys step over. By source, that is the
 * sources of the expanded parents from md up and the parents below md. The open entry keeps its place among them when
 * its row is hidden, so the keys step on from it.
 */
export const dropsRailKeys = (groups: readonly DropsRailGroup[], { grouping, openKey, medium, expanded }: DropsRailState): string[] =>
	groups
		.filter(
			group =>
				grouping === 'slot' ||
				group.key === DROPS_RAIL_ALL ||
				group.key === openKey ||
				(medium ? group.parent !== undefined && expanded.has(group.parent) : group.parent === undefined),
		)
		.map(group => group.key);
