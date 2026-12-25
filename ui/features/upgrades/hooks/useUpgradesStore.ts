import type { Spec } from '@generated/proto/common';
import { useSimHost } from '@sim/context/SimHostContext';
import type { Sim } from '@sim/sim';
import type { IndividualSimHost } from '@sim/sim_host';
import { subscribeGated } from '@sim/state/batch';
import type { StoreSubscribe } from '@sim/state/subscriptions';
import { useStore } from 'zustand';

import { followPhase } from '../model/follow_phase';
import { TAB_DEFAULT_ITERATIONS } from '../model/run_state';
import { UPGRADES_SETTINGS_STORAGE_KEY } from '../model/saved_entry';
import { openSavedUpgradesStore } from '../model/saved_settings';
import type { InitialSettings, UpgradesState, UpgradesStore } from '../model/upgrades_store';

export { selectRun, selectRunStatus, selectSettledSignature, selectSort } from '../model/upgrades_store';

const INITIAL_SETTINGS: InitialSettings = { iterations: TAB_DEFAULT_ITERATIONS };

const stores = new WeakMap<Sim, UpgradesStore>();

export function upgradesStoreFor(host: IndividualSimHost<Spec>): UpgradesStore {
	let store = stores.get(host.sim);
	if (!store) {
		store = openSavedUpgradesStore(INITIAL_SETTINGS, host.sim.env.storage, host.getStorageKey(UPGRADES_SETTINGS_STORAGE_KEY));
		stores.set(host.sim, store);
		followPhase(store, host);
	}
	return store;
}

export const useUpgradesStoreApi = (): UpgradesStore => upgradesStoreFor(useSimHost());

export const numberSettingSource = (field: 'iterations') => ({
	storeSubscribe:
		(store: UpgradesStore): StoreSubscribe =>
		listener =>
			subscribeGated(store.subscribe, state => state.settings[field], listener),
	getValue: (store: UpgradesStore): number => store.getState().settings[field],
});

export const useUpgradesStore = <T>(selector: (state: UpgradesState) => T): T => useStore(useUpgradesStoreApi(), selector);
