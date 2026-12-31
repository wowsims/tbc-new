import {
	type BulkCandidatesRequest,
	BulkCandidatesResult,
	BulkGearCandidate,
	type BulkSimRequest,
	BulkSimResult,
	BulkStatConstraint,
	DistributionMetrics,
	ReforgeSettings,
} from '@generated/proto/api';
import { Encounter, EquipmentSpec, GemColor, ItemSlot, ItemSpec, ItemType, Stat, Target } from '@generated/proto/common';
import { Expansion, UIDatabase, UIGem } from '@generated/proto/ui';
import type { DropsCacheEntry } from '@sim/cache/drops_cache';
import type { Gear } from '@sim/proto/gear';
import { Stats } from '@sim/proto/stats';
import { bulkState, patchBulkState, seedBulkSettings } from '@sim/settings/bulk_settings';
import type { Sim } from '@sim/sim';
import { hashString } from '@sim/utils/misc';
import { makeIndividualSim, serveDatabase } from '@testing/sim/individual_sim';
import { BOTANICA, dropSource, WARP_SPLINTER } from '@testing/storybook/fixtures/bulk-drops';
import { makeUIItem } from '@testing/storybook/fixtures/protos';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { dropsStale } from '../drops/results';
import { setDropsSources } from '../drops/settings';
import { refreshBulkCombinations, runBulkBatch } from './run';

const mocks = vi.hoisted(() => ({ bulkSim: vi.fn(), bulkCandidates: vi.fn(), suggestGems: vi.fn(), rows: new Map<string, unknown>() }));

vi.mock('@sim/workers/worker_pool', () => ({
	generateRequestId: () => `request-${Math.random()}`,
	WorkerPool: class {
		setNumWorkers() {}
		getNumWorkers = () => 1;
		isWasm = () => Promise.resolve(true);
		bulkCandidates = mocks.bulkCandidates;
		bulkCombinationCount = async () => ({ combinations: 1 });
		computeStats = () => new Promise(() => {});
		abortOnServer() {}
	},
}));
vi.mock('@sim/wasm', () => ({ runConcurrentBulkSim: mocks.bulkSim }));
vi.mock('@features/reforge/model/reforge_optimizer', async importOriginal => ({ ...(await importOriginal<object>()), suggestGems: mocks.suggestGems }));
// The gem cache restores nothing: every gear set goes to the gem pre-pass.
vi.mock('@sim/bulk/reforge_cache', async importOriginal => ({
	...(await importOriginal<object>()),
	getBulkSimReforgeCacheData: vi.fn(async ({ gearSets, candidateIndices }: { gearSets: Gear[]; candidateIndices: number[] }) => ({
		cache: { setGearMany: async () => {} },
		candidates: gearSets.map((gear, i) => BulkGearCandidate.create({ index: candidateIndices[i], gear: gear.asSpec() })),
		optimizedCandidates: [],
		cachedOptimizedGearSets: [],
		cacheKeysByCandidateIndex: new Map(),
	})),
}));
// The stored rows go through JSON, as IndexedDB copies them.
vi.mock('@sim/cache/drops_cache', async importOriginal => ({
	...(await importOriginal<object>()),
	dropsCacheOn: () => true,
	readDropsCache: async (keys: string[]) => new Map(keys.flatMap(key => (mocks.rows.has(key) ? [[key, mocks.rows.get(key)]] : []))),
	writeDropsCache: async (entries: Array<{ key: string; entry: DropsCacheEntry }>) => {
		for (const { key, entry } of entries) mocks.rows.set(key, JSON.parse(JSON.stringify(entry)));
	},
}));

const [WORN_GEM, BEST_GEM, OTHER_GEM] = [11, 12, 13].map(id => UIGem.create({ id, name: `Gem ${id}`, color: GemColor.GemColorRed }));
const drop = (id: number, type: ItemType) =>
	makeUIItem({
		id,
		name: `Drop ${id}`,
		type,
		weaponType: 0,
		handType: 0,
		unique: false,
		ilvl: 115,
		gemSockets: [GemColor.GemColorRed],
		sources: [dropSource(BOTANICA, WARP_SPLINTER)],
	});
const HELM = { ...drop(1, ItemType.ItemTypeHead), sources: [] };
const NEW_HELM = drop(2, ItemType.ItemTypeHead);
const NEW_GLOVES = drop(3, ItemType.ItemTypeHands);
const NEW_CHEST = drop(4, ItemType.ItemTypeChest);
const SLOT_OF = new Map([
	[NEW_HELM.id, ItemSlot.ItemSlotHead],
	[NEW_GLOVES.id, ItemSlot.ItemSlotHands],
	[NEW_CHEST.id, ItemSlot.ItemSlotChest],
]);
const HIT_FLOOR = BulkStatConstraint.create({ unitStat: { oneofKind: 'stat', stat: Stat.StatMeleeHitRating }, value: 1 });

const holds = (gear: EquipmentSpec, id: number) => gear.items.some(item => item.id === id);

// What the sim says of a gear set hangs on the seed and on every item and gem in it, so a request on another seed or
// other gems gives other rows. No gear set with the chest meets the stat constraints.
const simulate = async ({ baseRequest, candidates }: BulkSimRequest): Promise<BulkSimResult> => {
	const seed = baseRequest!.simOptions!.randomSeed;
	const baseline = baseRequest!.raid!.parties[0].players[0].equipment!;
	const gain = (gear: EquipmentSpec) => parseInt(hashString(`${seed}:${EquipmentSpec.toJsonString(gear)}`).slice(0, 4), 16) / 1000;
	const metrics = (avg: number) => DistributionMetrics.create({ avg, stdev: 10, aggregatorData: { n: 400, sumSq: 4 } });
	const kept = candidates.filter(({ gear }) => !holds(gear!, NEW_CHEST.id));
	return BulkSimResult.create({
		baseline: { candidateIndex: -1, gear: baseline, dpsMetrics: metrics(1000) },
		topResults: kept.map(({ index, gear }) => ({
			candidateIndex: index,
			gear,
			dpsMetrics: metrics(1000 + gain(gear!)),
			pairedErrorToBaseline: 1,
			pairedDiffToBaseline: gain(gear!),
		})),
		stepMetrics: [{ iterations: 400 }],
		skippedByConstraints: candidates.length - kept.length,
		checkedByConstraints: candidates.length,
	});
};

// As the sim's `single_change`: one candidate per item, on the gear of the request.
const generate = async ({ baseRequest, bulkSettings }: BulkCandidatesRequest) => {
	const worn = baseRequest!.raid!.parties[0].players[0].equipment!;
	return BulkCandidatesResult.create({
		combinations: bulkSettings!.items.length,
		candidates: bulkSettings!.items.map(({ id }, index) => {
			const gear = EquipmentSpec.clone(worn);
			gear.items[SLOT_OF.get(id)!] = ItemSpec.create({ id, gems: [WORN_GEM.id] });
			return { index, gear };
		}),
	});
};

beforeAll(() =>
	serveDatabase(
		UIDatabase.create({
			items: [HELM, NEW_HELM, NEW_GLOVES, NEW_CHEST],
			gems: [WORN_GEM, BEST_GEM, OTHER_GEM],
			zones: [{ id: BOTANICA, name: 'The Botanica', expansion: Expansion.ExpansionTbc }],
			npcs: [{ id: WARP_SPLINTER, name: 'Warp Splinter', zoneId: BOTANICA }],
		}),
	),
);
beforeEach(() => {
	mocks.rows.clear();
	mocks.bulkSim.mockReset().mockImplementation(simulate);
	mocks.bulkCandidates.mockReset().mockImplementation(generate);
	vi.spyOn(console, 'debug').mockImplementation(() => {});
});

const wearing = (sim: Sim, gem: number) => {
	const items = Array.from({ length: ItemSlot.ItemSlotRanged + 1 }, () => ItemSpec.create());
	items[ItemSlot.ItemSlotHead] = ItemSpec.create({ id: HELM.id, gems: [gem] });
	return sim.db.lookupEquipmentSpec(EquipmentSpec.create({ items }));
};

const makeDropsHost = async () => {
	const { sim, player, host } = await makeIndividualSim();
	sim.encounter.fromProto(Encounter.create({ duration: 180, targets: [Target.create({ level: 73 })] }));
	player.setGear(wearing(sim, WORN_GEM.id));
	seedBulkSettings(player);
	patchBulkState(player, { mode: 'drops', statConstraints: [HIT_FLOOR] });
	setDropsSources(player, [`drop:${BOTANICA}:${WARP_SPLINTER}`]);
	mocks.suggestGems.mockReset().mockResolvedValue(wearing(sim, BEST_GEM.id));
	Object.assign(host, {
		individualConfig: { presets: {} },
		getSavedEncounterStorageKey: () => 'saved-encounters',
		reforger: {
			getReforgeOptimizeConfig: (gear: Gear) => ({
				gear,
				preCapEPWeights: new Stats(),
				undershootCaps: new Stats(),
				settings: ReforgeSettings.create(),
				softCaps: [],
			}),
		},
	});
	return { sim, player, host };
};

const sent = () => mocks.bulkSim.mock.calls.map(([request]) => request as BulkSimRequest);
const itemsOf = ({ candidates }: BulkSimRequest) => candidates.map(({ gear }) => [...SLOT_OF.keys()].find(id => holds(gear!, id)));

describe('a Drops batch', () => {
	it('gives the same results from a partly and a fully cached run as from a full one, skipped items counted alike', async () => {
		const { player, host } = await makeDropsHost();
		const run = async () => {
			await runBulkBatch(host);
			const { chains, skippedByConstraints, checkedByConstraints, baselineGems } = bulkState(player).dropsResults![0].results;
			return {
				rows: chains.flat().map(row => [row.gear.asSpec(), row.dpsMetrics.avg, row.dpsMetrics.aggregatorData?.n, row.pairedDiffToBaseline]),
				counts: [skippedByConstraints, checkedByConstraints],
				baselineGems,
			};
		};
		const full = await run();
		expect(full.rows).toHaveLength(3);
		expect(full.counts).toEqual([1, 3]);
		expect(full.baselineGems).toBe('regemmed');

		for (const key of mocks.rows.keys()) if (key.includes(`:${NEW_GLOVES.id}:`)) mocks.rows.delete(key);
		expect(await run()).toEqual(full);
		expect(await run()).toEqual(full);

		expect(sent().map(itemsOf)).toEqual([[NEW_HELM.id, NEW_GLOVES.id, NEW_CHEST.id], [NEW_GLOVES.id], []]);
		expect(new Set(sent().map(request => request.baseRequest!.simOptions!.randomSeed)).size).toBe(1);
	});

	it('makes the sets on the regemmed gear, sends the constraints alone with them and nothing but the baseline once all are cached', async () => {
		const { sim, player, host } = await makeDropsHost();
		await runBulkBatch(host);
		await runBulkBatch(host);

		const [first, second] = sent();
		const regemmed = wearing(sim, BEST_GEM.id).asSpec();
		for (const { baseRequest, rankToBaseline } of [first, second]) {
			expect(baseRequest!.raid!.parties[0].players[0].equipment).toEqual(regemmed);
			expect(rankToBaseline).toBe(true);
		}
		const gloves = first.candidates.find(({ gear }) => holds(gear!, NEW_GLOVES.id))!.gear!;
		expect(gloves.items[ItemSlot.ItemSlotHead]).toEqual(ItemSpec.create({ id: HELM.id, gems: [BEST_GEM.id] }));
		expect(first.bulkSettings).toMatchObject({ statConstraints: [HIT_FLOOR], items: [], singleChange: false });
		expect(first.reforgeRequest!.statConstraints).toEqual([HIT_FLOOR]);
		expect([second.candidates, second.bulkSettings, second.reforgeRequest]).toEqual([[], undefined, undefined]);
		expect(player.getGear().asSpec()).toEqual(wearing(sim, WORN_GEM.id).asSpec());
	});

	it('stays the run’s once its baseline’s gems are put on, and goes out of date with other gear or another setup', async () => {
		const { sim, player, host } = await makeDropsHost();
		await runBulkBatch(host);
		const { results } = bulkState(player).dropsResults![0];
		const { dropsRunSelected: selected, dropsRunKey } = bulkState(player);
		// As the Results pane reads it, once the count that follows a change has written the key.
		const stale = async () => {
			await refreshBulkCombinations(host);
			return dropsStale(
				results,
				player.getGear(),
				{ selected, key: dropsRunKey },
				{ selected, metric: results.metric, key: bulkState(player).dropsCurrentKey },
			);
		};
		expect(dropsRunKey).not.toBeNull();
		expect(await stale()).toBeNull();

		player.setGear(results.originalGearResults.gear);
		expect(await stale()).toBeNull();

		sim.encounter.setDuration(240);
		expect(await stale()).toEqual({ kind: 'setup' });
		sim.encounter.setDuration(180);
		expect(await stale()).toBeNull();

		player.setGear(wearing(sim, OTHER_GEM.id));
		expect(await stale()).toEqual({ kind: 'gear' });
	});
});
