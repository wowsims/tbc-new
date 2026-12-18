import { SimHostProvider } from '@sim/context/SimHostContext';
import type { Player } from '@sim/player/player';
import { patchBulkState, seedBulkSettings } from '@sim/settings/bulk_settings';
import { createSimStore } from '@sim/state/sim_store';
import { act, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { CombinationsCount } from './CombinationsCount';

const REASON = 'no equippable pair of items available for grouped bulk slot 11';

const mount = () => {
	const store = createSimStore();
	const player = { storeKey: 0, sim: { store, isNative: false } } as unknown as Player<any>;
	seedBulkSettings(player);
	render(
		<SimHostProvider host={{ player, sim: player.sim } as never}>
			<CombinationsCount />
		</SimHostProvider>,
	);
	return player;
};

describe('CombinationsCount', () => {
	it('says why the selection gives no combination once the count is in, and hides it while the count is pending', () => {
		const player = mount();
		act(() => patchBulkState(player, { combinations: 0, iterations: 0, combinationsError: REASON }));
		expect(screen.getByTestId('bulk-combinations-error').textContent).toBe(REASON);

		act(() => patchBulkState(player, { combinationsPending: true }));
		expect(screen.queryByTestId('bulk-combinations-error')).toBeNull();
	});

	it('shows no reason for a selection that gives combinations', () => {
		const player = mount();
		act(() => patchBulkState(player, { combinations: 4, iterations: 2000, combinationsError: null }));
		expect(screen.queryByTestId('bulk-combinations-error')).toBeNull();
	});
});
