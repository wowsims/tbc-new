import { Raid as RaidProto } from '@generated/proto/api';
import { APLRotation, APLRotation_Type } from '@generated/proto/apl';
import { ConsumesSpec } from '@generated/proto/common';
import type { Player } from '@sim/player/player';
import type { Sim } from '@sim/sim';
import { createSimStore, SimRunKind } from '@sim/state/sim_store';
import { makeIndividualSim, serveDatabase } from '@testing/sim/individual_sim';
import { staleTargetInputsFixture } from '@testing/sim/target_inputs';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { SimResultsManager } from './results_manager';

vi.mock('@sim/workers/worker_pool', async () => (await import('@testing/sim/worker_pool')).idleWorkerPool());

let sim: Sim;
let player: Player<any>;
let results: SimResultsManager;

// A run lands with the request the real sim builds, from inside the run as the sim's result event does.
const simulate = (duringRun: () => void = () => {}) =>
	sim.runs.start(SimRunKind.IndividualSim, async () => {
		const request = sim.makeRaidSimRequest();
		duringRun();
		results.setSimResult({ request } as never);
	});

const swap = () => {
	results.setReference();
	results.swapReference();
};

beforeAll(() => serveDatabase());

beforeEach(async () => {
	({ sim, player } = await makeIndividualSim({
		config: {
			autoRotation: () => APLRotation.create({ type: APLRotation_Type.TypeAPL, priorityList: [{ notes: 'generated' }] }),
			epStats: [],
			presets: { epWeights: [] },
		},
	}));
	results = new SimResultsManager(sim);
});

describe('swapReference', () => {
	it('puts back the settings of the run, without what its request adds', async () => {
		player.setAplRotation(APLRotation.create({ type: APLRotation_Type.TypeAuto }));
		const settings = player.toProto();
		await simulate();
		player.setConsumes(ConsumesSpec.create({ flaskId: 1 }));

		swap();
		expect(player.toProto()).toEqual(settings);
	});

	it('puts back the settings the run started from, not the ones it landed on', async () => {
		player.setReactionTime(100);
		await simulate(() => player.setReactionTime(200));

		swap();
		expect(player.getReactionTime()).toBe(100);
	});

	it('puts the settings of each run back as the runs are swapped back and forth', async () => {
		sim.encounter.setDuration(60);
		await simulate();
		results.setReference();
		sim.encounter.setDuration(120);
		await simulate();
		sim.encounter.setDuration(180);

		results.swapReference();
		expect(sim.encounter.getDuration()).toBe(60);
		results.swapReference();
		expect(sim.encounter.getDuration()).toBe(120);
		results.swapReference();
		expect(sim.encounter.getDuration()).toBe(60);
	});

	it("gives a reference boss saved with other inputs the preset's", () => {
		const fixture = staleTargetInputsFixture();
		const encounter = fixture.newEncounter();
		const raid = { fromProto: vi.fn(), toProto: () => RaidProto.create() };
		let encounterProto = fixture.staleEncounter();
		const live = { fromProto: encounter.fromProto.bind(encounter), toProto: () => encounterProto };
		const manager = new SimResultsManager({ store: createSimStore(), raid, encounter: live } as unknown as Sim);
		manager.setSimResult({} as never);
		manager.setReference();
		encounterProto = encounter.toProto();
		manager.setSimResult({} as never);

		manager.swapReference();

		fixture.expectRepaired(encounter);
	});
});
