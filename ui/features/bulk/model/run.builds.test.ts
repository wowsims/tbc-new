import { BulkSimRequest, BulkSimResult, DistributionMetrics } from '@generated/proto/api';
import { APLRotation } from '@generated/proto/apl';
import { Encounter as EncounterProto, EquipmentSpec, Spec, Target } from '@generated/proto/common';
import { BulkBuildBundle, BulkEncounterRef, BulkTalentRef, SavedTalents, UIDatabase } from '@generated/proto/ui';
import { Player, registerSpecConfig } from '@sim/player/player';
import { PlayerSpecs } from '@sim/player/specs';
import { bulkState, patchBulkState, seedBulkSettings } from '@sim/settings/bulk_settings';
import { Sim } from '@sim/sim';
import type { IndividualSimHost } from '@sim/sim_host';
import { runConcurrentBulkSim } from '@sim/wasm';
import { toastManager } from '@ui-kit/Toast';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { memoryEnv } from '../../../testing/sim/memory_env';
import { runBulkBatch } from './run';

vi.mock('@sim/workers/worker_pool', () => ({
	generateRequestId: () => 'test-request',
	WorkerPool: class {
		setNumWorkers() {}
		getNumWorkers = () => 1;
		isWasm = () => Promise.resolve(true);
		computeStats = () => new Promise(() => {});
		abortOnServer() {}
	},
}));

vi.mock('@sim/wasm', () => ({ runConcurrentBulkSim: vi.fn() }));
vi.mock('../../../tracking/utils', () => ({ trackEvent: () => {} }));

const COUNCIL = EncounterProto.create({ duration: 90, targets: [Target.create({ level: 73 })] });
const TALENTS_KEY = 'saved-talents';

beforeAll(() => {
	vi.stubGlobal('fetch', () => Promise.resolve({ json: () => Promise.resolve(UIDatabase.toJson(UIDatabase.create())) }));
	registerSpecConfig(Spec.SpecDpsWarrior, { autoRotation: () => APLRotation.create(), epStats: [], presets: { epWeights: [] } } as never);
});

const makeHost = async () => {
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
		reforger: null,
		individualConfig: { presets: { gear: [], talents: [], rotations: [], encounters: [{ name: 'Council', encounter: COUNCIL }], epWeights: [] } },
		getSavedGearStorageKey: () => 'saved-gear',
		getSavedTalentsStorageKey: () => TALENTS_KEY,
		getSavedRotationStorageKey: () => 'saved-rotations',
		getSavedSettingsStorageKey: () => 'saved-settings',
		getSavedEncounterStorageKey: () => 'saved-encounters',
	} as unknown as IndividualSimHost<any>;
	return { sim, player, host };
};

// Each request's baseline sims at the request's encounter length in DPS, so the rankings tell the encounters apart.
const answerEach = () => {
	const run = vi.mocked(runConcurrentBulkSim);
	run.mockReset();
	run.mockImplementation(async request =>
		BulkSimResult.create({
			baseline: { dpsMetrics: DistributionMetrics.create({ avg: request.baseRequest!.encounter!.duration * 10, stdev: 1 }) },
			stepMetrics: [{ iterations: 1000 }],
		}),
	);
	return () => run.mock.calls.map(([request]) => request as BulkSimRequest);
};

describe('a Builds batch', () => {
	it('runs every bundle group in every ticked encounter, without the Gear-mode candidates, gem pre-pass or stat constraints', async () => {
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
		for (const request of sent()) {
			expect(request.reforgeRequest).toBeUndefined();
			expect(request.bulkSettings).toBeUndefined();
			expect(request.candidates).toEqual([]);
		}
		const results = bulkState(player).buildsResults!;
		expect(results.map(entry => [entry.isCurrent, entry.name, entry.duration])).toEqual([
			[true, '', 180],
			[false, 'Council', 90],
		]);
		expect(results.map(entry => entry.results.originalGearResults.dpsMetrics.avg)).toEqual([1800, 900]);
		expect(bulkState(player).gearResults).toBeNull();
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
		expect(bulkState(player)).toMatchObject({ isRunning: false, buildsStarted: false, buildsResults: null });
	});

	it('keeps the encounters that finished when a later one fails', async () => {
		const { player, host } = await makeHost();
		patchBulkState(player, { mode: 'builds', encounters: [BulkEncounterRef.create(), BulkEncounterRef.create({ name: 'Council', preset: true })] });
		answerEach();
		vi.mocked(runConcurrentBulkSim).mockImplementation(async request => {
			if (request.baseRequest!.encounter!.duration === 90) throw new Error('lost');
			return BulkSimResult.create({ baseline: { dpsMetrics: DistributionMetrics.create({ avg: 1800, stdev: 1 }) }, stepMetrics: [{ iterations: 1000 }] });
		});
		vi.spyOn(console, 'error').mockImplementation(() => {});

		await runBulkBatch(host);

		expect(bulkState(player).buildsResults!.map(entry => entry.duration)).toEqual([180]);
		expect(bulkState(player).isRunning).toBe(false);
	});
});
