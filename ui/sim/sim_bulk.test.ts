import {
	BulkCandidatesResult,
	BulkEnchantSlotOptions,
	BulkGearCandidate,
	BulkSettings,
	BulkSimRequest,
	BulkSimResult,
	BulkStatConstraint,
	BulkStatConstraintOp,
	DistributionMetrics,
	PrecisionMetric,
	ReforgeOptimizeRequest,
	ReforgeOptimizeResult,
	ReforgeSettings,
	StatCapType,
} from '@generated/proto/api';
import { APLRotation } from '@generated/proto/apl';
import {
	Encounter as EncounterProto,
	EquipmentSpec,
	GemColor,
	ItemQuality,
	ItemSlot,
	ItemSpec,
	ItemType,
	Profession,
	Spec,
	Stat,
	Target,
} from '@generated/proto/common';
import type { SimDatabase } from '@generated/proto/db';
import { UIDatabase, UIEnchant, UIGem, UIItem } from '@generated/proto/ui';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { memoryEnv } from '../testing/sim/memory_env';
import type { BulkSimOverrides } from './bulk/types';
import { dropsCacheKey } from './cache/drops_cache';
import { Player, registerSpecConfig } from './player/player';
import { PlayerSpecs } from './player/specs';
import type { Gear } from './proto/gear';
import { StatCap, Stats } from './proto/stats';
import { type ReforgeOptimizeConfig, Sim } from './sim';

const mocks = vi.hoisted(() => ({
	native: false,
	bulkSim: vi.fn(),
	bulkCandidates: vi.fn(),
	bulkCombinationCount: vi.fn(),
	reforgeOptimize: vi.fn(),
	/** The candidate indexes the gem cache already holds a solve for. */
	solved: new Set<number>(),
}));

vi.mock('./workers/worker_pool', () => ({
	generateRequestId: () => `request-${Math.random()}`,
	WorkerPool: class {
		setNumWorkers() {}
		getNumWorkers = () => 1;
		isWasm = () => Promise.resolve(!mocks.native);
		bulkSimAsync = mocks.bulkSim;
		bulkCandidates = mocks.bulkCandidates;
		bulkCombinationCount = mocks.bulkCombinationCount;
		reforgeOptimizeAsync = mocks.reforgeOptimize;
		computeStats = () => new Promise(() => {});
		abortOnServer() {}
	},
}));
vi.mock('./wasm', () => ({ runConcurrentBulkSim: mocks.bulkSim }));
vi.mock('./bulk/reforge_cache', async importOriginal => ({
	...(await importOriginal<typeof import('./bulk/reforge_cache')>()),
	getBulkSimReforgeCacheData: vi.fn(async ({ gearSets, candidateIndices }: { gearSets: Gear[]; candidateIndices: number[] }) => {
		const candidates = gearSets.map((gear, i) => BulkGearCandidate.create({ index: candidateIndices[i], gear: gear.asSpec() }));
		return {
			cache: { setGearMany: async () => {} },
			candidates: candidates.filter(({ index }) => !mocks.solved.has(index)),
			optimizedCandidates: candidates.filter(({ index }) => mocks.solved.has(index)),
			cachedOptimizedGearSets: [],
			cacheKeysByCandidateIndex: new Map(),
		};
	}),
}));

const item = (id: number, type: ItemType, gemSockets: GemColor[] = []) =>
	UIItem.create({ id, name: `Item ${id}`, type, ilvl: 100, gemSockets, scalingOptions: { 0: { ilvl: 100 } } });
const RED = GemColor.GemColorRed;
const HELM = item(101, ItemType.ItemTypeHead);
const NEW_HELM = item(102, ItemType.ItemTypeHead);
const GLOVES = item(103, ItemType.ItemTypeHands, [RED]);
const NEW_GLOVES = item(104, ItemType.ItemTypeHands, [RED]);
const RING = item(105, ItemType.ItemTypeFinger);
const STRENGTH = UIGem.create({ id: 201, name: 'Bold', color: RED, quality: ItemQuality.ItemQualityRare });
const AGILITY = UIGem.create({ id: 202, name: 'Delicate', color: RED, quality: ItemQuality.ItemQualityRare });
const UNIQUE = UIGem.create({ id: 203, name: 'Don Rodrigo’s Heart', color: RED, quality: ItemQuality.ItemQualityEpic, unique: true });
const GLOVES_AGILITY = UIEnchant.create({ effectId: 2564, spellId: 1, name: 'Gloves - Superior Agility', type: ItemType.ItemTypeHands });
const WEAPON_AGILITY = UIEnchant.create({ effectId: 2564, spellId: 1, name: 'Weapon - Agility', type: ItemType.ItemTypeWeapon });
const RING_STATS = UIEnchant.create({
	effectId: 2931,
	spellId: 2,
	name: 'Ring - Stats',
	type: ItemType.ItemTypeFinger,
	requiredProfession: Profession.Enchanting,
});

beforeAll(() => {
	const db = UIDatabase.create({
		items: [HELM, NEW_HELM, GLOVES, NEW_GLOVES, RING],
		gems: [STRENGTH, AGILITY, UNIQUE],
		enchants: [GLOVES_AGILITY, WEAPON_AGILITY, RING_STATS],
	});
	vi.stubGlobal('fetch', () => Promise.resolve({ json: () => Promise.resolve(UIDatabase.toJson(db)) }));
	registerSpecConfig(Spec.SpecDpsWarrior, { autoRotation: () => APLRotation.create(), epStats: [], presets: { epWeights: [] } } as never);
});

beforeEach(() => {
	mocks.native = false;
	mocks.solved.clear();
	mocks.bulkSim.mockReset().mockResolvedValue(BulkSimResult.create({ baseline: { dpsMetrics: DistributionMetrics.create() } }));
	mocks.bulkCandidates.mockReset().mockResolvedValue(BulkCandidatesResult.create());
	mocks.bulkCombinationCount.mockReset().mockResolvedValue({ combinations: 1 });
});

const gearOf = (sim: Sim, helm: number, gem: number, gloves: number) => {
	const items = Array.from({ length: ItemSlot.ItemSlotRanged + 1 }, () => ItemSpec.create());
	items[ItemSlot.ItemSlotHead] = ItemSpec.create({ id: helm });
	items[ItemSlot.ItemSlotHands] = ItemSpec.create({ id: gloves, gems: [gem] });
	return sim.db.lookupEquipmentSpec(EquipmentSpec.create({ items }));
};

const setup = async () => {
	const sim = new Sim({ env: memoryEnv(), storedItems: EquipmentSpec.create() });
	await sim.waitForInit();
	const player = new Player(PlayerSpecs.fromProto(Spec.SpecDpsWarrior), sim);
	sim.raid.setPlayer(0, player);
	sim.encounter.fromProto(EncounterProto.create({ duration: 180, targets: [Target.create({ level: 73 })] }));
	player.setGear(gearOf(sim, HELM.id, STRENGTH.id, GLOVES.id));
	return {
		sim,
		player,
		regemmed: gearOf(sim, HELM.id, AGILITY.id, GLOVES.id),
		candidates: [gearOf(sim, NEW_HELM.id, AGILITY.id, GLOVES.id), gearOf(sim, HELM.id, AGILITY.id, NEW_GLOVES.id)],
	};
};

const gemConfig = (gear: Gear, fields: Partial<ReforgeOptimizeConfig> = {}): ReforgeOptimizeConfig => ({
	gear,
	preCapEPWeights: new Stats(),
	undershootCaps: new Stats(),
	settings: ReforgeSettings.create(),
	softCaps: [],
	...fields,
});

const floor = (value: number) =>
	BulkStatConstraint.create({
		unitStat: { oneofKind: 'stat', stat: Stat.StatMeleeHitRating },
		op: BulkStatConstraintOp.BulkStatConstraintOpGreaterThanOrEqual,
		value,
	});
const POOL = [BulkEnchantSlotOptions.create({ slot: ItemSlot.ItemSlotHands, effectIds: [2564] })];
const drops = (ids: number[], fields: Partial<BulkSettings> = {}) =>
	BulkSettings.create({ singleChange: true, items: ids.map(id => ItemSpec.create({ id })), statConstraints: [floor(100)], ...fields });

const send = async (sim: Sim, settings: BulkSettings, overrides: BulkSimOverrides, config?: ReforgeOptimizeConfig): Promise<BulkSimRequest> => {
	await sim.runBulkSim([], () => {}, config, settings, undefined, undefined, { topResults: 0, rankToBaseline: true, ...overrides });
	return mocks.bulkSim.mock.calls.at(-1)![0];
};

const seedOf = (request: BulkSimRequest) => request.baseRequest!.simOptions!.randomSeed;

const withoutIds = (request: BulkSimRequest) => {
	const sent = BulkSimRequest.clone(request);
	sent.requestId = sent.baseRequest!.requestId = '';
	if (sent.reforgeRequest) sent.reforgeRequest.requestId = '';
	return BulkSimRequest.toJson(sent);
};

describe('a Drops request', () => {
	it('is the same on a native server and in the browser: the given baseline and candidates, the gem settings and the constraints alone', async () => {
		const { sim, player, regemmed, candidates } = await setup();
		const overrides = { baselineGear: regemmed, candidates };
		const settings = drops([NEW_HELM.id, NEW_GLOVES.id], { enchants: POOL });

		const wasm = await send(sim, settings, overrides, gemConfig(player.getGear()));
		mocks.native = true;
		const native = await send(sim, settings, overrides, gemConfig(player.getGear()));

		expect(withoutIds(native)).toEqual(withoutIds(wasm));
		expect(mocks.bulkCandidates).not.toHaveBeenCalled();
		expect(native.baseRequest!.raid!.parties[0].players[0].equipment).toEqual(regemmed.asSpec());
		expect(native.candidates).toEqual(candidates.map((gear, index) => ({ index, gear: gear.asSpec() })));
		expect(native.bulkSettings).toEqual(BulkSettings.create({ statConstraints: [floor(100)] }));
		expect(native.reforgeRequest!.statConstraints).toEqual([floor(100)]);
		expect([native.rankToBaseline, native.allResults, native.baselineFromCandidates]).toEqual([true, true, false]);
	});

	it('drops a candidate in the baseline’s items and keeps every other one at its place in the list', async () => {
		const { sim, player, regemmed, candidates } = await setup();
		// The live gear is the regemmed baseline in other gems.
		const request = await send(sim, drops([1]), { baselineGear: regemmed, candidates: [player.getGear(), candidates[0], candidates[1]] });
		expect(request.candidates.map(({ index }) => index)).toEqual([1, 2]);
	});

	it.each([
		['no candidate', () => []],
		['a candidate that repeats the baseline alone', (regemmed: Gear) => [regemmed]],
	])('with %s sims the baseline alone, with no settings to generate candidates from and no gem solve', async (_, candidatesOf) => {
		const { sim, player, regemmed } = await setup();
		mocks.native = true;
		const request = await send(sim, drops([1]), { baselineGear: regemmed, candidates: candidatesOf(regemmed) }, gemConfig(player.getGear()));
		expect(request.candidates).toEqual([]);
		expect(request.bulkSettings).toBeUndefined();
		expect(request.reforgeRequest).toBeUndefined();
		expect(request.baseRequest!.raid!.parties[0].players[0].equipment).toEqual(regemmed.asSpec());
	});

	it('ships every row of a pooled enchant, which one of its candidates wears or none', async () => {
		const { sim, regemmed, candidates } = await setup();
		const rows = async (enchants: BulkEnchantSlotOptions[]) => {
			const request = await send(sim, drops([1], { enchants }), { baselineGear: regemmed, candidates });
			return request.baseRequest!.raid!.parties[0].players[0].database!.enchants.map(({ effectId, type }) => [effectId, type]);
		};
		expect(await rows([])).toEqual([]);
		expect(await rows(POOL)).toEqual([
			[2564, ItemType.ItemTypeHands],
			[2564, ItemType.ItemTypeWeapon],
		]);
	});

	it('draws one seed whatever items it sends and the gem cache holds, the baseline alone included', async () => {
		const { sim, player, regemmed, candidates } = await setup();
		const config = gemConfig(player.getGear());
		const seed = seedOf(await send(sim, drops([1, 2]), { baselineGear: regemmed, candidates }, config));
		expect(sim.getLastUsedRngSeed()).toBe(Number(seed));

		expect(seedOf(await send(sim, drops([1]), { baselineGear: regemmed, candidates: candidates.slice(1) }, config))).toBe(seed);
		expect(seedOf(await send(sim, drops([]), { baselineGear: regemmed, candidates: [] }, config))).toBe(seed);
		mocks.solved.add(0);
		const partlySolved = await send(sim, drops([1, 2]), { baselineGear: regemmed, candidates }, config);
		expect(partlySolved.optimizedCandidates.map(({ index }) => index)).toEqual([0]);
		expect(seedOf(partlySolved)).toBe(seed);

		expect(seedOf(await send(sim, drops([1, 2], { statConstraints: [floor(101)] }), { baselineGear: regemmed, candidates }, config))).not.toBe(seed);
		expect(seedOf(await send(sim, drops([1, 2]), { baselineGear: player.getGear(), candidates }, config))).not.toBe(seed);
	});

	it('runs to its own target, whatever the precision mode', async () => {
		const { sim, regemmed, candidates } = await setup();
		sim.setShowPowerTools(true);
		sim.setPrecisionMode('iterations');
		const { iterations, precision } = (await send(sim, drops([1]), { baselineGear: regemmed, candidates, targetErrorPct: 0.35 })).baseRequest!.simOptions!;
		expect([iterations, precision!.targetErrorPct]).toEqual([0, 0.35]);
	});
});

describe('a Drops cache key', () => {
	const keyOf = (sim: Sim, settings: BulkSettings, overrides: BulkSimOverrides, config: ReforgeOptimizeConfig) =>
		dropsCacheKey(sim.makeBulkSimRequest(settings, { rankToBaseline: true, targetErrorPct: 0.1, ...overrides }, config));

	it('needs no solve, records no seed and leaves out the selected items', async () => {
		const { sim, player } = await setup();
		const config = gemConfig(player.getGear());
		const before = sim.store.getState().sim.lastUsedRngSeedVersion;
		const key = keyOf(sim, drops([1, 2]), {}, config);
		mocks.solved.add(0);
		expect(keyOf(sim, drops([2]), {}, config)).toBe(key);
		expect(keyOf(sim, drops([]), {}, config)).toBe(key);
		await sim.getBulkCombinationCount(drops([1]));
		expect(sim.store.getState().sim.lastUsedRngSeedVersion).toBe(before);
	});

	it('moves with the worn gems, each gem setting, the constraints, the enchant pool, the target and the metric', async () => {
		const { sim, player, regemmed } = await setup();
		const config = gemConfig(player.getGear());
		const settings = (fields: Partial<ReforgeSettings>) => gemConfig(player.getGear(), { settings: ReforgeSettings.create(fields) });
		const weights = new Stats().withStat(Stat.StatStrength, 1);
		const keys = [
			keyOf(sim, drops([1]), {}, config),
			keyOf(sim, drops([1], { statConstraints: [] }), {}, config),
			keyOf(sim, drops([1], { statConstraints: [floor(101)] }), {}, config),
			keyOf(sim, drops([1], { enchants: POOL }), {}, config),
			keyOf(sim, drops([1]), { targetErrorPct: 0.2 }, config),
			keyOf(sim, drops([1]), { rankingMetric: PrecisionMetric.PrecisionMetricTps }, config),
			keyOf(sim, drops([1]), {}, gemConfig(player.getGear(), { preCapEPWeights: weights })),
			keyOf(sim, drops([1]), {}, gemConfig(player.getGear(), { undershootCaps: weights })),
			keyOf(
				sim,
				drops([1]),
				{},
				gemConfig(player.getGear(), {
					softCaps: [StatCap.fromStat(Stat.StatStrength, { breakpoints: [1], capType: StatCapType.TypeSoftCap, postCapEPs: [0] })],
				}),
			),
			keyOf(sim, drops([1]), {}, settings({ statCaps: weights.toProto() })),
			keyOf(sim, drops([1]), {}, settings({ breakpointLimits: weights.toProto() })),
			keyOf(sim, drops([1]), {}, settings({ useCustomEpValues: true })),
			keyOf(sim, drops([1]), {}, settings({ useSoftCapBreakpoints: true })),
			keyOf(sim, drops([1]), {}, settings({ freezeItemSlots: true })),
			keyOf(sim, drops([1]), {}, settings({ freezeItemSlots: true, frozenItemSlots: [ItemSlot.ItemSlotHead] })),
			keyOf(sim, drops([1]), {}, settings({ maxGemPhase: 2 })),
			keyOf(sim, drops([1]), {}, settings({ maxGemQuality: ItemQuality.ItemQualityRare })),
			keyOf(sim, drops([1]), {}, settings({ disableUniqueGems: true })),
			keyOf(sim, drops([1]), {}, settings({ epStats: [Stat.StatStrength] })),
		];
		player.setGear(regemmed);
		keys.push(keyOf(sim, drops([1]), {}, config));
		expect(new Set(keys).size).toBe(keys.length);
	});
});

// The sim keeps the first row it is sent of a gem, whichever request holds it.
describe('a gem’s row in a request', () => {
	const uniqueGems = ({ gems }: SimDatabase) => gems.filter(({ unique }) => unique).map(({ id }) => id);

	it('says it is unique, socketed or in the gem optimizer’s pool', async () => {
		const { sim, player, regemmed } = await setup();
		mocks.reforgeOptimize.mockReset().mockResolvedValue(ReforgeOptimizeResult.create());

		await sim.reforgeOptimize(gemConfig(regemmed));
		expect(uniqueGems(mocks.reforgeOptimize.mock.calls[0][0].raid.parties[0].players[0].database)).toEqual([UNIQUE.id]);

		player.setGear(gearOf(sim, HELM.id, UNIQUE.id, GLOVES.id));
		await sim.getBulkCandidates(drops([NEW_GLOVES.id]));
		expect(uniqueGems(mocks.bulkCandidates.mock.calls[0][0].baseRequest.raid.parties[0].players[0].database)).toEqual([UNIQUE.id]);
	});
});

describe('Sim.getBulkCandidates', () => {
	it('makes them of the gear it is given, and of the live gear with none', async () => {
		const { sim, player, regemmed } = await setup();
		const sentGear = () => mocks.bulkCandidates.mock.calls.at(-1)![0].baseRequest.raid.parties[0].players[0].equipment;
		await sim.getBulkCandidates(drops([1]), regemmed);
		expect(sentGear()).toEqual(regemmed.asSpec());
		await sim.getBulkCandidates(drops([1]));
		expect(sentGear()).toEqual(player.getGear().asSpec());
	});
});

describe('Sim.reforgeOptimize', () => {
	// The equipment a solve is sent and the gear it returns, whose glove gem the solve changed.
	const solve = async (profession: Profession) => {
		const { sim, player } = await setup();
		player.setProfession1(profession);
		const worn = gearOf(sim, HELM.id, STRENGTH.id, GLOVES.id).asSpec();
		worn.items[ItemSlot.ItemSlotFinger1] = ItemSpec.create({ id: RING.id, enchant: RING_STATS.effectId });
		mocks.reforgeOptimize.mockReset().mockImplementation(async (request: ReforgeOptimizeRequest) => {
			const optimizedGear = EquipmentSpec.clone(request.raid!.parties[0].players[0].equipment!);
			optimizedGear.items[ItemSlot.ItemSlotHands].gems = [AGILITY.id];
			return ReforgeOptimizeResult.create({ optimizedGear });
		});
		const { optimizedGear } = await sim.reforgeOptimize(gemConfig(sim.db.lookupEquipmentSpec(worn)));
		const sent = mocks.reforgeOptimize.mock.calls[0][0].raid.parties[0].players[0];
		return { sentRing: sent.equipment.items[ItemSlot.ItemSlotFinger1], sentEnchants: sent.database.enchants, optimizedGear: optimizedGear!, worn };
	};

	it('solves without the ring enchants a non-enchanter cannot use, and returns the gear with them', async () => {
		const { sentRing, sentEnchants, optimizedGear, worn } = await solve(Profession.Jewelcrafting);

		expect([sentRing.id, sentRing.enchant]).toEqual([RING.id, 0]);
		expect(sentEnchants).toEqual([]);
		expect(optimizedGear.items[ItemSlot.ItemSlotFinger1]).toEqual(worn.items[ItemSlot.ItemSlotFinger1]);
		expect(optimizedGear.items[ItemSlot.ItemSlotHands].gems).toEqual([AGILITY.id]);
	});

	it('solves with an enchanter’s ring enchants', async () => {
		const { sentRing, optimizedGear, worn } = await solve(Profession.Enchanting);

		expect(sentRing.enchant).toBe(RING_STATS.effectId);
		expect(optimizedGear.items[ItemSlot.ItemSlotFinger1]).toEqual(worn.items[ItemSlot.ItemSlotFinger1]);
	});
});
