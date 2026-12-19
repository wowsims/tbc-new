import type { Spec } from '@generated/proto/common';
import type { IndividualSimHost } from '@sim/sim_host';

import { poolFor } from './data/data';
import type { ContentPhase } from './engine/types';
import { followPhaseChanges } from './phase_changes';
import { sourceKeysInPool } from './settings_pool';
import { specIdFor } from './spec_id';
import type { UpgradesStore } from './upgrades_store';

export function followPhase(store: UpgradesStore, host: IndividualSimHost<Spec>): void {
	const { sim, player } = host;
	const specId = specIdFor(player.getSpec());
	if (!specId) return;
	const sourcesAt = (phase: number) => sourceKeysInPool(poolFor(host, host.individualConfig.presets.gear, phase as ContentPhase));
	followPhaseChanges(host, phase => store.getState().resetForNewPhase(sourcesAt(phase)));
	void sim.waitForInit().then(() => store.getState().dropUnofferedExclusions(sourcesAt(sim.getPhase())));
}
