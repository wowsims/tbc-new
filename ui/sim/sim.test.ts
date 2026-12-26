import {
	BulkSettings,
	BulkSimRequest,
	BulkStatConstraintOp,
	type ComputeStatsRequest,
	ErrorOutcome,
	ErrorOutcomeType,
	Player as PlayerProto,
	Raid,
	RaidSimRequest,
	RaidSimResult,
	SimPrecision,
	StatWeightsResult,
	StatWeightsTargetMetric,
} from '@generated/proto/api';
import { EquipmentSpec, Profession, Stat } from '@generated/proto/common';
import { SimDatabase } from '@generated/proto/db';
import { IndividualSimSettings } from '@generated/proto/ui';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Gear } from './proto/gear';
import { type ReforgeOptimizeConfig, Sim, SimError } from './sim';
import type { SimSignals } from './sim_signal_manager';
import type { Env } from './state/env';
import { encodeLinkHash } from './state/sim_links';
import { runConcurrentBulkSim } from './wasm';

const mocks = vi.hoisted(() => ({
	raidSimAsync: vi.fn(),
	runFixedSim: vi.fn(),
	runPrecisionTargetSim: vi.fn(),
	isWasm: vi.fn(() => Promise.resolve(false)),
	getNumWorkers: vi.fn(() => 1),
	computeStats: vi.fn(() => new Promise(() => {})),
	statWeightsAsync: vi.fn(),
	reforgeOptimizeAsync: vi.fn(),
	loadLeftoversIfNecessary: vi.fn(),
}));

vi.mock('./workers/worker_pool', () => ({
	generateRequestId: () => 'test-request',
	WorkerPool: class {
		setNumWorkers() {}
		getNumWorkers = mocks.getNumWorkers;
		isWasm = mocks.isWasm;
		raidSimAsync = mocks.raidSimAsync;
		computeStats = mocks.computeStats;
		statWeightsAsync = mocks.statWeightsAsync;
		reforgeOptimizeAsync = mocks.reforgeOptimizeAsync;
	},
}));

vi.mock('./wasm', () => ({
	runConcurrentBulkSim: vi.fn(),
	runConcurrentStatWeights: vi.fn(),
	runFixedSim: mocks.runFixedSim,
	runPrecisionTargetSim: mocks.runPrecisionTargetSim,
}));

vi.mock('./proto/database', async importActual => ({
	Database: {
		get: () => Promise.resolve({}),
		loadLeftoversIfNecessary: mocks.loadLeftoversIfNecessary,
		mergeSimDatabases: (await importActual<typeof import('./proto/database')>()).Database.mergeSimDatabases,
	},
}));

vi.mock('./state/reforge_request', async importActual => ({
	...(await importActual<typeof import('./state/reforge_request')>()),
	getReforgeGemOptions: () => [],
	makeReforgeConfigRequestFields: () => ({}),
}));

const makeEnv = (hash = ''): Env => ({
	storage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
	location: { hash, search: '', href: 'http://localhost/', hostname: 'localhost', setHash: () => {} },
	hardwareConcurrency: 1,
	onPageHide: () => () => {},
});

// A stand-in for the request `makeRaidSimRequest` builds: every option the merged call acts on is
// read back off the request or the player, so stubbing it keeps the assertions on the option
// handling rather than on proto assembly.
const makeRequest = (iterations: number, profession = Profession.ProfessionUnknown) =>
	RaidSimRequest.create({
		raid: { parties: [{ players: [{ profession1: profession }] }] },
		simOptions: { iterations },
	});

const makeGear = (label: string) =>
	({
		withoutEnchanting: vi.fn(() => makeGear(`${label}-stripped`)),
		toDatabase: vi.fn(() => ({ label })),
		asSpec: vi.fn(() => ({ label })),
		// gearAsBackendSpec reads both of these before handing equipment to the backend.
		getItemSlots: vi.fn(() => []),
		hasInactiveMetaGem: vi.fn(() => false),
		adjustImbues: vi.fn((consumables: unknown) => consumables),
	}) as unknown as Gear;

const runningSignals = (sim: Sim) => (sim.signalManager as unknown as { running: Map<unknown, unknown> }).running;

const makeSim = ({ iterations = 100, profession = Profession.ProfessionUnknown, concurrent = false } = {}) => {
	const sim = new Sim({ env: makeEnv(), storedItems: EquipmentSpec.create() });
	vi.spyOn(sim.raid, 'isEmpty').mockReturnValue(false);
	vi.spyOn(sim.encounter, 'getTargets').mockReturnValue([{}] as any);
	vi.spyOn(sim, 'waitForInit').mockResolvedValue();
	vi.spyOn(sim, 'shouldUseWasmConcurrency').mockResolvedValue(concurrent);
	vi.spyOn(sim, 'makeRaidSimRequest').mockImplementation(() => makeRequest(iterations, profession));
	return sim;
};

describe('Sim worker count', () => {
	const makeSimWith = (hardwareConcurrency: number, stored: string | null = null) =>
		new Sim({
			env: { ...makeEnv(), hardwareConcurrency, storage: { getItem: () => stored, setItem: () => {}, removeItem: () => {} } },
			storedItems: EquipmentSpec.create(),
		});

	it.each([
		[1, 0],
		[2, 2],
		[3, 3],
		[4, 4],
		[8, 4],
		[12, 6],
		[20, 10],
		[32, 16],
		[64, 16],
	])('starts a profile with %i logical cores at %i workers', (cores, workers) => {
		expect(makeSimWith(cores).getWasmConcurrency()).toBe(workers);
	});

	it('keeps a stored count', () => {
		expect(makeSimWith(20, '2').getWasmConcurrency()).toBe(2);
	});
});

describe('Sim.statWeights', () => {
	const player = {
		getParty: () => ({ getBuffs: () => undefined }),
		getRaidIndex: () => 0,
		toProto: () => PlayerProto.create(),
	} as never;

	const requestFor = async (options?: Parameters<Sim['statWeights']>[5]) => {
		const sim = makeSim();
		// The count is the saved one with power tools on, which show it in the EP dialog.
		sim.setShowPowerTools(true);
		sim.setIterations(4321);
		mocks.statWeightsAsync.mockReset().mockResolvedValue(StatWeightsResult.create());
		await sim.statWeights(player, [Stat.StatAgility], [], Stat.StatStrength, vi.fn(), options);
		return mocks.statWeightsAsync.mock.calls[0][0];
	};

	// The count the EP dialog shows as its empty Iterations field's placeholder.
	it("runs the sim's own count with no options, with no target, and divides HPS by the EP reference", async () => {
		const request = await requestFor();
		expect(request.simOptions.iterations).toBe(4321);
		expect(request.target).toBeUndefined();
		expect(request.hpsReferenceStat).toBe(Stat.StatStrength);
	});

	it('runs the default count with power tools off, whatever count is saved', async () => {
		const sim = makeSim();
		sim.setShowPowerTools(false);
		sim.setIterations(4321);
		mocks.statWeightsAsync.mockReset().mockResolvedValue(StatWeightsResult.create());
		await sim.statWeights(player, [Stat.StatAgility], [], Stat.StatStrength, vi.fn());
		expect(mocks.statWeightsAsync.mock.calls[0][0].simOptions.iterations).toBe(12500);
	});

	it('runs a given count', async () => {
		expect((await requestFor({ iterations: 4000 })).simOptions.iterations).toBe(4000);
	});

	it('sends a target with its cap and metrics, and a given HPS reference', async () => {
		const request = await requestFor({
			targetEpCi: 0.05,
			maxIterationMultiplier: 8,
			targetMetrics: [StatWeightsTargetMetric.StatWeightsTargetMetricDps],
			hpsReferenceStat: Stat.StatHealingPower,
		});
		expect(request.target).toEqual({ epCi: 0.05, maxIterationMultiplier: 8, metrics: [StatWeightsTargetMetric.StatWeightsTargetMetricDps] });
		expect(request.hpsReferenceStat).toBe(Stat.StatHealingPower);
	});
});

// The settings load is the first callback of `waitForInit`, and it saves what it finds.
describe('Sim.waitForInit', () => {
	it('settles once the database holds the stored items and those of the link', async () => {
		let settle!: () => void;
		mocks.loadLeftoversIfNecessary.mockReset().mockReturnValue(new Promise<void>(resolve => (settle = resolve)));
		const link = IndividualSimSettings.create({ player: { equipment: { items: [{ id: 6 }] }, itemSwap: { items: [{ id: 7 }] } } });
		const hash = '#' + (await encodeLinkHash(IndividualSimSettings.toBinary(link)));
		const ready = vi.fn();

		const init = new Sim({ env: makeEnv(hash), storedItems: EquipmentSpec.create({ items: [{ id: 5 }] }) }).waitForInit().then(ready);
		await vi.waitFor(() => expect(mocks.loadLeftoversIfNecessary).toHaveBeenCalled());
		expect(mocks.loadLeftoversIfNecessary.mock.calls[0][0].items.map((item: { id: number }) => item.id)).toEqual([5, 6, 7]);
		await new Promise(resolve => setTimeout(resolve));
		expect(ready).not.toHaveBeenCalled();

		settle();
		await init;
		expect(ready).toHaveBeenCalled();
	});

	it('loads the stored items under a link that does not decode', async () => {
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		const storedItems = EquipmentSpec.create({ items: [{ id: 5 }] });
		mocks.loadLeftoversIfNecessary.mockReset().mockResolvedValue(undefined);

		await new Sim({ env: makeEnv('#not a link'), storedItems }).waitForInit();

		expect(mocks.loadLeftoversIfNecessary).toHaveBeenCalledWith(storedItems);
	});
});

describe('Sim.runSim', () => {
	beforeEach(() => {
		mocks.raidSimAsync.mockReset().mockResolvedValue(RaidSimResult.create());
		mocks.runFixedSim.mockReset().mockResolvedValue(RaidSimResult.create());
		mocks.runPrecisionTargetSim.mockReset().mockResolvedValue(RaidSimResult.create());
	});

	it('rejects before registering anything when the raid is empty', async () => {
		const sim = makeSim();
		vi.spyOn(sim.raid, 'isEmpty').mockReturnValue(true);

		await expect(sim.runSim({ raw: true })).rejects.toThrow('sim.run_errors.raid_empty');
		expect(runningSignals(sim).size).toBe(0);
		expect(mocks.raidSimAsync).not.toHaveBeenCalled();
	});

	it('rejects when the encounter has no targets', async () => {
		const sim = makeSim();
		vi.spyOn(sim.encounter, 'getTargets').mockReturnValue([]);

		await expect(sim.runSim({ raw: true })).rejects.toThrow('sim.run_errors.no_targets');
	});

	it('substitutes the gear option onto the player, stripping ring enchants for a non-enchanter', async () => {
		const sim = makeSim();
		const gear = makeGear('gear');

		await sim.runSim({ gear, raw: true });

		expect(gear.withoutEnchanting).toHaveBeenCalled();
		const [request] = mocks.raidSimAsync.mock.calls[0];
		const player = request.raid.parties[0].players[0];
		expect(player.database).toEqual({ label: 'gear-stripped' });
		expect(player.equipment).toEqual({ label: 'gear-stripped' });
	});

	it('keeps the ring enchants when the player is an enchanter', async () => {
		const sim = makeSim({ profession: Profession.Enchanting });
		const gear = makeGear('gear');

		await sim.runSim({ gear, raw: true });

		expect(gear.withoutEnchanting).not.toHaveBeenCalled();
		const [request] = mocks.raidSimAsync.mock.calls[0];
		expect(request.raid.parties[0].players[0].database).toEqual({ label: 'gear' });
	});

	it('leaves the player untouched when no gear option is given', async () => {
		const sim = makeSim();

		await sim.runSim({ raw: true });

		const [request] = mocks.raidSimAsync.mock.calls[0];
		const player = request.raid.parties[0].players[0];
		expect(player.database).toBeUndefined();
		expect(player.equipment).toBeUndefined();
	});

	it('returns the raw request/result pair without building or emitting a SimResult', async () => {
		const sim = makeSim();
		const result = RaidSimResult.create();
		mocks.raidSimAsync.mockResolvedValue(result);
		const emitted = vi.fn();
		sim.simResultEmitter.on(emitted);

		const returned = await sim.runSim({ raw: true });

		expect(Array.isArray(returned)).toBe(true);
		const [request, raw] = returned as [RaidSimRequest, RaidSimResult];
		expect(request).toBe(mocks.raidSimAsync.mock.calls[0][0]);
		expect(raw).toBe(result);
		expect(emitted).not.toHaveBeenCalled();
	});

	it('returns an aborted outcome instead of throwing, and unregisters its signals', async () => {
		const sim = makeSim();
		const aborted = RaidSimResult.create({ error: ErrorOutcome.create({ type: ErrorOutcomeType.ErrorOutcomeAborted, message: 'aborted' }) });
		mocks.raidSimAsync.mockResolvedValue(aborted);

		const returned = await sim.runSim();

		expect(returned).toBe(aborted.error);
		expect(runningSignals(sim).size).toBe(0);
	});

	it('returns an aborted outcome when the worker crashes on a run the user has stopped', async () => {
		const sim = makeSim();
		mocks.raidSimAsync.mockImplementation(async (_request, _onProgress, signals: SimSignals) => {
			await signals.abort.trigger();
			throw new Error('null function');
		});

		await expect(sim.runSim()).resolves.toEqual(ErrorOutcome.create({ type: ErrorOutcomeType.ErrorOutcomeAborted }));
	});

	it('still throws a SimError for a real error outcome', async () => {
		const sim = makeSim();
		mocks.raidSimAsync.mockResolvedValue(
			RaidSimResult.create({ error: ErrorOutcome.create({ type: ErrorOutcomeType.ErrorOutcomeError, message: 'boom' }) }),
		);

		await expect(sim.runSim()).rejects.toThrow(SimError);
		expect(runningSignals(sim).size).toBe(0);
	});

	it('runs a count of one block or less on one worker even with wasm concurrency available', async () => {
		for (const iterations of [1, 100]) {
			mocks.raidSimAsync.mockClear();
			const sim = makeSim({ iterations, concurrent: true });

			await sim.runSim({ raw: true });

			expect(mocks.raidSimAsync).toHaveBeenCalledTimes(1);
		}
		expect(mocks.runFixedSim).not.toHaveBeenCalled();
	});

	it('runs a count past one block in blocks across workers when wasm concurrency is available', async () => {
		const sim = makeSim({ iterations: 101, concurrent: true });

		await sim.runSim({ raw: true });

		expect(mocks.runFixedSim).toHaveBeenCalledTimes(1);
		expect(mocks.raidSimAsync).not.toHaveBeenCalled();
	});

	it('runs Target ± across workers with wasm concurrency and on one worker without it', async () => {
		const precise = () => {
			const request = makeRequest(0);
			request.simOptions!.precision = SimPrecision.create({ targetErrorPct: 0.1 });
			return request;
		};
		const concurrent = makeSim({ concurrent: true });
		vi.spyOn(concurrent, 'makeRaidSimRequest').mockImplementation(precise);
		await concurrent.runSim({ precision: true, raw: true });
		expect([mocks.runPrecisionTargetSim.mock.calls.length, mocks.raidSimAsync.mock.calls.length]).toEqual([1, 0]);

		const single = makeSim();
		vi.spyOn(single, 'makeRaidSimRequest').mockImplementation(precise);
		await single.runSim({ precision: true, raw: true });
		expect([mocks.runPrecisionTargetSim.mock.calls.length, mocks.raidSimAsync.mock.calls.length]).toEqual([1, 1]);
	});

	it('passes a no-op progress callback through when the option is omitted', async () => {
		const sim = makeSim();

		await sim.runSim({ raw: true });

		expect(typeof mocks.raidSimAsync.mock.calls[0][1]).toBe('function');
		expect(() => mocks.raidSimAsync.mock.calls[0][1]({})).not.toThrow();
	});

	it('forwards the progress callback option to the worker', async () => {
		const sim = makeSim();
		const onProgress = vi.fn();

		await sim.runSim({ onProgress, raw: true });

		expect(mocks.raidSimAsync.mock.calls[0][1]).toBe(onProgress);
	});
});

// A worker knows only the items its requests have carried. A request for gear other than the worn set has to bring the
// player's consumables and item swap set along with it, or the first drop out and the second cannot be found.
describe("a request for other gear keeps the player's own items", () => {
	const WORN = 1;
	const SWAP = 2;
	const OTHER = 3;
	const FOOD = 4;

	const otherGear = () =>
		Object.assign(makeGear('other'), {
			withoutEnchanting: () => otherGear(),
			toDatabase: () => SimDatabase.create({ items: [{ id: OTHER }] }),
			asSpec: () => EquipmentSpec.create(),
		});

	const player = () => ({ database: SimDatabase.create({ items: [{ id: WORN }, { id: SWAP }], consumables: [{ id: FOOD }] }) });

	const expectOwnItems = (raid: Raid | undefined) => {
		const database = raid!.parties[0].players[0].database!;
		expect(database.items.map(item => item.id)).toEqual([WORN, SWAP, OTHER]);
		return expect(database.consumables.map(consumable => consumable.id));
	};

	const makeGearSim = () => {
		const sim = makeSim();
		vi.spyOn(sim, 'getModifiedRaidProto').mockImplementation(() => Raid.create({ parties: [{ players: [player()] }] }));
		vi.spyOn(sim, 'makeRaidSimRequest').mockImplementation(() =>
			RaidSimRequest.create({ raid: { parties: [{ players: [player()] }] }, simOptions: { iterations: 1 } }),
		);
		return sim;
	};

	it('in a sim run', async () => {
		mocks.raidSimAsync.mockReset().mockResolvedValue(RaidSimResult.create());
		await makeGearSim().runSim({ gear: otherGear(), raw: true });
		expectOwnItems(mocks.raidSimAsync.mock.calls[0][0].raid).toEqual([FOOD]);
	});

	it('in a gem solve', async () => {
		mocks.reforgeOptimizeAsync.mockReset().mockResolvedValue({});
		await makeGearSim().reforgeOptimize({ gear: otherGear() } as unknown as ReforgeOptimizeConfig);
		expectOwnItems(mocks.reforgeOptimizeAsync.mock.calls[0][0].raid).toEqual([FOOD]);
	});

	// The consumables of a stats request are looked up again from the player's choices, of which this player has none.
	it('in a stats request', async () => {
		mocks.computeStats.mockReset().mockResolvedValue({ errorResult: '', raidStats: { parties: [{ players: [{}] }] } });
		await makeGearSim().getCharacterStatsForGear(otherGear());
		expectOwnItems((mocks.computeStats.mock.calls[0] as unknown as [ComputeStatsRequest])[0].raid).toEqual([]);
	});
});

describe('Sim.updateCharacterStats', () => {
	const statsResult = (health: number) => ({
		errorResult: '',
		raidStats: { parties: [{ players: [{ finalStats: { stats: [health] } }] }] },
		encounterStats: { targets: [] },
	});

	const makeStatsSim = () => {
		const sim = makeSim();
		vi.spyOn(sim, 'getModifiedRaidProto').mockReturnValue({} as any);
		vi.spyOn(sim.encounter, 'toProto').mockReturnValue({} as any);
		vi.spyOn(sim.encounter.targetsMetadata, 'update').mockResolvedValue(false);
		return sim;
	};

	beforeEach(() => {
		mocks.computeStats.mockReset();
	});

	// The hazard: both calls build a request from current state, and whichever reply lands last
	// writes. Without a guard the older one can land last and overwrite the newer stats.
	it('discards a reply that a newer recompute has already superseded', async () => {
		const sim = makeStatsSim();
		const player = { setCurrentStats: vi.fn(), updateMetadata: vi.fn(async () => false) };
		vi.spyOn(sim.raid, 'getPlayers').mockReturnValue([player] as any);

		let settleFirst!: (value: unknown) => void;
		mocks.computeStats
			.mockImplementationOnce(() => new Promise(resolve => (settleFirst = resolve)))
			.mockImplementationOnce(() => Promise.resolve(statsResult(200)));

		const stale = sim.updateCharacterStats();
		const fresh = sim.updateCharacterStats();
		await fresh;
		settleFirst(statsResult(100));
		await stale;

		expect(player.setCurrentStats).toHaveBeenCalledTimes(1);
		expect(player.setCurrentStats.mock.calls[0][0]).toEqual({ finalStats: { stats: [200] } });
	});

	it('writes when nothing has superseded it', async () => {
		const sim = makeStatsSim();
		const player = { setCurrentStats: vi.fn(), updateMetadata: vi.fn(async () => false) };
		vi.spyOn(sim.raid, 'getPlayers').mockReturnValue([player] as any);
		mocks.computeStats.mockResolvedValue(statsResult(300));

		await sim.updateCharacterStats();

		expect(player.setCurrentStats).toHaveBeenCalledWith({ finalStats: { stats: [300] } });
	});

	// A stale error would otherwise raise a crash toast for work whose result nobody wants.
	it('does not report an error from a superseded reply', async () => {
		const sim = makeStatsSim();
		vi.spyOn(sim.raid, 'getPlayers').mockReturnValue([] as any);
		const crashes: unknown[] = [];
		sim.crashEmitter.on(e => crashes.push(e));

		let settleFirst!: (value: unknown) => void;
		mocks.computeStats
			.mockImplementationOnce(() => new Promise(resolve => (settleFirst = resolve)))
			.mockImplementationOnce(() => Promise.resolve(statsResult(400)));

		const stale = sim.updateCharacterStats();
		const fresh = sim.updateCharacterStats();
		await fresh;
		settleFirst({ errorResult: 'boom' });
		await stale;

		expect(crashes).toEqual([]);
	});
});

// A batch with no fixed seed derives one from its content, so the same setup reproduces its results
// and any change to it draws a fresh sample. The browser is handed its gear sets rather than the
// settings that produce them, so there the number of gear sets has to feed the seed, with or
// without stat constraints in the settings it is sent.
describe('Sim.runBulkSim content seed', () => {
	const makeBulkGear = () =>
		({
			withoutEnchanting: () => makeBulkGear(),
			asSpec: () => EquipmentSpec.create(),
		}) as unknown as Gear;

	// The seed is recorded before the batch is dispatched, which this test does not set up.
	const seedFor = async (gearSetCount: number, bulkSettings?: BulkSettings) => {
		const sim = makeSim();
		mocks.isWasm.mockResolvedValue(true);
		vi.spyOn(sim.raid, 'getActivePlayers').mockReturnValue([{ getGear: makeBulkGear }] as any);
		vi.spyOn(console, 'error').mockImplementation(() => {});
		await sim.runBulkSim(Array.from({ length: gearSetCount }, makeBulkGear), () => {}, undefined, bulkSettings).catch(() => {});
		return sim.getLastUsedRngSeed();
	};

	const constraintsOnly = BulkSettings.create({
		statConstraints: [
			{ unitStat: { oneofKind: 'stat', stat: Stat.StatFireResistance }, op: BulkStatConstraintOp.BulkStatConstraintOpGreaterThanOrEqual, value: 150 },
		],
	});

	it('reproduces the seed for the same setup', async () => {
		expect(await seedFor(3, constraintsOnly)).toBe(await seedFor(3, constraintsOnly));
	});

	it('draws a new seed when the number of gear sets changes, without stat constraints', async () => {
		expect(await seedFor(3)).not.toBe(await seedFor(6));
	});

	it('draws a new seed when the number of gear sets changes, with stat constraints', async () => {
		expect(await seedFor(3, constraintsOnly)).not.toBe(await seedFor(6, constraintsOnly));
	});

	it('draws a new seed when a stat constraint changes', async () => {
		const stricter = BulkSettings.clone(constraintsOnly);
		stricter.statConstraints[0].value = 175;
		expect(await seedFor(3, constraintsOnly)).not.toBe(await seedFor(3, stricter));
	});
});

describe('Sim.runBulkSim top results', () => {
	const makeBulkGear = () =>
		({
			withoutEnchanting: () => makeBulkGear(),
			asSpec: () => EquipmentSpec.create(),
			asArray: () => [],
		}) as unknown as Gear;

	const requestFor = async (overrides?: { topResults?: number }) => {
		const sim = makeSim();
		mocks.isWasm.mockResolvedValue(true);
		vi.spyOn(console, 'error').mockImplementation(() => {});
		vi.spyOn(sim.raid, 'getActivePlayers').mockReturnValue([{ getGear: makeBulkGear }] as any);

		const run = vi.mocked(runConcurrentBulkSim);
		run.mockClear();
		await sim.runBulkSim([makeBulkGear(), makeBulkGear()], () => {}, undefined, undefined, undefined, undefined, overrides).catch(() => {});
		return run.mock.calls[0]?.[0] as BulkSimRequest | undefined;
	};

	it.each([
		[undefined, 0, false],
		[12, 12, false],
		[0, 0, true],
	])('sends top results %s as %s, all results %s', async (topResults, sent, all) => {
		const request = await requestFor(topResults === undefined ? undefined : { topResults });
		expect(request?.topResults).toBe(sent);
		expect(request?.allResults).toBe(all);
	});
});
