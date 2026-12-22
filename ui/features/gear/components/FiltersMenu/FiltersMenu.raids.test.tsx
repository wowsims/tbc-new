import { ItemSlot } from '@generated/proto/common';
import { DatabaseFilters, RaidFilterOption, SimSettings, UIDatabase, UIItem, UIZone } from '@generated/proto/ui';
import { SimHostProvider } from '@sim/context/SimHostContext';
import { Sim } from '@sim/sim';
import { makeIndividualSim, serveDatabase } from '@testing/sim/individual_sim';
import { act, fireEvent, render } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { FiltersMenu } from './FiltersMenu';

vi.mock('@sim/workers/worker_pool', async () => (await import('@testing/sim/worker_pool')).idleWorkerPool());

const KARAZHAN = 3457;

beforeAll(() =>
	serveDatabase(
		UIDatabase.create({
			zones: [UIZone.create({ id: KARAZHAN, name: 'Karazhan' })],
			items: [
				UIItem.create({
					id: 1,
					scalingOptions: { 0: {} },
					sources: [{ source: { oneofKind: 'drop', drop: { zoneId: KARAZHAN, difficulty: 0, npcId: 0, otherName: '', category: '' } } }],
				}),
			],
		}),
	),
);

describe('FiltersMenu raids', () => {
	it('shows a raid an old saved list left out as unticked, and brings it back with a tick', async () => {
		const { sim, host } = await makeIndividualSim();
		act(() =>
			sim.fromProto(SimSettings.create({ filters: DatabaseFilters.create({ raids: Sim.ALL_RAIDS.filter(raid => raid !== RaidFilterOption.RaidKara) }) })),
		);

		render(
			<SimHostProvider host={host}>
				<FiltersMenu slot={ItemSlot.ItemSlotHead} open onOpenChange={() => {}} />
			</SimHostProvider>,
		);
		const box = () => document.getElementById(`filters-raid-${KARAZHAN}`) as HTMLInputElement;
		expect(box().checked).toBe(false);

		await act(async () => void fireEvent.click(box()));

		expect(box().checked).toBe(true);
		expect(sim.getFilters()).toMatchObject({ raids: [], hiddenRaidZoneIds: [] });
	});
});
