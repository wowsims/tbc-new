import {
	BulkStatConstraint,
	BulkStatConstraintOp,
	ErrorOutcome,
	ErrorOutcomeType,
	ReforgeOptimizeRequest,
	ReforgeOptimizeResult,
	ReforgeSettings,
} from '@generated/proto/api';
import { APLRotation } from '@generated/proto/apl';
import { EquipmentSpec, GemColor, ItemQuality, ItemSlot, ItemSpec, ItemType, Spec, Stat } from '@generated/proto/common';
import { UIDatabase, UIGem, UIItem } from '@generated/proto/ui';
import { ReforgeGearCache } from '@sim/cache/reforge_cache';
import { Player, registerSpecConfig } from '@sim/player/player';
import { PlayerSpecs } from '@sim/player/specs';
import type { Gear } from '@sim/proto/gear';
import { Stats } from '@sim/proto/stats';
import { type ReforgeOptimizeConfig, Sim } from '@sim/sim';
import { RequestTypes, type SimSignals } from '@sim/sim_signal_manager';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { memoryEnv } from '../../../../testing/sim/memory_env';
import { solveDropsBaseline } from './baseline';

const mocks = vi.hoisted(() => ({ solve: vi.fn() }));

vi.mock('@sim/workers/worker_pool', () => ({
	generateRequestId: () => 'test-request',
	WorkerPool: class {
		setNumWorkers() {}
		getNumWorkers = () => 1;
		isWasm = () => Promise.resolve(true);
		computeStats = () => new Promise(() => {});
		reforgeOptimizeAsync = mocks.solve;
		abortOnServer() {}
	},
}));

const RED = GemColor.GemColorRed;
const GLOVES = UIItem.create({ id: 103, name: 'Gloves', type: ItemType.ItemTypeHands, gemSockets: [RED], scalingOptions: { 0: { ilvl: 100 } } });
const [WORN_GEM, BEST_GEM, HIT_GEM] = [201, 202, 203].map(id => UIGem.create({ id, name: `Gem ${id}`, color: RED, quality: ItemQuality.ItemQualityRare }));

const HIT_FLOOR = BulkStatConstraint.create({
	unitStat: { oneofKind: 'stat', stat: Stat.StatMeleeHitRating },
	op: BulkStatConstraintOp.BulkStatConstraintOpGreaterThanOrEqual,
	value: 142,
});

const cached = new Map<string, EquipmentSpec>();

beforeAll(() => {
	const db = UIDatabase.create({ items: [GLOVES], gems: [WORN_GEM, BEST_GEM, HIT_GEM] });
	vi.stubGlobal('fetch', () => Promise.resolve({ json: () => Promise.resolve(UIDatabase.toJson(db)) }));
	registerSpecConfig(Spec.SpecDpsWarrior, { autoRotation: () => APLRotation.create(), epStats: [], presets: { epWeights: [] } } as never);
});

beforeEach(() => {
	cached.clear();
	mocks.solve.mockReset();
	vi.spyOn(ReforgeGearCache, 'get').mockReturnValue({
		get: async (key: string) => cached.get(key) ?? null,
		setGear: async (key: string, gear: EquipmentSpec) => void cached.set(key, gear),
	} as never);
	vi.spyOn(console, 'warn').mockImplementation(() => {});
});

const glovesWith = (gem: number) => {
	const items = Array.from({ length: ItemSlot.ItemSlotRanged + 1 }, () => ItemSpec.create());
	items[ItemSlot.ItemSlotHands] = ItemSpec.create({ id: GLOVES.id, gems: [gem] });
	return EquipmentSpec.create({ items });
};
const gemOf = (gear: Gear) => gear.asSpec().items[ItemSlot.ItemSlotHands].gems[0];

const solved = (gem: number) => ReforgeOptimizeResult.create({ optimizedGear: glovesWith(gem) });
const infeasible = () => ReforgeOptimizeResult.create({ infeasibleStatConstraints: true, error: ErrorOutcome.create({ message: 'no gems' }) });
const failure = () => ReforgeOptimizeResult.create({ error: ErrorOutcome.create({ message: 'timed out' }) });

const setup = async () => {
	const sim = new Sim({ env: memoryEnv(), storedItems: EquipmentSpec.create() });
	await sim.waitForInit();
	const player = new Player(PlayerSpecs.fromProto(Spec.SpecDpsWarrior), sim);
	sim.raid.setPlayer(0, player);
	const worn = sim.db.lookupEquipmentSpec(glovesWith(WORN_GEM.id));
	player.setGear(worn);
	const config: ReforgeOptimizeConfig = {
		gear: worn,
		preCapEPWeights: new Stats(),
		undershootCaps: new Stats(),
		settings: ReforgeSettings.create({ freezeItemSlots: true, frozenItemSlots: [ItemSlot.ItemSlotHead] }),
		softCaps: [],
	};
	const abort = new AbortController();
	return {
		sim,
		player,
		worn,
		abort,
		solve: (constraints = [HIT_FLOOR], fields = {}) => solveDropsBaseline(player, { ...config, ...fields }, constraints, abort.signal),
	};
};

const sentConstraints = () => mocks.solve.mock.calls.map(([request]) => (request as ReforgeOptimizeRequest).statConstraints);

describe('the baseline of a Drops run', () => {
	it('is the worn gear in the gems Suggest Gems picks under the batch’s own settings, and leaves the worn gear alone', async () => {
		const { player, worn, solve } = await setup();
		mocks.solve.mockResolvedValue(solved(HIT_GEM.id));

		const baseline = await solve();

		expect([gemOf(baseline.gear), baseline.gems]).toEqual([HIT_GEM.id, 'regemmed']);
		const [request] = mocks.solve.mock.calls[0] as [ReforgeOptimizeRequest];
		expect(request.settings!.frozenItemSlots).toEqual([ItemSlot.ItemSlotHead]);
		expect(request.statConstraints).toEqual([HIT_FLOOR]);
		expect(request.raid!.parties[0].players[0].equipment).toEqual(worn.asSpec());
		expect(gemOf(player.getGear())).toBe(WORN_GEM.id);
	});

	it('solves once more without the constraints when no gems meet them', async () => {
		const { solve } = await setup();
		mocks.solve.mockResolvedValueOnce(infeasible()).mockResolvedValueOnce(solved(BEST_GEM.id));

		const baseline = await solve();

		expect([gemOf(baseline.gear), baseline.gems]).toEqual([BEST_GEM.id, 'regemmed_unconstrained']);
		expect(sentConstraints()).toEqual([[HIT_FLOOR], []]);
	});

	it.each([
		['the solve fails', () => mocks.solve.mockResolvedValue(failure()), 1],
		[
			'no gems meet the constraints and the solve without them fails',
			() => mocks.solve.mockResolvedValueOnce(infeasible()).mockResolvedValue(failure()),
			2,
		],
	])('is the worn gear when %s, and caches no solve', async (_, mockSolve, solves) => {
		const { worn, solve } = await setup();
		mockSolve();
		expect(await solve()).toEqual({ gear: worn, gems: 'failed' });
		expect(mocks.solve).toHaveBeenCalledTimes(solves);
		expect(cached.size).toBe(0);
	});

	it('throws on a cancel, which aborts the solve, instead of falling back', async () => {
		const { sim, player, abort, solve } = await setup();
		mocks.solve.mockImplementation(
			(_, signals: SimSignals) =>
				new Promise(resolve =>
					signals.abort.onTrigger(async () =>
						resolve(
							ReforgeOptimizeResult.create({ error: ErrorOutcome.create({ type: ErrorOutcomeType.ErrorOutcomeAborted, message: 'aborted' }) }),
						),
					),
				),
		);
		const running = solve();
		await vi.waitFor(() => expect(mocks.solve).toHaveBeenCalled());
		abort.abort();
		await sim.signalManager.abortType(RequestTypes.ReforgeOptimize);

		await expect(running).rejects.toThrow('Bulk Sim Aborted');
		expect(mocks.solve).toHaveBeenCalledTimes(1);
		expect(gemOf(player.getGear())).toBe(WORN_GEM.id);
	});

	it('comes from the gem cache the second time, under a key the constraints are part of', async () => {
		const { solve } = await setup();
		mocks.solve.mockResolvedValue(solved(HIT_GEM.id));
		await solve();
		expect(gemOf((await solve()).gear)).toBe(HIT_GEM.id);
		expect(mocks.solve).toHaveBeenCalledTimes(1);

		mocks.solve.mockResolvedValue(solved(BEST_GEM.id));
		expect(gemOf((await solve([])).gear)).toBe(BEST_GEM.id);
		await solve([], { settings: ReforgeSettings.create({ freezeItemSlots: true, frozenItemSlots: [ItemSlot.ItemSlotHead], maxGemPhase: 3 }) });
		expect(mocks.solve).toHaveBeenCalledTimes(3);
	});
});
