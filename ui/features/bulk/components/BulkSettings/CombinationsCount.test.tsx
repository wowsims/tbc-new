import { SimHostProvider } from '@sim/context/SimHostContext';
import { patchBulkState } from '@sim/settings/bulk_settings';
import { makeBulkPlayer } from '@testing/sim/bulk_player';
import { cleanup, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { CombinationsCount } from './CombinationsCount';

const REASON = 'selected bulk item 12345 is missing from the database';

const mount = (error: string | null, { pending = false, combinations = 0 } = {}) => {
	const player = makeBulkPlayer();
	patchBulkState(player, { combinations, combinationsError: error });
	render(
		<SimHostProvider host={{ player, sim: player.sim } as never}>
			<CombinationsCount builds={null} pending={pending} />
		</SimHostProvider>,
	);
};

describe('CombinationsCount', () => {
	it('says why the selection gives no combination once the count is in, and hides it while the count is pending', () => {
		mount(REASON);
		expect(screen.getByTestId('bulk-combinations-error').textContent).toBe(REASON);
		cleanup();

		mount(REASON, { pending: true });
		expect(screen.queryByTestId('bulk-combinations-error')).toBeNull();
	});

	it('shows no reason for a selection that gives combinations', () => {
		mount(null, { combinations: 4 });
		expect(screen.queryByTestId('bulk-combinations-error')).toBeNull();
		expect(screen.getByTestId('bulk-combinations').textContent).toBe('4');
	});
});
