import { Spec } from '@generated/proto/common';
import { ProtectionWarrior_Options, WarriorOptions, WarriorStance } from '@generated/proto/warrior';
import { describe, expect, it } from 'vitest';

import { specTypeFunctions } from '../proto/spec_functions';
import { Player } from './player';

const OWN = WarriorOptions.create({ defaultStance: WarriorStance.WarriorStanceDefensive, queueDelay: 250 });

// Saved, shared and imported settings reach the player through setSpecOptions. One whose spec options
// carry no class options (`"options": {}`) left them undefined: the class inputs read their fields and
// threw, and the sim's spec constructor dereferenced nil.
describe('Player.setSpecOptions', () => {
	const setup = () => {
		let stored = ProtectionWarrior_Options.create({ classOptions: OWN });
		const player = {
			specTypeFunctions: specTypeFunctions[Spec.SpecProtectionWarrior],
			slice: () => ({ specOptions: stored }),
			getSpecOptions: () => stored,
			getClassOptions: () => stored.classOptions,
			patch: (_field: string, specOptions: ProtectionWarrior_Options) => {
				stored = specOptions;
			},
		} as unknown as Player<Spec.SpecProtectionWarrior>;
		const set = (specOptions: ProtectionWarrior_Options) => Player.prototype.setSpecOptions.call(player, specOptions);
		return { set, stored: () => stored };
	};

	it('keeps the class options when the spec options carry none, and leaves the caller its object', () => {
		const { set, stored } = setup();
		const loaded = ProtectionWarrior_Options.create();

		set(loaded);

		expect(stored().classOptions).toEqual(OWN);
		expect(loaded.classOptions).toBeUndefined();
	});

	it('takes the class options the spec options carry', () => {
		const { set, stored } = setup();
		const loaded = WarriorOptions.create({ defaultStance: WarriorStance.WarriorStanceBattle });

		set(ProtectionWarrior_Options.create({ classOptions: loaded }));

		expect(stored().classOptions).toEqual(loaded);
	});
});
