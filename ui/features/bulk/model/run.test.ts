import type { Player } from '@sim/player/player';
import { bulkState, seedBulkSettings } from '@sim/settings/bulk_settings';
import type { IndividualSimHost } from '@sim/sim_host';
import { createSimStore } from '@sim/state/sim_store';
import { describe, expect, it, vi } from 'vitest';

import { refreshBulkCombinations } from './run';

const REASON = 'no equippable pair of items available for grouped bulk slot 11';

const hostWith = (getBulkCombinationCount: ReturnType<typeof vi.fn>) => {
	const store = createSimStore();
	const player = { storeKey: 0, sim: { store }, getGear: () => ({ getEquippedItem: () => null }) } as unknown as Player<any>;
	seedBulkSettings(player);
	const handleCrash = vi.fn();
	const host = { player, sim: { getBulkCombinationCount }, handleCrash } as unknown as IndividualSimHost<any>;
	return { player, host, handleCrash };
};

describe('refreshBulkCombinations', () => {
	// The count runs again on every edit to the batch, so a crash here alerted on each one.
	it('keeps a selection with no combination as its reason beside the count, not a crash, and clears it once it gives some', async () => {
		const getBulkCombinationCount = vi.fn(async () => ({ combinations: 0, iterations: 0, error: { type: 0, message: REASON } }));
		const { player, host, handleCrash } = hostWith(getBulkCombinationCount);

		await refreshBulkCombinations(host);
		expect(handleCrash).not.toHaveBeenCalled();
		expect(bulkState(player)).toMatchObject({ combinations: 0, iterations: 0, combinationsError: REASON, combinationsPending: false });

		getBulkCombinationCount.mockResolvedValue({ combinations: 4, iterations: 2000, error: undefined } as never);
		await refreshBulkCombinations(host);
		expect(bulkState(player)).toMatchObject({ combinations: 4, iterations: 2000, combinationsError: null });
	});

	it('still hands any other failure of the count to handleCrash, and drops the reason an earlier count left', async () => {
		const failure = new Error('worker gone');
		const getBulkCombinationCount = vi.fn(async () => ({ combinations: 0, iterations: 0, error: { type: 0, message: REASON } }));
		const { player, host, handleCrash } = hostWith(getBulkCombinationCount);
		await refreshBulkCombinations(host);

		getBulkCombinationCount.mockRejectedValue(failure);
		await refreshBulkCombinations(host);
		expect(handleCrash).toHaveBeenCalledWith(failure);
		expect(bulkState(player).combinationsError).toBeNull();
	});
});
