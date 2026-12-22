import { Raid as RaidProto } from '@generated/proto/api';
import type { Encounter as EncounterProto } from '@generated/proto/common';
import type { SimResult } from '@sim/proto/sim_result';
import type { Sim } from '@sim/sim';
import { createSimStore } from '@sim/state/sim_store';
import { staleTargetInputsFixture } from '@testing/sim/target_inputs';
import { describe, it, vi } from 'vitest';

import { SimResultsManager } from './results_manager';

const simResult = (encounter: EncounterProto) => ({ request: { raid: RaidProto.create(), encounter } }) as unknown as SimResult;

describe('SimResultsManager', () => {
	it("gives a reference boss saved with other inputs the preset's when the reference is swapped in", () => {
		const fixture = staleTargetInputsFixture();
		const encounter = fixture.newEncounter();
		const sim = { store: createSimStore(), raid: { fromProto: vi.fn(), toProto: () => RaidProto.create() }, encounter } as unknown as Sim;
		const manager = new SimResultsManager(sim);
		manager.setSimResult(simResult(fixture.staleEncounter()));
		manager.setReference();
		manager.setSimResult(simResult(encounter.toProto()));

		manager.swapReference();

		fixture.expectRepaired(encounter);
	});
});
