import { BulkSettings, BulkStatConstraint, DistributionMetrics } from '@generated/proto/api';
import { EquipmentSpec, GemColor, ItemSlot, ItemSpec, ItemType, Stat } from '@generated/proto/common';
import { UIDatabase, UIGem } from '@generated/proto/ui';
import type { TopGearResult } from '@sim/bulk/types';
import type { DropsCacheEntry } from '@sim/cache/drops_cache';
import type { Gear } from '@sim/proto/gear';
import type { Sim } from '@sim/sim';
import { makeIndividualSim, serveDatabase } from '@testing/sim/individual_sim';
import { makeUIItem } from '@testing/storybook/fixtures/protos';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type { DropsBaseline } from '../run/baseline';
import type { CoreBulkSimResult } from '../run/core_sim';
import { dropsCachedItems, dropsCacheHits, type DropsFinishedRequest, dropsUncachedSettings, storeDropsRows, withDropsCachedRows } from './cache';
import type { DropsRequest } from './request';

const cache = vi.hoisted(() => ({ on: true, entries: new Map<string, unknown>() }));

vi.mock('@sim/workers/worker_pool', async () => (await import('@testing/sim/worker_pool')).idleWorkerPool());
// The stored entries go through JSON, as IndexedDB copies them.
vi.mock('@sim/cache/drops_cache', async importOriginal => ({
	...(await importOriginal<typeof import('@sim/cache/drops_cache')>()),
	dropsCacheOn: () => cache.on,
	readDropsCache: (keys: string[]) => Promise.resolve(new Map(keys.filter(key => cache.entries.has(key)).map(key => [key, cache.entries.get(key)]))),
	writeDropsCache: (entries: Array<{ key: string; entry: DropsCacheEntry }>) => {
		for (const { key, entry } of entries) cache.entries.set(key, JSON.parse(JSON.stringify(entry)));
		return Promise.resolve();
	},
}));

const gem = (id: number) => UIGem.create({ id, name: `Gem ${id}`, color: GemColor.GemColorRed });
const [STRENGTH, AGILITY] = [gem(11), gem(12)];
const socketed = (id: number, type: ItemType) => makeUIItem({ id, name: `Item ${id}`, type, gemSockets: [GemColor.GemColorRed] });
const HELM = socketed(1, ItemType.ItemTypeHead);
const GLOVES = socketed(2, ItemType.ItemTypeHands);
const NEW_HELM = socketed(3, ItemType.ItemTypeHead);
const NEW_GLOVES = socketed(4, ItemType.ItemTypeHands);
const NEW_CHEST = socketed(5, ItemType.ItemTypeChest);
const NOWHERE_TO_GO = socketed(6, ItemType.ItemTypeRanged);
const ITERATIONS = 1000;

beforeAll(() => serveDatabase(UIDatabase.create({ items: [HELM, GLOVES, NEW_HELM, NEW_GLOVES, NEW_CHEST, NOWHERE_TO_GO], gems: [STRENGTH, AGILITY] })));
beforeEach(() => {
	cache.on = true;
	cache.entries.clear();
});

type Worn = readonly [slot: ItemSlot, id: number, gem: number];
const gearOf = (sim: Sim, ...worn: Worn[]): Gear => {
	const items = Array.from({ length: ItemSlot.ItemSlotRanged + 1 }, () => ItemSpec.create());
	for (const [slot, id, gemId] of worn) items[slot] = ItemSpec.create({ id, gems: [gemId] });
	return sim.db.lookupEquipmentSpec(EquipmentSpec.create({ items }));
};
const HEAD = ItemSlot.ItemSlotHead;
const HANDS = ItemSlot.ItemSlotHands;

const setup = async () => {
	const { sim, player } = await makeIndividualSim();
	const wornGear = gearOf(sim, [HEAD, HELM.id, STRENGTH.id], [HANDS, GLOVES.id, STRENGTH.id]);
	player.setGear(wornGear);
	const baseline: DropsBaseline = { gear: gearOf(sim, [HEAD, HELM.id, AGILITY.id], [HANDS, GLOVES.id, AGILITY.id]), gems: 'regemmed' };
	const request = (...ids: number[]): DropsRequest => ({
		bulkSettings: BulkSettings.create({
			singleChange: true,
			items: ids.map(id => ItemSpec.create({ id })),
			statConstraints: [BulkStatConstraint.create({ unitStat: { oneofKind: 'stat', stat: Stat.StatStamina }, value: 1 })],
		}),
		overrides: { rankToBaseline: true, targetErrorPct: 0.1 },
	});
	return { sim, wornGear, baseline, request };
};

const row = (gear: Gear, gain: number, candidateIndex: number): TopGearResult => ({
	candidateIndex,
	gear,
	dpsMetrics: DistributionMetrics.create({ avg: 1000 + gain, stdev: 50, aggregatorData: { n: 400, sumSq: 7 } }),
	pairedErrorToBaseline: 1,
	pairedDiffToBaseline: gain,
	tieGroup: 3,
});

const resultOf = (rows: TopGearResult[], skipped = 0): CoreBulkSimResult => ({
	referenceDpsMetrics: DistributionMetrics.create({ avg: 1000 }),
	baseline: null,
	topGearResults: rows,
	skippedByConstraints: skipped,
	checkedByConstraints: rows.length + skipped,
	iterations: ITERATIONS,
	metrics: {},
});

/** What a row holds that a cached copy keeps: neither the candidate it was in its request nor the tie group it had there. */
const kept = ({ gear, dpsMetrics, pairedErrorToBaseline, pairedDiffToBaseline }: TopGearResult) => ({
	gear: gear.asSpec(),
	avg: dpsMetrics.avg,
	n: dpsMetrics.aggregatorData?.n,
	pairedErrorToBaseline,
	pairedDiffToBaseline,
});

// A finished run of a new helm, whose solve moved the gem of the gloves too, new gloves and a chest that met no stat
// constraint. The ranged item has no candidate.
const finishedRun = async () => {
	const context = await setup();
	const { sim, wornGear, baseline, request } = context;
	const candidates = [
		gearOf(sim, [HEAD, NEW_HELM.id, STRENGTH.id], [HANDS, GLOVES.id, AGILITY.id]),
		gearOf(sim, [HEAD, HELM.id, AGILITY.id], [HANDS, NEW_GLOVES.id, AGILITY.id]),
		gearOf(sim, [HEAD, HELM.id, AGILITY.id], [HANDS, GLOVES.id, AGILITY.id], [ItemSlot.ItemSlotChest, NEW_CHEST.id, AGILITY.id]),
	];
	const rows = [
		row(gearOf(sim, [HEAD, NEW_HELM.id, STRENGTH.id], [HANDS, GLOVES.id, STRENGTH.id]), 20, 0),
		row(gearOf(sim, [HEAD, HELM.id, AGILITY.id], [HANDS, NEW_GLOVES.id, AGILITY.id]), -5, 1),
	];
	const sent = request(NEW_HELM.id, NEW_GLOVES.id, NEW_CHEST.id, NOWHERE_TO_GO.id);
	const finished: DropsFinishedRequest = { items: sent.bulkSettings.items, candidates, result: resultOf(rows, 1), currentGear: wornGear };
	const hits = (await dropsCacheHits(sim, sent, baseline))!;
	await storeDropsRows(hits, finished);
	return { ...context, sent, finished, rows, candidates };
};

describe('the Drops cache', () => {
	it('gives back a run’s rows with every gem its solve changed, and the items with none', async () => {
		const { sim, baseline, sent, finished, rows } = await finishedRun();
		const hits = (await dropsCacheHits(sim, sent, baseline))!;

		expect([...hits.entries].map(([id, { rows, skipped }]) => [id, rows.length, skipped])).toEqual([
			[NEW_HELM.id, 1, false],
			[NEW_GLOVES.id, 1, false],
			[NEW_CHEST.id, 0, true],
			[NOWHERE_TO_GO.id, 0, false],
		]);
		expect(dropsUncachedSettings(sent.bulkSettings, hits.entries).items).toEqual([]);
		const cached = withDropsCachedRows(sim, { ...finished, items: [], candidates: [], result: resultOf([]) }, hits);
		expect(cached.topGearResults.map(kept)).toEqual(rows.map(kept));
		expect(cached.topGearResults.map(({ tieGroup, candidateIndex }) => [tieGroup, candidateIndex])).toEqual([
			[undefined, undefined],
			[undefined, undefined],
		]);
	});

	it('makes a partly cached run equal the full one, its skipped items counted alike', async () => {
		const { sim, baseline, wornGear, request, finished, rows, candidates } = await finishedRun();
		const full = withDropsCachedRows(sim, finished, null);
		expect([full.skippedByConstraints, full.checkedByConstraints]).toEqual([1, 3]);

		// The cache holds the helm and the chest, then the gloves are selected too.
		for (const key of cache.entries.keys()) if (key.includes(`:${NEW_GLOVES.id}:`)) cache.entries.delete(key);
		const again = request(NEW_HELM.id, NEW_GLOVES.id, NEW_CHEST.id, NOWHERE_TO_GO.id);
		const hits = (await dropsCacheHits(sim, again, baseline))!;
		const { items } = dropsUncachedSettings(again.bulkSettings, hits.entries);
		expect(items.map(({ id }) => id)).toEqual([NEW_GLOVES.id]);
		const partly = withDropsCachedRows(sim, { items, candidates: [candidates[1]], result: resultOf([rows[1]]), currentGear: wornGear }, hits);

		const sorted = (result: CoreBulkSimResult) => result.topGearResults.map(kept).sort((a, b) => b.avg - a.avg);
		expect(sorted(partly)).toEqual(sorted(full));
		expect([partly.skippedByConstraints, partly.checkedByConstraints]).toEqual([full.skippedByConstraints, full.checkedByConstraints]);
	});

	it('takes an entry measured against another baseline as uncached in a run, and the count takes it as cached', async () => {
		const { sim, baseline, wornGear, sent } = await finishedRun();

		expect((await dropsCacheHits(sim, sent, { gear: wornGear, gems: 'failed' }))!.entries.size).toBe(0);
		expect((await dropsCacheHits(sim, sent, { ...baseline, gems: 'regemmed_unconstrained' }))!.entries.size).toBe(0);
		expect((await dropsCachedItems(sim, sent))!.size).toBe(4);
	});

	it('holds nothing for another request, and reads nothing while it is off', async () => {
		const { sim, baseline, sent } = await finishedRun();
		const other = { ...sent, overrides: { ...sent.overrides, targetErrorPct: 0.2 } };
		expect((await dropsCachedItems(sim, other))!.size).toBe(0);

		cache.on = false;
		expect(await dropsCachedItems(sim, sent)).toBeNull();
		expect(await dropsCacheHits(sim, sent, baseline)).toBeNull();
	});
});
