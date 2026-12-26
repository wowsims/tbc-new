import { MobType, Target } from '@generated/proto/common';
import { Encounter } from '@sim/raid/encounter';
import type { Sim } from '@sim/sim';
import { createSimStore } from '@sim/state/sim_store';
import { describe, expect, it } from 'vitest';

import { setCondition } from './conditions';

describe('setCondition', () => {
	it('sets and clears a mob type on every target', () => {
		const encounter = new Encounter({ store: createSimStore() } as unknown as Sim);
		encounter.setTargets([Target.create({ mobType: MobType.MobTypeHumanoid }), Target.create({ mobType: MobType.MobTypeBeast })]);
		const before = encounter.getTargets();
		const mobTypes = () => encounter.getTargets().map(target => target.mobType);

		setCondition(encounter, { kind: 'mobType', value: MobType.MobTypeUndead }, true);
		expect(mobTypes()).toEqual([MobType.MobTypeUndead, MobType.MobTypeUndead]);
		// The stored targets are replaced, not written to.
		expect(before.map(target => target.mobType)).toEqual([MobType.MobTypeHumanoid, MobType.MobTypeBeast]);

		setCondition(encounter, { kind: 'mobType', value: MobType.MobTypeUndead }, false);
		expect(mobTypes()).toEqual([MobType.MobTypeUnknown, MobType.MobTypeUnknown]);
	});
});
