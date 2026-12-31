import { ItemSlot, Race } from '@generated/proto/common';
import { FactionFilter, IndividualSimSettings, SimSettings, UIItem as Item, UIItem_FactionRestriction } from '@generated/proto/ui';
import { fromJsonStringLenient } from '@sim/proto/lenient_json';
import { makeIndividualSim, serveDatabase } from '@testing/sim/individual_sim';
import { itemFilterHarness } from '@testing/sim/item_filters';
import { memoryEnv } from '@testing/sim/memory_env';
import { loadSettings, STORAGE_KEY } from '@testing/sim/stat_filters';
import { beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('@sim/workers/worker_pool', async () => (await import('@testing/sim/worker_pool')).idleWorkerPool());

beforeAll(() => serveDatabase());

const ALLIANCE = Item.create({ id: 1, factionRestriction: UIItem_FactionRestriction.ALLIANCE_ONLY });
const HORDE = Item.create({ id: 2, factionRestriction: UIItem_FactionRestriction.HORDE_ONLY });
const BOTH = Item.create({ id: 3 });
const ITEMS = [ALLIANCE, HORDE, BOTH];

type Built = Awaited<ReturnType<typeof makeIndividualSim>>;

const listedBy = ({ player }: Built) => player.filterItemData(ITEMS, item => item, ItemSlot.ItemSlotTrinket1).map(item => item.id);

describe('Player.filterItemData faction filter', () => {
	const setup = async () => {
		const { sim, player, listed } = await itemFilterHarness(ITEMS);
		player.setRace(Race.RaceOrc);
		const pick = (factionFilter: FactionFilter) => sim.setFilters({ ...sim.getFilters(), factionFilter });
		return { sim, player, listed, pick };
	};

	it("keeps the race's faction by default and follows a race change", async () => {
		const { player, listed } = await setup();
		expect(listed()).toEqual([2, 3]);

		player.setRace(Race.RaceDraenei);
		expect(listed()).toEqual([1, 3]);
	});

	it('keeps every item on any, through a race change, until the race is picked again', async () => {
		const { player, listed, pick } = await setup();
		pick(FactionFilter.FactionFilterAny);
		expect(listed()).toEqual([1, 2, 3]);

		player.setRace(Race.RaceHuman);
		expect(listed()).toEqual([1, 2, 3]);

		pick(FactionFilter.FactionFilterRace);
		expect(listed()).toEqual([1, 3]);

		pick(99 as FactionFilter);
		expect(listed()).toEqual([1, 2, 3]);
	});

	it('saves a pick with the other filters, and restoring the defaults follows the race again', async () => {
		const { sim, listed, pick } = await setup();
		pick(FactionFilter.FactionFilterAny);

		sim.fromProto(fromJsonStringLenient(SimSettings, SimSettings.toJsonString(sim.toProto())));
		expect(listed()).toEqual([1, 2, 3]);

		sim.applyDefaults(false, false);
		expect(listed()).toEqual([2, 3]);
	});
});

describe('a side saved before the faction filter', () => {
	// The JSON an earlier version of the sim stored.
	const load = async (saved: string) => {
		const env = memoryEnv();
		env.storage.setItem(STORAGE_KEY, saved);
		const built = await makeIndividualSim({ env });
		loadSettings(built);
		return built;
	};
	const savedWith = (race: string, factionRestriction?: string) =>
		JSON.stringify({ apiVersion: 16, player: { race }, settings: { filters: { factionRestriction, minIlvl: 100 } } });

	it.each([
		['RaceOrc', 'HORDE_ONLY', FactionFilter.FactionFilterRace, [2, 3]],
		['RaceHuman', 'ALLIANCE_ONLY', FactionFilter.FactionFilterRace, [1, 3]],
		['RaceOrc', 'ALLIANCE_ONLY', FactionFilter.FactionFilterAny, [1, 2, 3]],
		['RaceHuman', 'HORDE_ONLY', FactionFilter.FactionFilterAny, [1, 2, 3]],
		['RaceOrc', undefined, FactionFilter.FactionFilterRace, [2, 3]],
	])('of %s with %s still lists the items it listed', async (race, saved, filter, ids) => {
		const built = await load(savedWith(race, saved));
		const filters = built.sim.getFilters();
		expect(filters).toMatchObject({ factionFilter: filter, factionRestriction: UIItem_FactionRestriction.UNSPECIFIED, minIlvl: 100 });
		built.sim.setFilters({ ...filters, minIlvl: 0 });
		expect(listedBy(built)).toEqual(ids);

		const again = await load(IndividualSimSettings.toJsonString(built.host.toProto()));
		expect(again.sim.getFilters().factionFilter).toBe(filter);
	});
});
