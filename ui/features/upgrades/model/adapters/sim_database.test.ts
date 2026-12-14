import { Player as PlayerProto } from '@generated/proto/api';
import { ItemSlot, ItemSpec } from '@generated/proto/common';
import { SimDatabase } from '@generated/proto/db';
import type { Player } from '@sim/player/player';
import { Database } from '@sim/proto/database';
import { ItemSwapGear } from '@sim/proto/gear';
import { extendPlayerProtoWithMissingEffects } from '@sim/proto/proto_migration';
import { describe, expect, it, vi } from 'vitest';

import { statsOnlyItemEp, zeroHitStats } from '../../testing/engine_fakes';
import feralSkeleton from '../../testing/feral_p2.skeleton.json';
import { RecordedGearSource } from '../../testing/recorded_gear_source';
import retSkeleton from '../../testing/ret_p2.skeleton.json';
import { ITERATIONS, MALORNE, SIM_VERSION, THUNDERHEART } from '../../testing/set_bonus_scenario';
import { specWeightRecord } from '../../testing/spec_ep_weights';
import { rankUpgrades } from '../engine/rank';
import type { RaidSimRequest, SimRunner } from '../engine/seams/sim-runner';
import { MemoryStore } from '../engine/seams/store';
import { SIM_ORDER, type SimItemSpec, type SimOrderName } from '../engine/slots';
import { simDatabaseResolverFor } from './sim_database';

vi.mock('@sim/proto/database', importOriginal => import('../../testing/database_mock').then(m => m.withTestDatabase(importOriginal)));

type Json = Record<string, unknown>;
type Row = { id?: number; effectIds?: number[] };
type DbJson = {
	items?: Row[];
	consumables?: Row[];
	spellEffects?: Row[];
};
type ItemSpecJson = { id?: number };

const playerOf = (request: Json | RaidSimRequest): Json => (request.raid as { parties: [{ players: [Json] }] }).parties[0].players[0];

function pageSkeleton(source: object, consumes?: Json): RaidSimRequest {
	const skeleton = structuredClone(source) as Json;
	const playerJson = playerOf(skeleton);
	if (consumes !== undefined) playerJson.consumables = consumes;
	const player = PlayerProto.fromJson(playerJson as never, { ignoreUnknownFields: true });
	player.database = SimDatabase.create();
	extendPlayerProtoWithMissingEffects(player, Database.getSync());
	const raid = skeleton.raid as { parties: [{ players: [unknown] }] };
	raid.parties[0].players[0] = PlayerProto.toJson(player);
	return skeleton;
}

const skeletonDb = (skeleton: RaidSimRequest): DbJson => (playerOf(skeleton).database ?? {}) as DbJson;

const equipmentOf = (skeleton: RaidSimRequest): ItemSpecJson[] => (playerOf(skeleton).equipment as { items: ItemSpecJson[] }).items.map(item => ({ ...item }));

const stubPlayer = (swap?: ItemSwapGear) => ({ itemSwapSettings: { getGear: () => swap ?? new ItemSwapGear({}) } }) as unknown as Player<any>;

function resolverFor(skeleton: RaidSimRequest, swap?: ItemSwapGear): (equipment: readonly ItemSpecJson[]) => DbJson | undefined {
	const resolve = simDatabaseResolverFor(stubPlayer(swap), skeleton);
	return equipment => resolve(equipment as readonly SimItemSpec[]) as DbJson | undefined;
}

const ids = (rows: readonly Row[] | undefined): number[] => (rows ?? []).map(row => row.id ?? 0).sort((a, b) => a - b);

function covered(db: DbJson): boolean {
	const effects = new Set(ids(db.spellEffects));
	return (db.consumables ?? []).every(row => (row.effectIds ?? []).every(id => effects.has(id)));
}

const wornIds = (skeleton: RaidSimRequest): number[] =>
	equipmentOf(skeleton)
		.map(item => item.id ?? 0)
		.filter(id => id !== 0);

function expectPageRows(db: DbJson | undefined, skeleton: RaidSimRequest, counts: { consumables: number; spellEffects: number }): void {
	const want = skeletonDb(skeleton);
	expect(ids(db?.consumables)).toEqual(ids(want.consumables));
	expect(ids(db?.consumables)).toHaveLength(counts.consumables);
	expect(ids(db?.spellEffects)).toEqual(ids(want.spellEffects));
	expect(ids(db?.spellEffects)).toHaveLength(counts.spellEffects);
	expect((db?.consumables ?? []).some(row => (row.effectIds ?? []).length > 0)).toBe(true);
	expect(covered(db ?? {})).toBe(true);
	const items = new Set(ids(db?.items));
	for (const id of wornIds(skeleton)) expect(items.has(id)).toBe(true);
}

describe("tab requests carry the page's consumables", () => {
	it('a strength melee mix with a flask and explosives (ret P2 skeleton) is sent with its rows', () => {
		const skeleton = pageSkeleton(retSkeleton);
		const db = resolverFor(skeleton)(equipmentOf(skeleton));
		expectPageRows(db, skeleton, { consumables: 20, spellEffects: 14 });
	});

	it('nothing selected (ret P2 gear) sends no consumable rows', () => {
		const skeleton = pageSkeleton(retSkeleton, {});
		const db = resolverFor(skeleton)(equipmentOf(skeleton));
		expect(ids(db?.consumables)).toEqual([]);
		expect(ids(db?.spellEffects)).toEqual([]);
		const items = new Set(ids(db?.items));
		expect(wornIds(skeleton)).toHaveLength(16);
		for (const id of wornIds(skeleton)) expect(items.has(id)).toBe(true);
	});

	it('the rows follow the skeleton, not the equipment (ret P2 skeleton)', () => {
		const JUSTICAR_CROWN = 29073;
		const CRYSTALFORGE_WAR_HELM = 30131;
		const skeleton = pageSkeleton(retSkeleton);
		const resolve = resolverFor(skeleton);
		const worn = equipmentOf(skeleton);
		expect(worn[0]?.id).toBe(JUSTICAR_CROWN);
		const swapped = worn.map((item, slot) => (slot === 0 ? { id: CRYSTALFORGE_WAR_HELM } : item));
		const want = skeletonDb(skeleton);
		const results = [resolve(worn), resolve(swapped)];
		for (const db of results) {
			expect(ids(db?.consumables)).toEqual(ids(want.consumables));
			expect(ids(db?.consumables).length).toBeGreaterThan(0);
			expect(ids(db?.spellEffects)).toEqual(ids(want.spellEffects));
			expect(ids(db?.spellEffects).length).toBeGreaterThan(0);
		}
		const [wornItems, swappedItems] = results.map(db => ids(db?.items));
		expect(wornItems).toContain(JUSTICAR_CROWN);
		expect(wornItems).not.toContain(CRYSTALFORGE_WAR_HELM);
		expect(swappedItems).toContain(CRYSTALFORGE_WAR_HELM);
		expect(swappedItems).not.toContain(JUSTICAR_CROWN);
	});

	it('adds the item-swap gear’s items to the rows (ret P2 skeleton)', () => {
		const skeleton = pageSkeleton(retSkeleton);
		const gorehowl = Database.getSync().lookupItemSpec(ItemSpec.create({ id: 28773 }));
		expect(gorehowl).not.toBeNull();
		const swap = new ItemSwapGear({ [ItemSlot.ItemSlotMainHand]: gorehowl! });
		const db = resolverFor(skeleton, swap)(equipmentOf(skeleton));
		expect(ids(db?.items)).toContain(28773);
	});

	it('every request of a ranking with a worn set, set-bonus copies included, carries the rows (feral P2 skeleton, worn Malorne)', async () => {
		const skeleton = pageSkeleton(feralSkeleton);
		const want = skeletonDb(skeleton);
		const requests = await runRanking(skeleton);

		const equipped = requests.map(req => ((playerOf(req).equipment as { items?: ItemSpecJson[] }).items ?? []).map(item => item?.id ?? 0));
		expect(equipped.some(list => list.some(id => id >= 1_000_000 && id < 2_000_000))).toBe(true);
		expect(equipped.some(list => list.some(id => id >= 2_000_000))).toBe(true);

		for (const [i, req] of requests.entries()) {
			const db = (playerOf(req).database ?? {}) as DbJson;
			expect(ids(db.consumables)).toEqual(ids(want.consumables));
			expect(ids(db.consumables).length).toBeGreaterThan(0);
			expect(ids(db.spellEffects)).toEqual(ids(want.spellEffects));
			expect(ids(db.spellEffects).length).toBeGreaterThan(0);
			const items = new Set(ids(db.items));
			for (const id of (equipped[i] ?? []).filter(id => id !== 0)) {
				expect(items.has(id)).toBe(true);
			}
		}
	});
});

const WORN_MALORNE: Partial<Record<SimOrderName, number>> = {
	head: MALORNE.head,
	shoulder: MALORNE.shoulder,
	hands: MALORNE.hands,
};
const POOL = [
	{ itemId: THUNDERHEART.head, slot: 'head' },
	{ itemId: THUNDERHEART.shoulder, slot: 'shoulder' },
] as const;

const CHAR = { name: 'consumables' };

async function runRanking(skeleton: RaidSimRequest): Promise<RaidSimRequest[]> {
	const playerGear = {
		items: SIM_ORDER.map(slot => ({
			id: WORN_MALORNE[slot] ?? 0,
			slot,
			gems: [],
		})),
	};
	const gearSource = new RecordedGearSource({ gear: new Map([['feral', playerGear]]) });

	const requests: RaidSimRequest[] = [];
	const sim: SimRunner = {
		version: () => Promise.resolve(SIM_VERSION),
		computeStats: zeroHitStats,
		run: (req, opts) => {
			requests.push(req);
			const equipped = ((playerOf(req).equipment as { items?: ItemSpecJson[] }).items ?? []).filter(item => (item?.id ?? 0) !== 0).length;
			return Promise.resolve({
				dps: 2000 + 10 * equipped,
				stdev: 30,
				iterationsDone: opts.iterations,
				simVersion: SIM_VERSION,
			});
		},
	};

	const weights = specWeightRecord('feral');

	await rankUpgrades(
		{
			character: CHAR,
			spec: 'feral',
			maxPhase: 5,
			iterations: ITERATIONS,
			seeds: [11],
			candidateCap: 100,
		},
		{
			gear: gearSource,
			sim,
			store: new MemoryStore(),
			clock: () => new Date('2026-10-01T12:00:00.000Z'),
			raidSimSkeleton: skeleton,
			epWeights: weights,
			itemEp: statsOnlyItemEp(weights),
			pool: POOL.map(p => ({
				itemId: p.itemId,
				name: `item ${p.itemId}`,
				slot: p.slot,
				phase: 1,
				source: { kind: 'badge' as const, cost: 1 },
			})),
			simDatabaseFor: simDatabaseResolverFor(stubPlayer(), skeleton),
		},
	);
	return requests;
}
