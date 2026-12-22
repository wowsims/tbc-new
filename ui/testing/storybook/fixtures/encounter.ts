import { InputType, Target as TargetProto, TargetInput } from '@generated/proto/common';
import type { Encounter } from '@sim/raid/encounter';
import { createSimStore, patchSlice } from '@sim/state/sim_store';

/**
 * The `Encounter` members the target pickers read, on a real store: a write patches the
 * `encounter` slice, so the pickers subscribed to `encounter.targets` re-read and a story stays
 * editable. No preset targets, so the NPC and AI menus offer only their custom entries.
 */
export const makeStoryEncounter = (targets: Array<TargetProto>, { threat = true }: { threat?: boolean } = {}): Encounter => {
	const store = createSimStore();
	patchSlice(store, 'encounter', { targets });
	patchSlice(store, 'ui', { showThreatMetrics: threat });
	const read = () => store.getState().encounter.targets;
	const encounter = {
		sim: {
			store,
			db: { getAllPresetTargets: () => [] },
			raid: { getPlayer: () => null },
			getShowDamageMetrics: () => true,
			getShowHealingMetrics: () => false,
			getShowThreatMetrics: () => store.getState().ui.showThreatMetrics,
		},
		getTargets: read,
		getTarget: (index: number) => read()[index],
		setTargets: (next: Array<TargetProto>) => patchSlice(store, 'encounter', { targets: next }),
		modifyTarget: (index: number, apply: (target: TargetProto) => void) => {
			const draft = TargetProto.clone(read()[index]);
			apply(draft);
			patchSlice(store, 'encounter', { targets: read().map((target, at) => (at === index ? draft : target)) });
		},
		applyPresetTarget: () => {},
	};
	return encounter as unknown as Encounter;
};

/** The Dynamic Boss preset's inputs: four add fields, the debuff checkbox and the two fields it shows. */
export const makeDynamicBossTarget = ({ applyDebuffs = true }: { applyDebuffs?: boolean } = {}): TargetProto =>
	TargetProto.create({
		targetInputs: [
			TargetInput.create({ label: 'Add(s) respawn Time', inputType: InputType.Number, numberValue: 10 }),
			TargetInput.create({ label: 'Add(s) lifetime', inputType: InputType.Number, numberValue: 20 }),
			TargetInput.create({ label: 'Add(s) spawn delay', inputType: InputType.Number, numberValue: 10 }),
			TargetInput.create({ label: 'Kill share %', inputType: InputType.Number, numberValue: 20 }),
			TargetInput.create({ label: 'Apply debuffs to adds', inputType: InputType.Bool, boolValue: applyDebuffs }),
			TargetInput.create({ label: 'Debuff delay', inputType: InputType.Number, shownBy: 'Apply debuffs to adds' }),
			TargetInput.create({ label: 'Debuff jitter', inputType: InputType.Number, shownBy: 'Apply debuffs to adds' }),
		],
	});
