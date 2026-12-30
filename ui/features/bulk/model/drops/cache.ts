import { BulkMetricResult, type BulkSettings, DistributionMetrics } from '@generated/proto/api';
import { EquipmentSpec, ItemSpec } from '@generated/proto/common';
import type { TopGearResult } from '@sim/bulk/types';
import { dropsBaselineKey, type DropsCacheEntry, dropsCacheOn, type DropsCacheRow, readDropsCache, writeDropsCache } from '@sim/cache/drops_cache';
import type { Gear } from '@sim/proto/gear';
import type { Sim } from '@sim/sim';

import { rowIterations } from '../results/tie_chains';
import type { DropsBaseline } from '../run/baseline';
import type { CoreBulkSimResult } from '../run/core_sim';
import { dropsItemKey, wornItemKeys } from './items';
import { type DropsRequest, dropsRequestKey } from './request';
import { dropsNewItem } from './results';

/** By item id, what the cache holds of the selected items. A selected item's candidates never hold another one, so each is cached on its own. */
export type DropsCachedItems = ReadonlyMap<number, DropsCacheEntry>;

/** A run's cache read: its key, the baseline as the request sends it, and the entries measured against that baseline. */
export interface DropsCacheHits {
	key: string;
	baseline: EquipmentSpec;
	baselineKey: string;
	entries: DropsCachedItems;
}

// The request key leaves out the items, so each item's key names its suffix too.
const itemKey = (key: string, spec: ItemSpec) => `${key}:${dropsItemKey(spec)}`;

const readEntries = async (key: string, items: readonly ItemSpec[], valid: (entry: DropsCacheEntry) => boolean): Promise<DropsCachedItems> => {
	const stored = await readDropsCache(items.map(item => itemKey(key, item)));
	return new Map(
		items.flatMap(item => {
			const entry = stored.get(itemKey(key, item));
			return entry && valid(entry) ? [[item.id, entry] as const] : [];
		}),
	);
};

/**
 * What the count row takes as cached, before anything is solved, so whatever baseline an entry names. The request's key
 * holds all the baseline's solve depends on, so only a failed solve makes a run find another one. Null with the cache
 * off or when the request cannot be built.
 */
export const dropsCachedItems = async (sim: Sim, request: DropsRequest): Promise<DropsCachedItems | null> => {
	const key = dropsCacheOn() ? dropsRequestKey(sim, request) : null;
	return key === null ? null : readEntries(key, request.bulkSettings.items, () => true);
};

/** What a run takes as cached once its baseline is gemmed. Null as `dropsCachedItems` is. */
export const dropsCacheHits = async (sim: Sim, request: DropsRequest, { gear, gems }: DropsBaseline): Promise<DropsCacheHits | null> => {
	const key = dropsCacheOn() ? dropsRequestKey(sim, request) : null;
	if (key === null) return null;
	const { bulkSettings, overrides, reforgeConfig } = request;
	const sent = sim.makeBulkSimRequest(bulkSettings, { ...overrides, baselineGear: gear }, reforgeConfig);
	const baseline = sent.baseRequest!.raid!.parties[0].players[0].equipment!;
	const baselineKey = dropsBaselineKey(baseline, gems);
	return { key, baseline, baselineKey, entries: await readEntries(key, bulkSettings.items, entry => entry.baseline === baselineKey) };
};

/** The settings to generate a run's candidates from. With no item left the run has no candidate to generate, and the sim ranks the baseline alone. */
export const dropsUncachedSettings = (bulkSettings: BulkSettings, cached: DropsCachedItems): BulkSettings => ({
	...bulkSettings,
	items: bulkSettings.items.filter(item => !cached.has(item.id)),
});

const storedRow = (row: TopGearResult, baseline: EquipmentSpec, iterations: number): DropsCacheRow => ({
	slots: row.gear
		.asSpec()
		.items.flatMap((item, slot): Array<[number, ItemSpec]> => (ItemSpec.equals(item, baseline.items[slot] ?? ItemSpec.create()) ? [] : [[slot, item]]))
		.map(([slot, item]) => [slot, ItemSpec.toJson(item)]),
	avg: row.dpsMetrics.avg,
	stdev: row.dpsMetrics.stdev,
	n: rowIterations(row, iterations),
	sumSq: row.dpsMetrics.aggregatorData?.sumSq ?? 0,
	pairedErrorToBaseline: row.pairedErrorToBaseline,
	pairedDiffToBaseline: row.pairedDiffToBaseline,
	otherMetrics: (row.otherMetrics ?? []).map(result => BulkMetricResult.toJson(result)),
});

// No tie group: it groups the row with rows of the run that stored it.
const cachedRow = (sim: Sim, baseline: EquipmentSpec, row: DropsCacheRow): TopGearResult => {
	const spec = EquipmentSpec.clone(baseline);
	for (const [slot, item] of row.slots) {
		while (spec.items.length <= slot) spec.items.push(ItemSpec.create());
		spec.items[slot] = ItemSpec.fromJson(item);
	}
	return {
		gear: sim.db.lookupEquipmentSpec(spec),
		dpsMetrics: DistributionMetrics.create({ avg: row.avg, stdev: row.stdev, aggregatorData: { n: row.n, sumSq: row.sumSq } }),
		pairedErrorToBaseline: row.pairedErrorToBaseline,
		pairedDiffToBaseline: row.pairedDiffToBaseline,
		otherMetrics: row.otherMetrics.map(result => BulkMetricResult.fromJson(result)),
	};
};

/** A finished Drops request: what it sent and what the sim gave for it. */
export interface DropsFinishedRequest {
	/** The items its candidates were generated from. */
	items: readonly ItemSpec[];
	candidates: readonly Gear[];
	result: CoreBulkSimResult;
	currentGear: Gear;
}

/** By sent item id, its rows and whether the stat constraints dropped every one of its candidates. */
const sentItems = ({ items, candidates, result, currentGear }: DropsFinishedRequest): Map<number, { rows: TopGearResult[]; skipped: boolean }> => {
	const worn = wornItemKeys(currentGear);
	const newItemId = (gear: Gear) => dropsNewItem(gear, worn)?.id;
	const withCandidates = new Set(candidates.map(newItemId));
	const rows = new Map(items.map(item => [item.id, [] as TopGearResult[]]));
	for (const row of result.topGearResults) {
		const id = newItemId(row.gear);
		if (id !== undefined) rows.get(id)?.push(row);
	}
	return new Map(
		[...rows].map(([id, itemRows]) => [id, { rows: itemRows, skipped: result.skippedByConstraints > 0 && !itemRows.length && withCandidates.has(id) }]),
	);
};

/**
 * The run's rows, then the cached items' rows, which pair with the baseline only and tie with the others by their own
 * iterations. The constraint counts become items instead of gear sets, so a run that found some in the cache counts
 * what a full one does.
 */
export const withDropsCachedRows = (sim: Sim, finished: DropsFinishedRequest, hits: DropsCacheHits | null): CoreBulkSimResult => {
	const { result } = finished;
	const cached = [...(hits?.entries.values() ?? [])];
	const items = [...sentItems(finished).values(), ...cached];
	const skipped = items.filter(item => item.skipped).length;
	return {
		...result,
		topGearResults: [...result.topGearResults, ...cached.flatMap(({ rows }) => rows.map(row => cachedRow(sim, hits!.baseline, row)))],
		skippedByConstraints: skipped,
		checkedByConstraints: skipped && items.filter(item => item.skipped || item.rows.length).length,
	};
};

/** Stores a finished request's own rows under each item it sent, none for an item that made no candidate. */
export const storeDropsRows = (hits: DropsCacheHits, finished: DropsFinishedRequest): Promise<void> => {
	const { items, result } = finished;
	const sent = sentItems(finished);
	return writeDropsCache(
		items.map(item => {
			const { rows, skipped } = sent.get(item.id)!;
			return {
				key: itemKey(hits.key, item),
				entry: { rows: rows.map(row => storedRow(row, hits.baseline, result.iterations)), skipped, baseline: hits.baselineKey },
			};
		}),
	);
};
