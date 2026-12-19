import { MobType, Target } from '@generated/proto/common';
import { Encounter } from '@sim/raid/encounter';
import type { Sim } from '@sim/sim';
import { createSimStore } from '@sim/state/sim_store';
import { describe, expect, it } from 'vitest';

import { setTargetsMobType } from './conditions';

describe('setTargetsMobType', () => {
	it('sets and clears a mob type on every target', () => {
		const encounter = new Encounter({ store: createSimStore() } as unknown as Sim);
		encounter.setTargets([Target.create({ mobType: MobType.MobTypeHumanoid }), Target.create({ mobType: MobType.MobTypeBeast })]);
		const before = encounter.getTargets();
		const mobTypes = () => encounter.getTargets().map(target => target.mobType);

		setTargetsMobType(encounter, MobType.MobTypeUndead);
		expect(mobTypes()).toEqual([MobType.MobTypeUndead, MobType.MobTypeUndead]);
		// The stored targets are replaced, not written to.
		expect(before.map(target => target.mobType)).toEqual([MobType.MobTypeHumanoid, MobType.MobTypeBeast]);

		setTargetsMobType(encounter, MobType.MobTypeUnknown);
		expect(mobTypes()).toEqual([MobType.MobTypeUnknown, MobType.MobTypeUnknown]);
	});
});
