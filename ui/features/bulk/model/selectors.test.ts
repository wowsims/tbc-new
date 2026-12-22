import { bulkState } from '@sim/settings/bulk_settings';
import type { BulkSlice } from '@sim/state/sim_store';
import { estimateRankToBaselineIterations } from '@sim/wasm/bulk_sim/estimate';
import { makeBulkPlayer } from '@testing/sim/bulk_player';
import { describe, expect, it } from 'vitest';

import { bulkDropsCandidates, bulkDropsIterations, bulkTooManyCandidates, canRunDropsBatch } from './selectors';

const slice = (fields: Partial<BulkSlice> = {}): BulkSlice => ({ ...bulkState(makeBulkPlayer()), combinations: 3, ...fields });

describe('Drops run gate', () => {
	it('estimates the iterations of a rank to the baseline, and none while the count reports an error', () => {
		expect(bulkDropsIterations(slice({ combinations: 40 }))).toBe(estimateRankToBaselineIterations(40));
		expect(bulkDropsIterations(slice({ combinations: 40, combinationsError: 'no candidate' }))).toBe(0);
	});

	it('estimates the cached candidates with the uncached ones', () => {
		expect(bulkDropsIterations(slice({ combinations: 3, dropsCached: 4 }))).toBe(estimateRankToBaselineIterations(7));
	});

	it('counts the cached candidates with the uncached ones', () => {
		expect(bulkDropsCandidates(slice({ combinations: 3, dropsCached: 4 }))).toBe(7);
	});

	it('runs one candidate and more, with an item selected, inside both limits', () => {
		expect(canRunDropsBatch(slice({ combinations: 1 }), 1, 10, Infinity)).toBe(true);
		expect(canRunDropsBatch(slice({ combinations: 10 }), 3, 10, Infinity)).toBe(true);
	});

	it.each([
		['with no item selected', slice(), 0, Infinity],
		['when every selected item is worn', slice({ combinations: 0 }), 2, Infinity],
		['while the count is pending', slice({ combinationsPending: true }), 2, Infinity],
		['while a batch runs', slice({ isRunning: true }), 2, Infinity],
		['over the combinations limit', slice({ combinations: 11 }), 2, Infinity],
		['over the iterations limit', slice(), 2, estimateRankToBaselineIterations(3) - 1],
	])('stays off %s', (_case, state, selected, iterationsLimit) => {
		expect(canRunDropsBatch(state, selected, 10, iterationsLimit)).toBe(false);
	});
});

describe('bulkTooManyCandidates', () => {
	it('is over on the web long before a native server, and on both for ten slots with two new enchants each', () => {
		const over = (isNative: boolean) => [2_000, 6_561, 20_000, 59_048].map(bulkTooManyCandidates(isNative));

		expect(over(false)).toEqual([false, true, true, true]);
		expect(over(true)).toEqual([false, false, false, true]);
	});
});
