// How a Drops run sends its request: the worn gear gemmed as the baseline, candidates for the items the cache does not
// hold, and the cached items' rows joined to what the sim returns.
import type { Gear } from '@sim/proto/gear';
import type { Sim } from '@sim/sim';
import type { IndividualSimHost } from '@sim/sim_host';

import { dropsCacheHits, dropsUncachedSettings, storeDropsRows, withDropsCachedRows } from '../drops/cache';
import type { DropsRequest } from '../drops/request';
import { type DropsBaseline, solveDropsBaseline } from './baseline';
import type { CoreBulkSimResult } from './core_sim';

interface DropsAnswer {
	baseline: DropsBaseline;
	/** With the cached items' rows, and its constraint counts in items. */
	result: CoreBulkSimResult;
	/** How many of the selected items the cache held, and how many went to the sim. Null with the cache off. */
	cached: { items: number; rows: number; simmed: number } | null;
}

/** The gear sets the settings make on `baselineGear`, one new item each. No item makes none, which the sim must not be asked for. */
const dropsCandidates = async (sim: Sim, settings: DropsRequest['bulkSettings'], baselineGear: Gear): Promise<Gear[]> => {
	if (!settings.items.length) return [];
	const { error, candidates } = await sim.getBulkCandidates(settings, baselineGear);
	if (error) throw new Error(error.message);
	return candidates.flatMap(({ gear }) => (gear ? [sim.db.lookupEquipmentSpec(gear)] : []));
};

/** Runs `request` on `currentGear`, the gear worn as the run starts. `send` gives it to the sim. */
export const sendDropsRequest = async (
	{ sim, player }: IndividualSimHost<any>,
	request: DropsRequest,
	currentGear: Gear,
	abortSignal: AbortSignal,
	send: (request: DropsRequest) => Promise<CoreBulkSimResult>,
): Promise<DropsAnswer> => {
	const { bulkSettings, overrides, reforgeConfig } = request;
	const baseline: DropsBaseline = reforgeConfig
		? await solveDropsBaseline(player, reforgeConfig, bulkSettings.statConstraints, abortSignal)
		: { gear: currentGear, gems: 'worn' };
	const hits = await dropsCacheHits(sim, request, baseline);
	const uncached = hits ? dropsUncachedSettings(bulkSettings, hits.entries) : bulkSettings;
	const candidates = await dropsCandidates(sim, uncached, baseline.gear);
	const result = await send({ bulkSettings: uncached, overrides: { ...overrides, baselineGear: baseline.gear, candidates }, reforgeConfig });
	const finished = { items: uncached.items, candidates, result, currentGear };
	if (hits) await storeDropsRows(hits, finished);
	return {
		baseline,
		result: withDropsCachedRows(sim, finished, hits),
		cached: hits && {
			items: hits.entries.size,
			rows: [...hits.entries.values()].reduce((sum, { rows }) => sum + rows.length, 0),
			simmed: uncached.items.length,
		},
	};
};
