import {
	BulkGearCandidate,
	BulkSettings,
	BulkSimRequest,
	BulkSimResult,
	BulkStatConstraint,
	BulkStatConstraintOp,
	DistributionMetrics,
	ReforgeSettings,
} from '@generated/proto/api';
import { APLRotation } from '@generated/proto/apl';
import { Encounter as EncounterProto, EquipmentSpec, HealingModel, Spec, Stat, Target } from '@generated/proto/common';
import { BulkBuildBundle, BulkEncounterRef, BulkTalentRef, SavedEncounter, SavedTalents, UIDatabase } from '@generated/proto/ui';
import { getBulkSimReforgeCacheData } from '@sim/bulk/reforge_cache';
import { Player, registerSpecConfig } from '@sim/player/player';
import { PlayerSpecs } from '@sim/player/specs';
import type { Gear } from '@sim/proto/gear';
import { Stats } from '@sim/proto/stats';
import { bulkState, patchBulkState, seedBulkSettings } from '@sim/settings/bulk_settings';
import { Sim } from '@sim/sim';
import type { IndividualSimHost } from '@sim/sim_host';
import { runConcurrentBulkSim } from '@sim/wasm';
import { memoryEnv } from '@testing/sim/memory_env';
import { toastManager } from '@ui-kit/Toast';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { runBulkBatch } from './run';

// The browser's worker pool, or with `native` a native server's, which runs a batch in one call.
const server = vi.hoisted(() => ({ native: false, bulkSimAsync: vi.fn() }));
vi.mock('@sim/workers/worker_pool', () => ({
	generateRequestId: () => 'test-request',
	WorkerPool: class {
		setNumWorkers() {}
		getNumWorkers = () => 1;
		isWasm = () => Promise.resolve(!server.native);
		bulkSimAsync = server.bulkSimAsync;
		computeStats = () => new Promise(() => {});
		abortOnServer() {}
	},
}));

vi.mock('@sim/wasm', () => ({ runConcurrentBulkSim: vi.fn() }));
// The gem cache restores nothing: every gear set goes to the gem pre-pass.
vi.mock('@sim/bulk/reforge_cache', async importOriginal => ({
	...(await importOriginal<typeof import('@sim/bulk/reforge_cache')>()),
	getBulkSimReforgeCacheData: vi.fn(async ({ gearSets }: { gearSets: Gear[] }) => ({
		cache: { setGearMany: async () => {} },
		candidates: gearSets.map((gear, index) => BulkGearCandidate.create({ index, gear: gear.asSpec() })),
		optimizedCandidates: [],
		cachedOptimizedGearSets: [],
		cacheKeysByCandidateIndex: new Map(),
	})),
}));
vi.mock('../../../../tracking/utils', () => ({ trackEvent: () => {}, trackSimOutcome: () => {} }));

const COUNCIL = EncounterProto.create({ duration: 90, targets: [Target.create({ level: 73 })] });
const TALENTS_KEY = 'saved-talents';

beforeAll(() => {
	vi.stubGlobal('fetch', () => Promise.resolve({ json: () => Promise.resolve(UIDatabase.toJson(UIDatabase.create())) }));
	registerSpecConfig(Spec.SpecDpsWarrior, { autoRotation: () => APLRotation.create(), epStats: [], presets: { epWeights: [] } } as never);
});

const makeHost = async ({ gems = false } = {}) => {
	const sim = new Sim({ env: memoryEnv(), storedItems: EquipmentSpec.create() });
	await sim.waitForInit();
	const player = new Player(PlayerSpecs.fromProto(Spec.SpecDpsWarrior), sim);
	sim.raid.setPlayer(0, player);
	sim.encounter.fromProto(EncounterProto.create({ duration: 180, targets: [Target.create({ level: 73 })] }));
	sim.setShowPowerTools(true);
	seedBulkSettings(player);
	sim.env.storage.setItem(TALENTS_KEY, JSON.stringify({ Arms: SavedTalents.toJson(SavedTalents.create({ talentsString: '303050013' })) }));
	const host = {
		sim,
		player,
		reforger: gems
			? {
					getReforgeOptimizeConfig: (gear: Gear) => ({
						gear,
						preCapEPWeights: new Stats(),
						undershootCaps: new Stats(),
						settings: ReforgeSettings.create(),
						softCaps: [],
					}),
				}
			: null,
		individualConfig: { presets: { gear: [], talents: [], rotations: [], encounters: [{ name: 'Council', encounter: COUNCIL }], epWeights: [] } },
		getSavedGearStorageKey: () => 'saved-gear',
		getSavedTalentsStorageKey: () => TALENTS_KEY,
		getSavedRotationStorageKey: () => 'saved-rotations',
		getSavedSettingsStorageKey: () => 'saved-settings',
		getSavedEncounterStorageKey: () => 'saved-encounters',
	} as unknown as IndividualSimHost<any>;
	return { sim, player, host };
};

// The baseline as the sim returns it: the sent one, or a Builds request's first candidate.
const baselineOf = (request: BulkSimRequest, avg: number) => ({
	candidateIndex: request.baselineFromCandidates ? 0 : -1,
	gear: request.baselineFromCandidates ? request.candidates[0].gear : request.baseRequest!.raid!.parties[0].players[0].equipment,
	dpsMetrics: DistributionMetrics.create({ avg, stdev: 1 }),
});

// Each request's baseline sims at the request's encounter length in DPS, so the rankings tell the encounters apart.
const answerEach = () => {
	const run = vi.mocked(runConcurrentBulkSim);
	run.mockReset();
	run.mockImplementation(async request =>
		BulkSimResult.create({ baseline: baselineOf(request, request.baseRequest!.encounter!.duration * 10), stepMetrics: [{ iterations: 1000 }] }),
	);
	return () => run.mock.calls.map(([request]) => request as BulkSimRequest);
};

const HIT_FLOOR = BulkStatConstraint.create({
	unitStat: { oneofKind: 'stat', stat: Stat.StatMeleeHitRating },
	op: BulkStatConstraintOp.BulkStatConstraintOpGreaterThanOrEqual,
	value: 100,
});

describe('a Builds batch', () => {
	it('runs every bundle group in every ticked encounter, each bundle’s gear set among its candidates', async () => {
		const { player, host } = await makeHost();
		patchBulkState(player, {
			mode: 'builds',
			bundles: [BulkBuildBundle.create({ talents: BulkTalentRef.create({ name: 'Arms' }), checked: true })],
			encounters: [BulkEncounterRef.create(), BulkEncounterRef.create({ name: 'Council', preset: true })],
		});
		const sent = answerEach();

		await runBulkBatch(host);

		// The Current bundle and Arms under the current encounter, then under Council.
		expect(sent().map(request => [request.baseRequest!.encounter!.duration, request.baseRequest!.raid!.parties[0].players[0].talentsString])).toEqual([
			[180, ''],
			[180, '303050013'],
			[90, ''],
			[90, '303050013'],
		]);
		// Without the gem optimizer and constraints: the Current bundle keeps the live gear as its baseline and sends no
		// candidate, Arms sends its gear set as the candidate its baseline is taken from.
		expect(sent().map(request => [request.candidates.length, request.baselineFromCandidates])).toEqual([
			[0, false],
			[1, true],
			[0, false],
			[1, true],
		]);
		for (const request of sent()) {
			expect(request.reforgeRequest).toBeUndefined();
			expect(request.bulkSettings).toBeUndefined();
		}
		const results = bulkState(player).buildsResults!;
		expect(results.map(entry => [entry.isCurrent, entry.name, entry.duration])).toEqual([
			[true, '', 180],
			[false, 'Council', 90],
		]);
		expect(results.map(entry => entry.results.originalGearResults.dpsMetrics.avg)).toEqual([1800, 900]);
		expect(bulkState(player).gearResults).toBeNull();
	});

	it('sims a tank with the healing model a preset or saved encounter holds, and any other spec with its own', async () => {
		const live = HealingModel.create({ hps: 550, cadenceSeconds: 1 });
		const preset = HealingModel.create({ hps: 900, cadenceSeconds: 1 });
		const saved = HealingModel.create({ hps: 1200, cadenceSeconds: 2 });
		const run = async (tank: boolean) => {
			const { sim, player, host } = await makeHost();
			if (tank) vi.spyOn(player, 'getPlayerSpec').mockReturnValue(PlayerSpecs.ProtectionWarrior as never);
			player.setHealingModel(live);
			host.individualConfig.presets.encounters = [{ name: 'Council', encounter: COUNCIL, healingModel: preset }];
			const mine = SavedEncounter.create({ encounter: { ...COUNCIL, duration: 240 }, healingModel: saved });
			sim.env.storage.setItem('saved-encounters', JSON.stringify({ Mine: SavedEncounter.toJson(mine) }));
			patchBulkState(player, {
				mode: 'builds',
				encounters: [BulkEncounterRef.create(), BulkEncounterRef.create({ name: 'Council', preset: true }), BulkEncounterRef.create({ name: 'Mine' })],
			});
			const sent = answerEach();
			await runBulkBatch(host);
			return sent().map(request => [request.baseRequest!.encounter!.duration, request.baseRequest!.raid!.parties[0].players[0].healingModel!.hps]);
		};

		expect(await run(true)).toEqual([
			[180, 550],
			[90, 900],
			[240, 1200],
		]);
		expect(await run(false)).toEqual([
			[180, 550],
			[90, 550],
			[240, 550],
		]);
	});

	it('runs a tank’s preset once when it equals the current encounter in its targets and its healing model', async () => {
		const healingModel = HealingModel.create({ hps: 900, cadenceSeconds: 1 });
		const run = async (live: HealingModel) => {
			const { sim, player, host } = await makeHost();
			vi.spyOn(player, 'getPlayerSpec').mockReturnValue(PlayerSpecs.ProtectionWarrior as never);
			player.setHealingModel(live);
			host.individualConfig.presets.encounters = [{ name: 'Same', encounter: sim.encounter.toProto(), healingModel }];
			patchBulkState(player, { mode: 'builds', encounters: [BulkEncounterRef.create(), BulkEncounterRef.create({ name: 'Same', preset: true })] });
			const sent = answerEach();
			await runBulkBatch(host);
			return sent().map(request => request.baseRequest!.raid!.parties[0].players[0].healingModel!.hps);
		};

		expect(await run(healingModel)).toEqual([900]);
		expect(await run(HealingModel.create({ hps: 550, cadenceSeconds: 1 }))).toEqual([550, 900]);
	});

	it('runs in Gear mode with power tools off, whatever mode is stored', async () => {
		const { sim, player, host } = await makeHost();
		sim.setShowPowerTools(false);
		patchBulkState(player, { mode: 'builds', encounters: [BulkEncounterRef.create(), BulkEncounterRef.create({ name: 'Council', preset: true })] });
		vi.spyOn(sim, 'getBulkCombinationCount').mockResolvedValue({ rawCombinations: 1, combinations: 1, iterations: 0 } as never);
		vi.spyOn(sim, 'getBulkCandidates').mockResolvedValue({ candidates: [], combinations: 0 } as never);
		const sent = answerEach();

		await runBulkBatch(host);

		expect(sent().map(request => request.baseRequest!.encounter!.duration)).toEqual([180]);
		expect(bulkState(player).gearResults).toHaveLength(1);
		expect(bulkState(player).buildsResults).toBeNull();
	});

	it('shows the error of a plan that throws and starts nothing', async () => {
		const { player, host } = await makeHost();
		patchBulkState(player, { mode: 'builds', bundles: [BulkBuildBundle.create({ talents: BulkTalentRef.create({ name: 'Arms' }), checked: true })] });
		vi.spyOn(player, 'getResolvedAplRotationForBuild').mockImplementation(() => {
			throw new Error('No slots left');
		});
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const toast = vi.spyOn(toastManager, 'add');
		const sent = answerEach();

		await expect(runBulkBatch(host)).resolves.toBeUndefined();

		expect(toast).toHaveBeenCalledWith({ variant: 'error', body: 'No slots left' });
		expect(sent()).toEqual([]);
		expect(bulkState(player)).toMatchObject({ isRunning: false, buildsResults: null });
	});

	it('keeps the encounters that finished when a later one fails', async () => {
		const { player, host } = await makeHost();
		patchBulkState(player, { mode: 'builds', encounters: [BulkEncounterRef.create(), BulkEncounterRef.create({ name: 'Council', preset: true })] });
		answerEach();
		vi.mocked(runConcurrentBulkSim).mockImplementation(async request => {
			if (request.baseRequest!.encounter!.duration === 90) throw new Error('lost');
			return BulkSimResult.create({ baseline: baselineOf(request, 1800), stepMetrics: [{ iterations: 1000 }] });
		});
		vi.spyOn(console, 'error').mockImplementation(() => {});

		await runBulkBatch(host);

		expect(bulkState(player).buildsResults!.map(entry => entry.duration)).toEqual([180]);
		expect(bulkState(player).isRunning).toBe(false);
	});
	it('runs the gem pre-pass and the stat constraints on every bundle, each keyed and solved under its own talents', async () => {
		const { player, host } = await makeHost({ gems: true });
		patchBulkState(player, {
			mode: 'builds',
			bundles: [BulkBuildBundle.create({ talents: BulkTalentRef.create({ name: 'Arms' }), checked: true })],
			statConstraints: [HIT_FLOOR],
		});
		const cacheData = vi.mocked(getBulkSimReforgeCacheData);
		cacheData.mockClear();
		const sent = answerEach();

		await runBulkBatch(host);

		// The Current bundle sends the live gear again for the gem pre-pass to regem; Arms sends its gear set.
		expect(
			sent().map(request => [request.baseRequest!.raid!.parties[0].players[0].talentsString, request.candidates.length, request.baselineFromCandidates]),
		).toEqual([
			['', 1, false],
			['303050013', 1, true],
		]);
		for (const request of sent()) {
			expect(request.reforgeRequest?.statConstraints).toEqual([HIT_FLOOR]);
			expect(request.bulkSettings).toEqual(expect.objectContaining({ statConstraints: [HIT_FLOOR], items: [] }));
		}
		// Each request's gem cache is keyed by its own talents.
		expect(cacheData.mock.calls.map(([context]) => context.build?.talentsString)).toEqual(['', '303050013']);
	});

	it('sums the bundles the stat constraints skipped, and ranks nothing where every bundle failed', async () => {
		const { player, host } = await makeHost();
		patchBulkState(player, {
			mode: 'builds',
			currentBundleChecked: false,
			bundles: [BulkBuildBundle.create({ talents: BulkTalentRef.create({ name: 'Arms' }), checked: true })],
			encounters: [BulkEncounterRef.create(), BulkEncounterRef.create({ name: 'Council', preset: true })],
			statConstraints: [HIT_FLOOR],
		});
		const run = vi.mocked(runConcurrentBulkSim);
		run.mockReset();
		// The Arms gear set meets the floor in the current encounter alone.
		run.mockImplementation(async request =>
			request.baseRequest!.encounter!.duration === 90
				? BulkSimResult.create({ checkedByConstraints: 1, skippedByConstraints: 1 })
				: BulkSimResult.create({ baseline: baselineOf(request, 1800), stepMetrics: [{ iterations: 1000 }], checkedByConstraints: 1 }),
		);
		const toast = vi.spyOn(toastManager, 'add');

		await runBulkBatch(host);

		const results = bulkState(player).buildsResults!;
		expect(results.map(entry => [entry.duration, entry.results.skippedByConstraints, entry.results.checkedByConstraints])).toEqual([[180, 0, 1]]);
		expect(toast).toHaveBeenCalledWith(expect.objectContaining({ variant: 'warning' }));
	});
	it('on a native server sends each bundle’s gear sets with the stat constraints alone, and generates no candidate', async () => {
		server.native = true;
		try {
			const { sim, player, host } = await makeHost({ gems: true });
			patchBulkState(player, {
				mode: 'builds',
				bundles: [BulkBuildBundle.create({ talents: BulkTalentRef.create({ name: 'Arms' }), checked: true })],
				statConstraints: [HIT_FLOOR],
			});
			const generate = vi.spyOn(sim, 'getBulkCandidates');
			server.bulkSimAsync
				.mockReset()
				.mockImplementation(async (request: BulkSimRequest) =>
					BulkSimResult.create({ baseline: baselineOf(request, 1800), stepMetrics: [{ iterations: 1000 }] }),
				);

			await runBulkBatch(host);

			expect(generate).not.toHaveBeenCalled();
			const sent = server.bulkSimAsync.mock.calls.map(([request]) => request as BulkSimRequest);
			expect(sent.map(request => [request.candidates.length, request.baselineFromCandidates])).toEqual([
				[1, false],
				[1, true],
			]);
			for (const request of sent) expect(request.bulkSettings).toEqual(BulkSettings.create({ statConstraints: [HIT_FLOOR] }));
			expect(bulkState(player).buildsResults).toHaveLength(1);
		} finally {
			server.native = false;
		}
	});
});
