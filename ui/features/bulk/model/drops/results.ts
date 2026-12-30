import type { PrecisionMetric } from '@generated/proto/api';
import { type Faction, type ItemRandomSuffix, type ItemSlot, ItemSpec } from '@generated/proto/common';
import type { UIItem } from '@generated/proto/ui';
import type { BulkDropsCombined, BulkRankedResult, BulkResults, TopGearResult } from '@sim/bulk/types';
import { type BulkHands, type BulkSimItemSlot, compareBulkSlots, getBulkItemSlot } from '@sim/bulk/utils';
import type { Database } from '@sim/proto/database';
import type { EquippedItem } from '@sim/proto/equipped_item';
import type { Gear } from '@sim/proto/gear';
import { BULK_DROPS_ORDERS, type BulkDropsOrder } from '@sim/state/sim_store';
import { pushTo } from '@sim/utils/collections';
import { sum } from '@sim/utils/math';

import { formatBulkItemName } from '../results/format';
import { baselineGap, byGain, gainPct, metricLead, otherRowMetrics } from '../results/row_metrics';
import { buildTieChains, isTiedWithBaseline, rowConf95, rowsTied } from '../results/tie_chains';
import { dropsFactionItems, dropsItemKey, wornItemKeys } from './items';
import { dropsLevelItemById } from './settings';
import { dropsItemSourceKeys, type DropsNames, dropsNamesOf, type DropsSourceLabel, dropsSourceLabel, dropsSourceText, isDropKey } from './sources';

/** Resolves through the faction filter but not the phase filter, as `dropsItemLookup` builds it. */
type DropsItemLookup = (id: number) => UIItem | undefined;

/** Each item as the faction filter leaves it, phase ignored, so a run's rows and the worn gear stay resolvable after a phase switch. */
const dropsItemLookup = (itemById: (id: number) => UIItem | undefined, faction: Faction): DropsItemLookup => {
	const resolved = new Map<number, UIItem | undefined>();
	return id => {
		if (!resolved.has(id)) {
			const item = itemById(id);
			resolved.set(id, item && dropsFactionItems([item], faction)[0]);
		}
		return resolved.get(id);
	};
};

/** By item id, the random suffix a run's item wears: a new item's as its rows wear it, else a worn item's. */
type DropsRunSuffixes = ReadonlyMap<number, ItemRandomSuffix>;

const dropsRunSuffixes = (currentGear: Gear, rowDetails: ReadonlyMap<BulkRankedResult, DropsRowDetails>): DropsRunSuffixes => {
	const suffixes = new Map<number, ItemRandomSuffix>();
	for (const equipped of [...currentGear.asArray(), ...[...rowDetails.values()].map(details => details.newItem)]) {
		if (equipped?.randomSuffix) suffixes.set(equipped.id, equipped.randomSuffix);
	}
	return suffixes;
};

/** The item's name with its suffix, or `#<id>` for an item the lookup does not resolve. */
const runItemName = (id: number, itemById: DropsItemLookup, suffixes: DropsRunSuffixes): string => {
	const item = itemById(id);
	return item ? formatBulkItemName(item, suffixes.get(id)) : `#${id}`;
};

// The first entry with the largest value.
const largest = <T>(entries: readonly T[], value: (entry: T) => number): T | undefined =>
	entries.reduce<T | undefined>((top, entry) => (top === undefined || value(entry) > value(top) ? entry : top), undefined);

/** The one item a single-change row wears that is not among the current gear's `wornItemKeys`, or null for the current gear's row. */
export const dropsNewItem = (gear: Gear, worn: ReadonlySet<string>): EquippedItem | null =>
	gear.asArray().find(equipped => equipped !== null && !worn.has(dropsItemKey(equipped.asSpec()))) ?? null;

/** Ahead of the current gear by `metricLead` and told apart from it. */
const isDropsUpgrade = (row: TopGearResult, current: TopGearResult, iterations: number, metric: PrecisionMetric): boolean =>
	metricLead(baselineGap(row, current), metric) > 0 && !isTiedWithBaseline(row, current, iterations);

export interface DropsResultItem {
	itemId: number;
	/** The item's best row: slot, hand and enchant. Its proven upgrade with the largest gain, else its row with the largest gain. */
	best: BulkRankedResult;
	/** Every row of the item that is a proven upgrade, largest gain first. It is empty when none is. */
	upgradeRows: readonly BulkRankedResult[];
	upgrade: boolean;
	/** `metricLead` of the best row, negative for a loss. */
	gain: number;
	/** `baselineGap` of the best row: the row minus the current gear, whichever way the metric ranks. */
	diff: number;
}

export interface DropsRowDetails {
	/** Null on the current gear's row. */
	newItem: EquippedItem | null;
	/** The slot the new item sits in, or undefined on the current gear's row. */
	slot: ItemSlot | undefined;
	/** The run's sources of the new item as `dropsSourceText` names them. The list is empty on the current gear's row. */
	sources: string[];
}

// `lookupEquipmentSpec` packs a result's items into the first free slot each fits. So a ring or trinket simmed in the
// second slot beside an empty first one reads as the first slot's candidate, and the two rows show one gear with one
// result. The first row stands for both.
const distinctGear = <T extends TopGearResult>(rows: readonly T[]): T[] =>
	rows.filter((row, index) => !rows.slice(0, index).some(earlier => earlier.gear.equals(row.gear)));

/** By the best row's gain, largest first, with the current gear's row left out. */
const dropsResultItems = (results: BulkResults, rowDetails: ReadonlyMap<BulkRankedResult, DropsRowDetails>, metric: PrecisionMetric): DropsResultItem[] => {
	const { originalGearResults: current, iterations } = results;
	const rowsById = new Map<number, BulkRankedResult[]>();
	for (const [row, { newItem }] of rowDetails) {
		if (newItem) pushTo(rowsById, newItem.id, row);
	}
	return [...rowsById]
		.map(([itemId, rows]) => {
			const ranked = distinctGear(byGain(rows, current, metric));
			const proven = ranked.filter(row => isDropsUpgrade(row, current, iterations, metric));
			const best = proven[0] ?? ranked[0];
			const diff = baselineGap(best, current);
			return { itemId, best, upgradeRows: proven, upgrade: proven.length > 0, gain: metricLead(diff, metric), diff };
		})
		.sort((a, b) => b.gain - a.gain);
};

/** The item's source keys among the run's selected ones. */
const runSourceKeys = (id: number, runSources: ReadonlySet<string>, names: DropsNames, itemById: DropsItemLookup): string[] => {
	const item = itemById(id);
	return item ? dropsItemSourceKeys(item, names).filter(key => runSources.has(key)) : [];
};

export interface DropsSourceGroup {
	key: string;
	label: DropsSourceLabel;
	/** Best first. */
	items: readonly DropsResultItem[];
	/** Worn items this source drops, shown as "worn". */
	wornIds: readonly number[];
	upgrades: number;
	/** The card's strip, worn items included, as its "N of M" counts it. */
	total: number;
	/** The items the database lists for the source, whatever the level cutoff, the phase, the side, the class or the selection. */
	lootTable: number;
}

/** By row, each row's new item, its slot and the run's sources of it. */
const dropsRowDetails = (
	results: BulkResults,
	runSources: ReadonlySet<string>,
	names: DropsNames,
	itemById: DropsItemLookup,
): Map<BulkRankedResult, DropsRowDetails> => {
	const worn = wornItemKeys(results.currentGear);
	return new Map(
		results.chains.flat().map(row => {
			const newItem = dropsNewItem(row.gear, worn);
			const slot = newItem ? row.gear.getItemSlots().find(candidate => row.gear.getEquippedItem(candidate) === newItem) : undefined;
			const sources = newItem ? runSourceKeys(newItem.id, runSources, names, itemById).map(key => dropsSourceText(key, names)) : [];
			return [row, { newItem, slot, sources }];
		}),
	);
};

/** The upgrade with the largest gain, or undefined when none upgrades. */
const topUpgrade = (items: readonly DropsResultItem[]) =>
	largest(
		items.filter(entry => entry.upgrade),
		entry => entry.gain,
	);

// The largest gain among a card's upgrades, so a tied row above them does not lead the card. On a card with none it is its first item's.
const bestGain = (group: DropsSourceGroup) => (topUpgrade(group.items) ?? group.items[0]).gain;

// Best gain first, groups with no upgrade last.
const byBestGain = (a: DropsSourceGroup, b: DropsSourceGroup) => Number(b.upgrades > 0) - Number(a.upgrades > 0) || bestGain(b) - bestGain(a);

/** By selected key, how many items the database lists for the source. */
const dropsLootTables = (db: Database, runSources: ReadonlySet<string>, names: DropsNames): Map<string, number> => {
	const sizes = new Map<string, number>();
	for (const item of db.getAllItems()) {
		for (const key of dropsItemSourceKeys(item, names)) {
			if (runSources.has(key)) sizes.set(key, (sizes.get(key) ?? 0) + 1);
		}
	}
	return sizes;
};

/**
 * One card per selected leaf the run's rows reach, best gain first, groups with no upgrade last. A card's items resolve
 * from the database that `lootTables` counts, each with some of its sources, so a card's loot table holds every item of
 * the card.
 */
const dropsSourceGroups = (
	items: readonly DropsResultItem[],
	runSources: ReadonlySet<string>,
	currentGear: Gear,
	itemById: DropsItemLookup,
	names: DropsNames,
	lootTables: ReadonlyMap<string, number>,
): DropsSourceGroup[] => {
	const itemsByKey = new Map<string, DropsResultItem[]>();
	for (const entry of items) {
		for (const key of runSourceKeys(entry.itemId, runSources, names, itemById)) pushTo(itemsByKey, key, entry);
	}
	// A worn item the run simmed with another suffix shows as that new item.
	const simmed = new Set(items.map(entry => entry.itemId));
	const wornShown = new Set(currentGear.asArray().flatMap(equipped => (equipped && !simmed.has(equipped.id) ? [equipped.id] : [])));
	const wornByKey = new Map<string, number[]>();
	for (const id of wornShown) {
		for (const key of runSourceKeys(id, runSources, names, itemById)) pushTo(wornByKey, key, id);
	}
	return [...itemsByKey]
		.map(([key, groupItems]) => {
			const wornIds = wornByKey.get(key) ?? [];
			return {
				key,
				label: dropsSourceLabel(key, names),
				items: groupItems,
				wornIds,
				upgrades: groupItems.filter(entry => entry.upgrade).length,
				total: groupItems.length + wornIds.length,
				lootTable: lootTables.get(key)!,
			};
		})
		.sort(byBestGain);
};

const upgradeShare = (group: DropsSourceGroup) => group.upgrades / group.total;

const byShare = (a: DropsSourceGroup, b: DropsSourceGroup) => upgradeShare(b) - upgradeShare(a) || bestGain(b) - bestGain(a);

// A drop hands out one item of the source's loot table. The database holds no drop chance and no count of items per
// kill, so each item of the table is as likely, and the card's upgrade gains are spread over the whole table. Any other
// source hands out the item the player picks, so its card counts its best upgrade whole.
const gainPerDrop = (group: DropsSourceGroup) =>
	isDropKey(group.key) ? sum(group.items.filter(entry => entry.upgrade).map(entry => entry.gain)) / group.lootTable : bestGain(group);

const byGainPerDrop = (a: DropsSourceGroup, b: DropsSourceGroup) => gainPerDrop(b) - gainPerDrop(a) || bestGain(b) - bestGain(a);

/**
 * Best gain first, groups with no upgrade last. Cards whose best upgrade ties with the best upgrade of the card leading
 * them go by gain per drop, then best gain. Each tie is with the leader, never chained through a neighbour, so a card can
 * only pass cards within the error of its own gain.
 */
const recommendedOrder = <T extends DropsSourceGroup>(groups: readonly T[], iterations: number): T[] => {
	const sorted = [...groups].sort(byBestGain);
	const runs: Array<{ leader: TopGearResult; groups: T[] }> = [];
	for (const group of sorted.filter(entry => entry.upgrades > 0)) {
		const top = topUpgrade(group.items)!.best;
		const run = runs.at(-1);
		if (run && rowsTied(run.leader, top, null, iterations)) run.groups.push(group);
		else runs.push({ leader: top, groups: [group] });
	}
	return [...runs.flatMap(run => run.groups.sort(byGainPerDrop)), ...sorted.filter(group => !group.upgrades)];
};

/** A combined set leads the current gear by more than its 95% margin, the rule a single upgrade passes. An unpaired set never does. */
const isProvenCombined = (set: BulkDropsCombined, metric: PrecisionMetric): boolean => set.margin > 0 && metricLead(set.gain, metric) > set.margin;

/**
 * A card's combined gain as it shows: its value on the current gear's, and its gain and margin in % of the combined
 * request's own baseline (`marginPct` 0 to leave it out). `proven` is true when the gain clears that margin, as a single
 * upgrade must. `leftOut` names the upgrades a conflict kept out. A set that `failsConstraints` was not simmed, so the
 * figures mean nothing.
 */
export interface DropsCombinedView {
	value: number;
	pct: number;
	marginPct: number;
	proven: boolean;
	failsConstraints: boolean;
	items: readonly string[];
	leftOut: readonly string[];
}

const dropsCombinedView = (set: BulkDropsCombined, currentAvg: number, nameOf: (id: number) => string, metric: PrecisionMetric): DropsCombinedView => ({
	value: currentAvg + set.gain,
	pct: gainPct(set.gain, set.baselineAvg),
	marginPct: gainPct(set.margin, set.baselineAvg),
	proven: isProvenCombined(set, metric),
	failsConstraints: !!set.failsConstraints,
	items: set.itemIds.map(nameOf),
	leftOut: set.leftOutIds.map(nameOf),
});

export interface DropsStripEntry {
	itemId: number;
	/** Undefined when the database does not hold the item. */
	item: UIItem | undefined;
	randomSuffix: ItemRandomSuffix | null;
	name: string;
	/** Null on a worn item. */
	gainPct: number | null;
	upgrade: boolean;
	/** The row the item's Equip wears, null on a worn item. */
	best: BulkRankedResult | null;
}

/** A card as the Sources view shows it, on the run's current gear. */
export interface DropsCardView extends DropsSourceGroup {
	/** How the Items view's filter names the source. */
	text: string;
	/** Every item the source dropped, best first, then the worn ones. */
	strip: readonly DropsStripEntry[];
	/** The card's best upgrade, null on a card with no upgrade. */
	best: { value: number; pct: number } | null;
	/** The source's upgrades simmed together as one set, or null when the run simmed none for it. */
	combined: DropsCombinedView | null;
}

const dropsCardView = (
	group: DropsSourceGroup,
	currentAvg: number,
	{ itemById, suffixes, names, metric }: { itemById: DropsItemLookup; suffixes: DropsRunSuffixes; names: DropsNames; metric: PrecisionMetric },
	set: BulkDropsCombined | undefined,
): DropsCardView => {
	const nameOf = (id: number) => runItemName(id, itemById, suffixes);
	const named = (id: number) => ({ itemId: id, item: itemById(id), randomSuffix: suffixes.get(id) ?? null, name: nameOf(id) });
	const top = topUpgrade(group.items);
	return {
		...group,
		text: dropsSourceText(group.key, names),
		strip: [
			...group.items.map(entry => ({ ...named(entry.itemId), gainPct: gainPct(entry.diff, currentAvg), upgrade: entry.upgrade, best: entry.best })),
			...group.wornIds.map(id => ({ ...named(id), gainPct: null, upgrade: false, best: null })),
		],
		best: top ? { value: currentAvg + top.diff, pct: gainPct(top.diff, currentAvg) } : null,
		combined: set ? dropsCombinedView(set, currentAvg, nameOf, metric) : null,
	};
};

/** The summary tiles of a Drops run. */
export interface DropsSummary {
	/** The current gear's mean of the ranked metric and the 95% margin of that mean. */
	current: { avg: number; plusMinus: number };
	/** The upgrade with the largest gain, or null when nothing upgrades. */
	bestDrop: { name: string; value: number; pct: number } | null;
	/** The Recommended order's first card whatever order the view shows, or null when no card holds an upgrade. */
	farmFirst: { label: string; detail: string; upgrades: number; total: number } | null;
}

const dropsSummaryView = (
	results: BulkResults,
	items: readonly DropsResultItem[],
	cards: readonly DropsCardView[],
	nameOf: (id: number) => string,
): DropsSummary => {
	const { originalGearResults: current, iterations } = results;
	const currentAvg = current.dpsMetrics.avg;
	const best = topUpgrade(items);
	const [first] = recommendedOrder(cards, iterations);
	return {
		current: { avg: currentAvg, plusMinus: rowConf95(current, iterations) },
		bestDrop: best ? { name: nameOf(best.itemId), value: currentAvg + best.diff, pct: gainPct(best.diff, currentAvg) } : null,
		farmFirst: first?.upgrades ? { ...first.label, upgrades: first.upgrades, total: first.total } : null,
	};
};

export interface DropsRun {
	/** By the best row's gain, largest first, with the current gear's row left out. */
	items: readonly DropsResultItem[];
	/** One card per selected leaf the run's rows reach, best gain first, cards with no upgrade last. */
	cards: readonly DropsCardView[];
	summary: DropsSummary;
	/** By row, each row's new item, its slot and the run's sources of it. */
	rowDetails: ReadonlyMap<BulkRankedResult, DropsRowDetails>;
	/** The metric the run ranked on. */
	metric: PrecisionMetric;
}

/**
 * A Drops run as its results show it, from the sources it started with: the items through the faction the run started
 * on and no phase filter, so a run's items keep their cards after a phase switch. The level cutoff applies, so a stale
 * selection of a source the tree hides makes no card. Gains go the way `metric` ranks. `combined` holds the run's
 * Combined gain sets by card key.
 */
export const dropsRunGroups = (
	db: Database,
	results: BulkResults,
	runSources: readonly string[],
	runFaction: Faction,
	metric: PrecisionMetric,
	combined: ReadonlyMap<string, BulkDropsCombined> | null = null,
): DropsRun => {
	const itemById = dropsItemLookup(dropsLevelItemById(db), runFaction);
	const names = dropsNamesOf(db);
	const runKeys: ReadonlySet<string> = new Set(runSources);
	const rowDetails = dropsRowDetails(results, runKeys, names, itemById);
	const items = dropsResultItems(results, rowDetails, metric);
	const currentAvg = results.originalGearResults.dpsMetrics.avg;
	const suffixes = dropsRunSuffixes(results.currentGear, rowDetails);
	const cards = dropsSourceGroups(items, runKeys, results.currentGear, itemById, names, dropsLootTables(db, runKeys, names)).map(group =>
		dropsCardView(group, currentAvg, { itemById, suffixes, names, metric }, combined?.get(group.key)),
	);
	const nameOf = (id: number) => runItemName(id, itemById, suffixes);
	return { items, cards, summary: dropsSummaryView(results, items, cards, nameOf), rowDetails, metric };
};

/** The Sources view's orders, Combined gain only on a run with combined results. */
export const dropsOrders = (combined: boolean): BulkDropsOrder[] => BULK_DROPS_ORDERS.filter(order => order !== 'combined' || combined);

/**
 * The cards in the Sources view's order, where `zone` goes by the label's detail, a drop's zone or any other source's
 * category. Groups with no upgrade come last under every order but `zone`, where they come last in their zone. Combined
 * gains go the way `metric` ranks.
 */
export const dropsOrderedGroups = <T extends DropsSourceGroup>(
	groups: readonly T[],
	order: BulkDropsOrder,
	iterations: number,
	combined: ReadonlyMap<string, BulkDropsCombined> | null,
	metric: PrecisionMetric,
): T[] => {
	switch (order) {
		case 'recommended':
			return recommendedOrder(groups, iterations);
		case 'gain':
			return [...groups].sort(byBestGain);
		case 'upgrades':
			return [...groups].sort((a, b) => b.upgrades - a.upgrades || byShare(a, b));
		case 'zone':
			return recommendedOrder(groups, iterations).sort((a, b) => a.label.detail.localeCompare(b.label.detail));
		case 'combined': {
			const of = (group: DropsSourceGroup) => {
				const set = combined?.get(group.key);
				return set?.failsConstraints ? undefined : set;
			};
			return [...groups].sort((a, b) => {
				const [setA, setB] = [of(a), of(b)];
				if (setA === undefined || setB === undefined) return Number(setA === undefined) - Number(setB === undefined) || byBestGain(a, b);
				return (
					Number(isProvenCombined(setB, metric)) - Number(isProvenCombined(setA, metric)) ||
					metricLead(setB.gain, metric) - metricLead(setA.gain, metric)
				);
			});
		}
	}
};

// One card's items, or every item with no source.
const itemsUnder = ({ items, cards }: DropsRun, source: string | null): readonly DropsResultItem[] =>
	source === null ? items : (cards.find(card => card.key === source)?.items ?? []);

/**
 * The items under `source` that are clear downgrades: the row the Items view lists is a proven loss in the run's metric and
 * a proven gain in none of `otherMetrics`, the ones listed under it. So a tank keeps an item that costs damage dealt and
 * saves damage taken.
 */
export const dropsDowngrades = (
	results: BulkResults,
	run: DropsRun,
	source: string | null,
	otherMetrics: readonly PrecisionMetric[],
): ReadonlySet<DropsResultItem> => {
	const { originalGearResults: current, iterations } = results;
	const gainsElsewhere = (row: BulkRankedResult) =>
		otherRowMetrics(row, results, otherMetrics, { drops: true }).some(
			({ metric, diff, significance }) => significance.isDiff && metricLead(diff, metric) > 0,
		);
	return new Set(itemsUnder(run, source).filter(({ best, gain }) => gain < 0 && !isTiedWithBaseline(best, current, iterations) && !gainsElsewhere(best)));
};

export interface DropsSlotRows {
	slot: BulkSimItemSlot;
	/** The items with a proven upgrade among the section's rows, counted once however many slots they upgrade. */
	upgrades: number;
	/** Largest gain first, tied rows chained within the section alone. */
	chains: BulkRankedResult[][];
}

/**
 * The Items view. By gain it is one ranking: the current gear's row and each item's proven upgrade rows, or its best row
 * when it has none, largest gain first. By slot it is those rows but the current gear's, one section per slot group the
 * new item sits in, in equipment order, as the items dialog groups them. A dual wielder's hands are one group, beside
 * an Off Hand group where the off hand splits. When `source` is given, the rows hold one card's items only. `hidden` items
 * are left out.
 */
export type DropsItemsView = { bySlot: false; chains: BulkRankedResult[][] } | { bySlot: true; sections: DropsSlotRows[] };

export const dropsItemsView = (
	results: BulkResults,
	run: DropsRun,
	{ source, bySlot, hands, hidden }: { source: string | null; bySlot: boolean; hands: BulkHands; hidden?: ReadonlySet<DropsResultItem> },
): DropsItemsView => {
	const { items, rowDetails, metric } = run;
	const { originalGearResults: current, iterations } = results;
	const shown = itemsUnder(run, source).filter(entry => !hidden?.has(entry));
	const kept = new Set([current, ...shown.flatMap(entry => (entry.upgrade ? entry.upgradeRows : [entry.best]))]);
	const rows = byGain(
		results.chains.flat().filter(row => kept.has(row)),
		current,
		metric,
	);
	if (!bySlot) return { bySlot, chains: buildTieChains(rows, current, iterations) };
	const upgradeRows = new Set(items.flatMap(entry => entry.upgradeRows));
	const rowsBySlot = new Map<BulkSimItemSlot, BulkRankedResult[]>();
	for (const row of rows) {
		const { newItem, slot } = rowDetails.get(row)!;
		if (slot !== undefined) pushTo(rowsBySlot, getBulkItemSlot(newItem!.item, slot, hands), row);
	}
	const order = compareBulkSlots(hands);
	const sections = [...rowsBySlot]
		.sort(([a], [b]) => order(a, b))
		.map(([slot, slotRows]) => ({
			slot,
			upgrades: new Set(slotRows.filter(row => upgradeRows.has(row)).map(row => rowDetails.get(row)!.newItem!.id)).size,
			chains: buildTieChains(slotRows, null, iterations),
		}));
	return { bySlot, sections };
};

/**
 * Why a run's results no longer describe the player. `gear`: the worn gear is neither the gear the run started on nor
 * its baseline, that gear regemmed, which every row was simmed against. `selection`: the gear is the run's, and the
 * selected items went from `from` to `to`. `metric`: the gear and the selection are the run's, and a run now would rank
 * on another metric. `setup`: the gear, the selection and the metric are the run's, and another input of the request
 * differs, such as the encounter, the talents, the rotation, a buff or a consumable.
 */
export type DropsStale = { kind: 'gear' } | { kind: 'selection'; from: number; to: number } | { kind: 'metric' } | { kind: 'setup' };

/**
 * The selected items, sorted as `dropsSelectedItemSpecs` gives them, the metric a run ranks on, and the key
 * `dropsSetupKey` gives the request as it stands.
 */
export interface DropsStaleSetup {
	selected: readonly ItemSpec[];
	metric: PrecisionMetric;
	key: string | null;
}

/**
 * Null while the worn gear, the selection with its suffixes, the metric and the request's key are the run's. A key that
 * is null on either side counts as the run's.
 */
export const dropsStale = (
	results: BulkResults,
	gear: Gear,
	run: { selected: readonly ItemSpec[]; key: string | null },
	now: DropsStaleSetup,
): DropsStale | null => {
	if (!results.currentGear.equals(gear) && !results.originalGearResults.gear.equals(gear)) return { kind: 'gear' };
	if (run.selected.length !== now.selected.length || run.selected.some((spec, index) => !ItemSpec.equals(spec, now.selected[index])))
		return { kind: 'selection', from: run.selected.length, to: now.selected.length };
	if (results.metric !== now.metric) return { kind: 'metric' };
	if (run.key !== null && now.key !== null && run.key !== now.key) return { kind: 'setup' };
	return null;
};
