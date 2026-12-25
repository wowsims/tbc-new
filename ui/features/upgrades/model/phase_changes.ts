import type { Spec } from '@generated/proto/common';
import type { Sim } from '@sim/sim';
import type { IndividualSimHost } from '@sim/sim_host';
import { subscribeSimField } from '@sim/state/subscriptions';

import { forgetSelectedGearSets, UPGRADES_SETTINGS_STORAGE_KEY } from './saved_entry';

type Follower = (phase: number) => void;

const watches = new WeakMap<Sim, { follower?: Follower }>();

export function watchPhaseChanges(host: IndividualSimHost<Spec>): void {
	const { sim } = host;
	if (watches.has(sim)) return;
	const watch: { follower?: Follower } = {};
	watches.set(sim, watch);
	const onPhaseChange = () => {
		if (watch.follower) watch.follower(sim.getPhase());
		else forgetSelectedGearSets(sim.env.storage, host.getStorageKey(UPGRADES_SETTINGS_STORAGE_KEY));
	};
	void sim.waitForInit().then(() => subscribeSimField(sim, 'phase')(onPhaseChange));
}

export function followPhaseChanges(host: IndividualSimHost<Spec>, follower: Follower): void {
	watchPhaseChanges(host);
	watches.get(host.sim)!.follower = follower;
}
