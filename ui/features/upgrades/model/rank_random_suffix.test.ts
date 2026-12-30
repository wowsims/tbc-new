import { ItemSpec } from '@generated/proto/common';
import type { Player } from '@sim/player/player';
import { Database } from '@sim/proto/database';
import { ItemSwapGear } from '@sim/proto/gear';
import type { IndividualSimHost } from '@sim/sim_host';
import { describe, expect, it, vi } from 'vitest';

import { zeroHitStats } from '../testing/engine_fakes';
import { retSkeleton, runSpec } from '../testing/meta_repair_runs';
import { PlayerGearSource } from './adapters/player_gear_source';
import { simDatabaseResolverFor } from './adapters/sim_database';
import type { RaidSimRequest } from './engine/seams/sim-runner';
import { MemoryStore } from './engine/seams/store';
import { SIM_ORDER } from './engine/slots';

vi.mock('@sim/proto/database', importOriginal => import('../testing/database_mock').then(m => m.withTestDatabase(importOriginal)));

const RAVAGERS_BRACERS = 30687;
const BLADESPIRE_WARBANDS = 28795;
const CRYSTALFORGE_WAR_HELM = 30131;
const OF_THE_BEAST = -41;
const OF_THE_TIGER = -14;
const WRIST = SIM_ORDER.indexOf('wrist');

type Json = Record<string, unknown>;
type ItemSpecJson = {
	id?: number;
	randomSuffix?: number;
	enchant?: number;
	gems?: number[];
};
type DbJson = { randomSuffixes?: Array<{ id?: number }> };

const playerOf = (request: Json | RaidSimRequest): Json => (request.raid as { parties: [{ players: [Json] }] }).parties[0].players[0];

const equipmentOf = (request: RaidSimRequest): ItemSpecJson[] =>
	((playerOf(request).equipment as { items?: ItemSpecJson[] }).items ?? []).map(item => ({ ...item }));

const stubPlayer = () => ({ itemSwapSettings: { getGear: () => new ItemSwapGear({}) } }) as unknown as Player<any>;

function equipped(spec: ItemSpecJson): unknown {
	const item = Database.getSync().lookupItemSpec(ItemSpec.create(spec));
	expect(item).not.toBeNull();
	return item;
}

describe('a worn random suffix reaches the sim', () => {
	it("the page gear adapter reads the worn item's suffix, and gives an item without one no suffix field", async () => {
		const gear = SIM_ORDER.map((_, i) =>
			i === WRIST
				? equipped({
						id: RAVAGERS_BRACERS,
						randomSuffix: OF_THE_BEAST,
						enchant: 2647,
					})
				: i === 0
					? equipped({ id: 29073, enchant: 3003, gems: [24027, 32409] })
					: null,
		);
		const simUI = {
			player: {
				getGear: () => ({ getEquippedItems: () => gear }),
			},
		} as unknown as IndividualSimHost<any>;

		const playerGear = await new PlayerGearSource(simUI).readGear();

		expect(playerGear.items[WRIST]).toEqual({
			id: RAVAGERS_BRACERS,
			slot: 'wrist',
			randomSuffix: OF_THE_BEAST,
			enchant: 2647,
		});
		expect(playerGear.items[0]).toEqual({
			id: 29073,
			slot: 'head',
			enchant: 3003,
			gems: [24027, 32409],
		});
	});

	it("every request that keeps the worn suffix item sends its suffix and the suffix's database row; a candidate in that slot sends none", async () => {
		const presetWrist = equipmentOf(retSkeleton())[WRIST]!;
		expect(presetWrist.id).toBe(BLADESPIRE_WARBANDS);
		const { requests, ranking } = await runRanking(presetWrist.id!);

		const keeps = requests.filter(req => equipmentOf(req)[WRIST]?.id === RAVAGERS_BRACERS);
		const swaps = requests.filter(req => equipmentOf(req)[WRIST]?.id === presetWrist.id);
		expect(keeps.length).toBeGreaterThanOrEqual(2);
		expect(swaps.length).toBeGreaterThanOrEqual(1);

		for (const req of keeps) {
			expect(equipmentOf(req)[WRIST]).toEqual({
				id: RAVAGERS_BRACERS,
				randomSuffix: OF_THE_BEAST,
				enchant: 2647,
			});
			const db = (playerOf(req).database ?? {}) as DbJson;
			expect((db.randomSuffixes ?? []).map(row => row.id)).toEqual([OF_THE_BEAST]);
		}
		for (const req of swaps) {
			expect(equipmentOf(req)[WRIST]).not.toHaveProperty('randomSuffix');
			const db = (playerOf(req).database ?? {}) as DbJson;
			expect(db.randomSuffixes ?? []).toEqual([]);
		}
		const wornRow = ranking.items.find(row => row.itemId === RAVAGERS_BRACERS);
		expect(wornRow?.deltaDps).toBe(0);
		expect(wornRow?.name).toBe("Ravager's Bracers of the Beast");
		expect(wornRow?.randomSuffix).toBe(OF_THE_BEAST);
	});

	it('a random-suffix candidate the player does not wear is simmed with its best suffix for the spec, and its row names that suffix', async () => {
		const { requests, ranking } = await runRanking(BLADESPIRE_WARBANDS, {
			wornSuffix: 'none',
		});

		const swaps = requests.filter(req => equipmentOf(req)[WRIST]?.id === RAVAGERS_BRACERS);
		expect(swaps.length).toBeGreaterThanOrEqual(1);
		for (const req of swaps) {
			expect(equipmentOf(req)[WRIST]?.randomSuffix).toBe(OF_THE_TIGER);
			const db = (playerOf(req).database ?? {}) as DbJson;
			expect((db.randomSuffixes ?? []).map(row => row.id)).toEqual([OF_THE_TIGER]);
		}
		for (const req of requests.filter(r => !swaps.includes(r))) {
			const db = (playerOf(req).database ?? {}) as DbJson;
			expect(db.randomSuffixes ?? []).toEqual([]);
		}
		const row = ranking.items.find(r => r.itemId === RAVAGERS_BRACERS);
		expect(row?.name).toBe("Ravager's Bracers of the Tiger");
		expect(row?.randomSuffix).toBe(OF_THE_TIGER);
		const helm = ranking.items.find(r => r.itemId === CRYSTALFORGE_WAR_HELM);
		expect(helm?.name).toBe('item 30131');
		expect(helm).not.toHaveProperty('randomSuffix');
	});

	it("a run after the worn suffix changes is simmed again, not answered from the previous run's saved ranking", async () => {
		const store = new MemoryStore();
		await runRanking(BLADESPIRE_WARBANDS, { store });
		const second = await runRanking(BLADESPIRE_WARBANDS, {
			store,
			wornSuffix: OF_THE_TIGER,
		});

		expect(second.requests.length).toBeGreaterThan(0);
		expect(equipmentOf(second.requests[0]!)[WRIST]?.randomSuffix).toBe(OF_THE_TIGER);
		const wornRow = second.ranking.items.find(row => row.itemId === RAVAGERS_BRACERS);
		expect(wornRow?.name).toBe("Ravager's Bracers of the Tiger");
	});

	it('the same holds when the pool leaves the worn suffix item out (an excluded source, Prune, a later phase)', async () => {
		const store = new MemoryStore();
		await runRanking(BLADESPIRE_WARBANDS, { store, wornInPool: false });
		const second = await runRanking(BLADESPIRE_WARBANDS, {
			store,
			wornSuffix: OF_THE_TIGER,
			wornInPool: false,
		});

		expect(second.requests.length).toBeGreaterThan(0);
		expect(equipmentOf(second.requests[0]!)[WRIST]?.randomSuffix).toBe(OF_THE_TIGER);
	});
});

async function runRanking(
	wristCandidate: number,
	{ wornSuffix = OF_THE_BEAST, store, wornInPool = true }: { wornSuffix?: number | 'none'; store?: MemoryStore; wornInPool?: boolean } = {},
) {
	const skeleton = retSkeleton();
	let sims = 0;
	return runSpec({
		skeleton,
		worn: equipmentOf(skeleton).map((item, i) =>
			i === WRIST && wornSuffix !== 'none'
				? { id: RAVAGERS_BRACERS, randomSuffix: wornSuffix, enchant: 2647, gems: [] }
				: { ...item, gems: item.gems ?? [] },
		),
		pool: [
			{ itemId: wristCandidate, slot: 'wrist' as const },
			{ itemId: CRYSTALFORGE_WAR_HELM, slot: 'head' as const },
			{ itemId: RAVAGERS_BRACERS, slot: 'wrist' as const, name: "Ravager's Bracers" },
		].filter(p => wornInPool || p.itemId !== RAVAGERS_BRACERS),
		dps: () => 2000 + ++sims,
		computeStats: zeroHitStats,
		castDamage: null,
		simDatabaseFor: simDatabaseResolverFor(stubPlayer(), skeleton),
		...(store ? { store } : {}),
	});
}
