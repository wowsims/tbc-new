import { HealingModel, Spec } from '@generated/proto/common';
import { SHARED_SAVED_ENCOUNTER_STORAGE_KEY } from '@sim/state/persistence';
import liveStorage from '@testing/fixtures/live_saved_storage.json';
import { makeIndividualSim, serveDatabase } from '@testing/sim/individual_sim';
import { savedDataEntries } from '@ui-kit/hooks/useSavedData';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { encounterData, isActiveEncounter, loadEntry } from '../components/SavedEncounter/utils';
import { savedEncounterCodec } from './useSavedEncounter';

vi.mock('@sim/workers/worker_pool', async () => (await import('@testing/sim/worker_pool')).idleWorkerPool());

beforeAll(() => serveDatabase());

describe('savedEncounterCodec', () => {
	it('loads an encounter saved with the dropped execute bands', () => {
		const saved = savedEncounterCodec.fromJson({
			encounter: { duration: 200, executeProportion20: 0.2, executeProportion25: 0.25, executeProportion45: 0.45, executeProportion90: 0.9 },
		});

		expect(saved.encounter?.duration).toBe(200);
		expect(saved.encounter?.executeProportion20).toBe(0.2);
	});

	it('loads an encounter the live site saved, which holds no healing model', async () => {
		const { player, host } = await makeIndividualSim({ spec: Spec.SpecProtectionWarrior });
		const healing = HealingModel.create({ hps: 900, cadenceSeconds: 1 });
		player.setHealingModel(healing);
		const [{ name, data, json }] = savedDataEntries(liveStorage[SHARED_SAVED_ENCOUNTER_STORAGE_KEY], savedEncounterCodec);

		loadEntry({ name, data, json }, host);

		expect(name).toBe('Four minutes');
		expect(host.sim.encounter.toProto()).toMatchObject({ duration: 240, durationVariation: 5, executeProportion20: 0.2, executeProportion35: 0.35 });
		expect(host.sim.encounter.primaryTarget).toMatchObject({ level: 73, minBaseDamage: 15113, swingSpeed: 2 });
		expect(player.getHealingModel()).toEqual(healing);
		expect(isActiveEncounter(data, encounterData(host.sim.encounter, host))).toBe(true);
	});
});
