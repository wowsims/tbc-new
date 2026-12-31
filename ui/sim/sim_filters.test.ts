import { DatabaseFilters, RaidFilterOption, SimSettings, SourceFilterOption } from '@generated/proto/ui';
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

describe('Sim.fromProto source filters', () => {
	const load = async (sources: string[]) => {
		const { sim } = await makeIndividualSim();
		// A saved filter names its sources, as the page's JSON does.
		sim.fromProto(SimSettings.fromJson({ filters: { sources } }));
		const shown = sim.getFilters().sources;
		sim.fromProto(SimSettings.fromJson(SimSettings.toJson(sim.toProto())));
		return { shown, reloaded: sim.getFilters().sources };
	};

	it('drops the raid difficulties the menu no longer offers and keeps the rest of the list over a save', async () => {
		// As many sources as the menu offers now, which a save would take for all of them.
		const saved = ['SourceSoldBy', 'SourcePvp', 'SourceDungeon', 'SourceDungeonH', 'SourceRaid', 'SourceRaidH', 'SourceRaidRF', 'SourceRaidFlex'];
		const kept = [
			SourceFilterOption.SourceSoldBy,
			SourceFilterOption.SourcePvp,
			SourceFilterOption.SourceDungeon,
			SourceFilterOption.SourceDungeonH,
			SourceFilterOption.SourceRaid,
		];
		expect(await load(saved)).toEqual({ shown: kept, reloaded: kept });
	});

	it('reads a list that left out only those difficulties, or named nothing else, as every source', async () => {
		const offered = Sim.ALL_SOURCES.map(source => SourceFilterOption[source]);
		expect((await load(offered)).shown).toEqual(Sim.ALL_SOURCES);
		expect((await load(['SourceRaidRF'])).shown).toEqual(Sim.ALL_SOURCES);
	});
});
