import { Encounter as EncounterProto, InputType, PresetTarget, Target as TargetProto, TargetInput } from '@generated/proto/common';
import type { Database } from '@sim/proto/database';
import { Encounter } from '@sim/raid/encounter';
import type { Sim } from '@sim/sim';
import { createSimStore, type SimStore } from '@sim/state/sim_store';
import { expect } from 'vitest';

const STALE_INPUTS_BOSS_ID = 99999;

const bossInputs = (respawn: number, killShare: boolean, applyDebuffs: boolean): Array<TargetInput> => [
	TargetInput.create({ label: 'Add(s) respawn Time', inputType: InputType.Number, numberValue: respawn }),
	...(killShare ? [TargetInput.create({ label: 'Kill share %', inputType: InputType.Number, numberValue: 20 })] : []),
	TargetInput.create({ label: 'Apply debuffs to adds', inputType: InputType.Bool, boolValue: applyDebuffs }),
];

/**
 * A boss whose preset's inputs are the current ones, and an encounter saved when a Kill share % input stood ahead of
 * them, so its input labels do not match the preset's. `newEncounter` builds a real Encounter on a sim whose database
 * knows the preset; `expectRepaired` checks that a load gave the boss the preset's inputs at their defaults.
 */
export const staleTargetInputsFixture = () => {
	const preset = PresetTarget.create({
		path: 'Default/Dynamic Boss',
		target: TargetProto.create({ id: STALE_INPUTS_BOSS_ID, name: 'Dynamic Boss', targetInputs: bossInputs(10, false, true) }),
	});
	const db = { getAllPresetTargets: () => [preset] } as unknown as Database;
	return {
		preset,
		db,
		staleEncounter: () =>
			EncounterProto.create({
				duration: 180,
				targets: [TargetProto.create({ id: STALE_INPUTS_BOSS_ID, name: 'Dynamic Boss', targetInputs: bossInputs(30, true, false) })],
			}),
		newEncounter: (store: SimStore = createSimStore()) => new Encounter({ store, db } as unknown as Sim),
		expectRepaired: (encounter: Encounter) => expect(encounter.primaryTarget.targetInputs).toEqual(preset.target!.targetInputs),
	};
};
