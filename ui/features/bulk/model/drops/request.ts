import type { BulkSettings } from '@generated/proto/api';
import type { BulkSimOverrides } from '@sim/bulk/types';
import { dropsCacheKey } from '@sim/cache/drops_cache';
import { Gear } from '@sim/proto/gear';
import { bulkState } from '@sim/settings/bulk_settings';
import type { ReforgeOptimizeConfig, Sim } from '@sim/sim';
import type { IndividualSimHost } from '@sim/sim_host';

import { rankingMetricOf } from '../run/metric';
import { dropsRequestSettings, dropsTargetErrorPct } from './settings';

/**
 * A Drops request before anything is solved: on the worn gear, with no baseline and no candidates. A run adds both once
 * the gem optimizer has gemmed the baseline.
 */
export interface DropsRequest {
	bulkSettings: BulkSettings;
	overrides: BulkSimOverrides;
	/** Absent on a page without the gem optimizer. */
	reforgeConfig?: ReforgeOptimizeConfig;
}

/**
 * The Drops request a run sends, which the count's cache read builds too: on the current encounter, ranked to the
 * baseline at the Drops target on the shown metric, gemmed as Suggest Gems is set.
 */
export const dropsRequest = (host: IndividualSimHost<any>): DropsRequest => {
	const { player, sim } = host;
	return {
		bulkSettings: dropsRequestSettings(player),
		overrides: {
			encounter: sim.encounter.toProto(),
			rankToBaseline: true,
			topResults: 0,
			targetErrorPct: dropsTargetErrorPct(sim.getShowPowerTools(), bulkState(player)),
			rankingMetric: rankingMetricOf(host, 'drops'),
		},
		reforgeConfig: host.reforger?.getReforgeOptimizeConfig(player.getGear()),
	};
};

/** The cache key of a request `dropsRequest` gave, whatever the cache's state, or null when the request cannot be built. */
export const dropsRequestKey = (sim: Sim, { bulkSettings, overrides, reforgeConfig }: DropsRequest): string | null => {
	try {
		return dropsCacheKey(sim.makeBulkSimRequest(bulkSettings, overrides, reforgeConfig));
	} catch {
		return null;
	}
};

/**
 * `dropsRequestKey` with the worn gear left out. A run's results are outdated once it differs from the run's, and
 * `dropsStale` compares the gear itself, as the run's rows hold for the gear it started on and for its regemmed baseline.
 */
export const dropsSetupKey = (sim: Sim, request: DropsRequest): string | null =>
	dropsRequestKey(sim, { ...request, overrides: { ...request.overrides, baselineGear: new Gear({}) } });
