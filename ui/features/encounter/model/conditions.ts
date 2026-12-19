import { type MobType, Target as TargetProto } from '@generated/proto/common';
import type { Encounter } from '@sim/raid/encounter';

/** Sets every target of the encounter to the mob type, in one change. */
export const setTargetsMobType = (encounter: Encounter, mobType: MobType) =>
	encounter.setTargets(
		encounter.getTargets().map(target => {
			const clone = TargetProto.clone(target);
			clone.mobType = mobType;
			return clone;
		}),
	);
