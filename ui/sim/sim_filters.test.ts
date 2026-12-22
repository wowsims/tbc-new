import { DatabaseFilters, RaidFilterOption, SimSettings } from '@generated/proto/ui';
import { makeIndividualSim, serveDatabase } from '@testing/sim/individual_sim';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { Sim } from './sim';

vi.mock('./workers/worker_pool', async () => (await import('@testing/sim/worker_pool')).idleWorkerPool());

const KARAZHAN = 3457;

beforeAll(() => serveDatabase());

describe('Sim.fromProto raid filters', () => {
	it('hides the raids a saved list leaves out, and writes no list back', async () => {
		const { sim } = await makeIndividualSim();
		const load = (filters: Partial<DatabaseFilters>) => {
			sim.fromProto(SimSettings.create({ filters: DatabaseFilters.create(filters) }));
			return sim.toProto().filters!;
		};

		const saved = load({ raids: Sim.ALL_RAIDS.filter(raid => raid !== RaidFilterOption.RaidKara) });
		expect([saved.raids, saved.hiddenRaidZoneIds]).toEqual([[], [KARAZHAN]]);
		expect(load(saved).hiddenRaidZoneIds).toEqual([KARAZHAN]);

		for (const raids of [[], [...Sim.ALL_RAIDS]]) expect(load({ raids })).toMatchObject({ raids: [], hiddenRaidZoneIds: [] });
	});
});
