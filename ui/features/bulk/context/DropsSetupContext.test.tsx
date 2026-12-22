import { ItemRandomSuffix, type ItemSpec } from '@generated/proto/common';
import { SimHostProvider } from '@sim/context/SimHostContext';
import { Gear } from '@sim/proto/gear';
import { patchBulkState } from '@sim/settings/bulk_settings';
import { patchKeyed } from '@sim/state/sim_store';
import { makeDropsPlayer } from '@testing/sim/bulk_player';
import { dropsDbFixture, dropsItemsFixture, IRON_HAND, MECHANAR } from '@testing/storybook/fixtures/bulk-drops';
import { act, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { useBulkMode } from '../hooks/useBulkMode';
import { setBulkMode } from '../model/mode';
import { DropsSetupProvider, useDropsSetup } from './DropsSetupContext';

vi.mock('@sim/hooks/useSimReady', () => ({ useSimReady: () => true }));

// The fixture's random-suffix cloak, a Mechanar drop of Gatewatcher Iron-Hand's.
const CLOAK_OF_THE_EAGLE = 2009;

// Each render's mode and the size of the source tree it was given, in order.
const renders: Array<{ drops: boolean; sources: number }> = [];
const Probe = () => {
	const { drops } = useBulkMode();
	renders.push({ drops, sources: useDropsSetup().tree.length });
	return null;
};

const mount = () => {
	const player = makeDropsPlayer({ db: dropsDbFixture(), slice: { gear: new Gear({}) }, getGear: () => new Gear({}) });
	patchBulkState(player, { mode: 'gear' });
	render(
		<SimHostProvider host={{ player, sim: player.sim } as never}>
			<DropsSetupProvider>
				<Probe />
			</DropsSetupProvider>
		</SimHostProvider>,
	);
	return player;
};

describe('DropsSetupProvider', () => {
	it('reads nothing in Gear and holds the source tree from the first render after a switch to Drops', () => {
		const player = mount();
		act(() => setBulkMode(player, 'drops'));

		expect(renders[0]).toEqual({ drops: false, sources: 0 });
		expect(renders.find(entry => entry.drops)?.sources).toBeGreaterThan(0);
	});

	it('picks the random suffix of a selected item again when the EP weights change', () => {
		const suffixes = [ItemRandomSuffix.create({ id: 1, name: 'of the Monkey' }), ItemRandomSuffix.create({ id: 2, name: 'of the Bear' })];
		let best = suffixes[0];
		const player = makeDropsPlayer({
			db: dropsDbFixture(dropsItemsFixture(), suffixes),
			slice: { gear: new Gear({}) },
			getGear: () => new Gear({}),
			getBestRandomSuffix: () => best,
		});
		patchBulkState(player, { mode: 'drops', dropsSources: [`drop:${MECHANAR}:${IRON_HAND}`] });
		let selected: readonly ItemSpec[] = [];
		const SelectedProbe = () => {
			selected = useDropsSetup().selected;
			return null;
		};
		render(
			<SimHostProvider host={{ player, sim: player.sim } as never}>
				<DropsSetupProvider>
					<SelectedProbe />
				</DropsSetupProvider>
			</SimHostProvider>,
		);
		const cloakSuffix = () => selected.find(spec => spec.id === CLOAK_OF_THE_EAGLE)?.randomSuffix;

		expect(cloakSuffix()).toBe(1);
		best = suffixes[1];
		act(() => patchKeyed(player.sim.store, 'players', player.storeKey, {}, ['epWeights']));
		expect(cloakSuffix()).toBe(2);
	});
});
