import { usePlayer } from '@sim/context/SimHostContext';
import { useReadyStoreSubscribe } from '@sim/hooks/useReadyStoreSubscribe';
import { useSimReady } from '@sim/hooks/useSimReady';
import type { Player } from '@sim/player/player';
import { bulkState } from '@sim/settings/bulk_settings';
import { subscribeAll, subscribeBulkChange, subscribePlayerField, subscribeSimField } from '@sim/state/subscriptions';
import { useMemo } from 'react';

import type { DropsItemList } from '../model/drops/items';
import { dropsSetupFor } from '../model/drops/settings';
import type { DropsNames, DropsSourceNode } from '../model/drops/sources';

export interface DropsSetupState {
	tree: DropsSourceNode[];
	selectedKeys: ReadonlySet<string>;
	list: DropsItemList;
	names: DropsNames;
}

// Null outside Drops mode. Drops runs with power tools on or off, so the mode alone says whether it runs. It reads the
// live mode, whose switch bumps `settings`, so the first render in Drops already holds the setup.
const readSetup = (player: Player<any>): DropsSetupState | null =>
	bulkState(player).mode === 'drops' ? { ...dropsSetupFor(player), selectedKeys: new Set(bulkState(player).dropsSources) } : null;

// Null until the database is loaded. Rebuilt when the database lands, and when the phase, the race (which sets the side
// `getFaction` reads), the gear, the EP weights (which pick each random suffix), the mode or the Drops selection changes.
// The mode and the selection bump `settings` and a gear change bumps `items`, both of which `subscribeBulkChange` watches.
export const useDropsSetupRead = (): DropsSetupState | null => {
	const player = usePlayer();
	const ready = useSimReady();
	const subscribe = useMemo(
		() =>
			subscribeAll([
				subscribeSimField(player.sim, 'phase'),
				subscribePlayerField(player, 'race'),
				subscribePlayerField(player, 'gear'),
				subscribePlayerField(player, 'epWeights'),
				subscribeBulkChange(player),
			]),
		[player],
	);
	return useReadyStoreSubscribe(subscribe, () => readSetup(player), ready);
};
