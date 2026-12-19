import { BulkTopResults } from '@generated/proto/ui';
import type { Player } from '@sim/player/player';
import { patchBulkState, storeBulkTopResults } from '@sim/settings/bulk_settings';
import type { BulkSlice } from '@sim/state/sim_store';
import { BULK_SIM_DEFAULT_TOP_RESULTS } from '@sim/wasm/bulk_sim/constants_auto_gen';

/** How many results a batch ranks, where 0 is All. With power tools off it ranks 5, whatever is stored. */
export const bulkTopResults = (powerTools: boolean, slice: Pick<BulkSlice, 'gearTopResults'>): number =>
	powerTools ? slice.gearTopResults : BULK_SIM_DEFAULT_TOP_RESULTS;

// 0 is All. No `settings` bump: the cap changes neither the combination count nor the stored BulkSettings.
export const setBulkTopResults = (player: Player<any>, topResults: number) => {
	patchBulkState(player, { gearTopResults: topResults });
	storeBulkTopResults(player, BulkTopResults.create({ gear: topResults }));
};
