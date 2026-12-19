import { Class, Encounter, Spec, Target } from '@generated/proto/common';
import { SavedEncounter, SavedTalents } from '@generated/proto/ui';
import { describe, expect, it } from 'vitest';

import { SAVED_DATA_TYPE_RULES, specFromName, specFullName } from './saved_data_types';

describe('the talents check', () => {
	const WARRIOR = { player: { getClass: () => Class.ClassWarrior } } as never;
	const check = (talentsString: string) => SAVED_DATA_TYPE_RULES.talents.check!(SavedTalents.create({ talentsString }), WARRIOR);

	// The DPS and Protection presets, and shapes a talents string takes once its zeroes are trimmed.
	it.each(['', '3400502130201-05050005505012050115', '35000301302-03-0055511033001101501351', '-0505', '3--2'])('takes %s', talentsString => {
		expect(() => check(talentsString)).not.toThrow();
	});

	it.each([
		['a fourth tree, which panics the sim', '1-1-1-1'],
		['a tree with more digits than talents', '1'.repeat(30)],
		['a rank above the talent’s maximum', '9'],
		['a formula', '=HYPERLINK("x")'],
		['a sign', '+1'],
		['a letter', '12a'],
		['a space', '1 1'],
	])('refuses %s', (_, talentsString) => {
		expect(() => check(talentsString)).toThrow();
	});
});

describe('the encounter check', () => {
	const check = (encounter?: Encounter) => SAVED_DATA_TYPE_RULES.encounter.check!(SavedEncounter.create({ encounter }), {} as never);

	it('refuses an entry with no encounter, and one with no target, on which the picker throws', () => {
		expect(() => check()).toThrow();
		expect(() => check(Encounter.create())).toThrow();
	});

	it('takes an encounter with a target', () => {
		expect(() => check(Encounter.create({ targets: [Target.create()] }))).not.toThrow();
	});
});

describe('specFromName', () => {
	it.each(['constructor', '__proto__', 'toString', '1', 'SpecUnknown', 'SpecNope'])('takes %s for no spec', name => {
		expect(specFromName(name)).toBeUndefined();
	});
});

describe('specFullName', () => {
	it('leaves no space where a one-spec class has an empty spec name', () => {
		expect(specFullName(Spec.SpecMage)).not.toMatch(/^\s/);
	});
});
