import type { VersusCondition } from '@features/gear/model/versus_state';
import { MobType, Target as TargetProto } from '@generated/proto/common';
import type { Encounter } from '@sim/raid/encounter';

export const modifyTargets = (encounter: Encounter, modify: (target: TargetProto) => void) =>
	encounter.setTargets(
		encounter.getTargets().map(target => {
			const clone = TargetProto.clone(target);
			modify(clone);
			return clone;
		}),
	);

/** Puts every target of the encounter in or out of the condition. */
export const setCondition = (encounter: Encounter, { value }: VersusCondition, active: boolean) =>
	modifyTargets(encounter, target => {
		target.mobType = active ? value : MobType.MobTypeUnknown;
	});
