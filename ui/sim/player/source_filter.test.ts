import { ItemSlot } from '@generated/proto/common';
import { type DatabaseFilters, DropSource, DungeonDifficulty, SourceFilterOption, UIItem as Item, UIItemSource } from '@generated/proto/ui';
import { makeIndividualSim, serveDatabase } from '@testing/sim/individual_sim';
import { beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('@sim/workers/worker_pool', async () => (await import('@testing/sim/worker_pool')).idleWorkerPool());

beforeAll(() => serveDatabase());

const KARAZHAN_ZONE_ID = 3457;

const drop = (fields: Partial<DropSource>) => UIItemSource.create({ source: { oneofKind: 'drop', drop: DropSource.create(fields) } });

describe('the World Drop toggle', () => {
	const worldDrop = drop({ otherName: 'World Drop' });
	const openWorldNpc = drop({ npcId: 18728, zoneId: 3483 });
	const crafted = UIItemSource.create({ source: { oneofKind: 'crafted', crafted: { profession: 0, spellId: 1 } } });
	const items = [
		Item.create({ id: 1 }),
		Item.create({ id: 2, sources: [worldDrop] }),
		Item.create({ id: 3, sources: [openWorldNpc] }),
		Item.create({ id: 4, sources: [crafted, openWorldNpc] }),
		Item.create({ id: 5, sources: [drop({ zoneId: 3849, otherName: 'Multiple NPCs', difficulty: DungeonDifficulty.DifficultyNormal })] }),
		Item.create({ id: 6, sources: [drop({ zoneId: KARAZHAN_ZONE_ID })] }),
	];
	const setup = async () => {
		const { sim, player } = await makeIndividualSim();
		sim.applyDefaults(false, false);
		const set = (edit: Partial<DatabaseFilters>) => sim.setFilters({ ...sim.getFilters(), ...edit });
		return { sim, set, listed: () => player.filterItemData(items, item => item, ItemSlot.ItemSlotTrinket1).map(item => item.id) };
	};

	it('is on by default', async () => {
		const { listed } = await setup();
		expect(listed()).toEqual([1, 2, 3, 4, 5, 6]);
	});

	it('hides a world drop and an open-world NPC when off, and keeps what another ticked source or no source shows', async () => {
		const { listed, set } = await setup();
		set({ hideWorldDrops: true });
		expect(listed()).toEqual([1, 4, 5, 6]);
	});

	it('hides an item only when every source is off', async () => {
		const { sim, listed, set } = await setup();
		const withoutCrafting = sim.getFilters().sources.filter(source => source !== SourceFilterOption.SourceCrafting);
		set({ sources: withoutCrafting });
		expect(listed()).toContain(4);

		set({ sources: withoutCrafting, hideWorldDrops: true });
		expect(listed()).not.toContain(4);
	});

	it('reads as on from filters saved with a partial sources list and no setting of its own', async () => {
		const { sim, listed } = await setup();
		const settings = sim.toProto();
		settings.filters!.sources = [SourceFilterOption.SourceQuest];
		sim.fromProto(settings);
		expect(sim.getFilters().hideWorldDrops).toBe(false);
		expect(listed()).toEqual([1, 2, 3, 4]);
	});
});
