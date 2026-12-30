import { Encounter as EncounterProto, InputType, PresetEncounter, PresetTarget, Stat, Target as TargetProto, TargetInput } from '@generated/proto/common';
import { staleTargetInputsFixture } from '@testing/sim/target_inputs';
import { describe, expect, it } from 'vitest';

import type { Sim } from '../sim';
import { createSimStore } from '../state/sim_store';
import { Encounter } from './encounter';

const makeEncounter = () => new Encounter({ store: createSimStore() } as unknown as Sim);

const presetEncounter = () =>
	PresetEncounter.create({
		path: 'raid/preset-boss',
		targets: [
			PresetTarget.create({
				path: 'preset-boss',
				target: TargetProto.create({
					id: 71543,
					name: 'Preset Boss',
					level: 93,
					swingSpeed: 2,
					targetInputs: [TargetInput.create({ label: 'Adds', inputType: InputType.Number, numberValue: 3 })],
				}),
			}),
		],
	});

describe('Encounter', () => {
	describe('applyPreset', () => {
		it('stores a copy of every preset target, down to the nested target inputs', () => {
			const preset = presetEncounter();
			const dbTarget = preset.targets[0].target!;
			const encounter = makeEncounter();

			encounter.applyPreset(preset);

			const stored = encounter.getTarget(0)!;
			expect(stored).not.toBe(dbTarget);
			expect(stored.targetInputs[0]).not.toBe(dbTarget.targetInputs[0]);
			expect(TargetProto.equals(stored, dbTarget)).toBe(true);
		});
	});

	describe('applyPresetTarget', () => {
		it('stores a copy of the preset target at the given index', () => {
			const preset = presetEncounter().targets[0];
			const dbTarget = preset.target!;
			const encounter = makeEncounter();

			encounter.applyPresetTarget(preset, 0);

			const stored = encounter.getTarget(0)!;
			expect(stored).not.toBe(dbTarget);
			expect(stored.targetInputs[0]).not.toBe(dbTarget.targetInputs[0]);
			expect(TargetProto.equals(stored, dbTarget)).toBe(true);
		});
	});

	it('leaves the database preset untouched when a writer edits the applied target in place', () => {
		const preset = presetEncounter();
		const dbTarget = preset.targets[0].target!;
		const encounter = makeEncounter();

		encounter.applyPreset(preset);
		const stored = encounter.getTarget(0)!;
		stored.level = 88;
		stored.targetInputs[0].numberValue = 9;

		expect(dbTarget.level).toBe(93);
		expect(dbTarget.targetInputs[0].numberValue).toBe(3);
	});

	it('modifyTarget leaves no hole in the stats of a target saved with none', () => {
		const encounter = makeEncounter();
		encounter.setTargets([TargetProto.create()]);

		encounter.modifyTarget(0, target => (target.stats[Stat.StatArmor] = 7685));

		expect(encounter.toProto().targets[0].stats[Stat.StatArmor]).toBe(7685);
		expect(() => EncounterProto.toJson(encounter.toProto())).not.toThrow();
	});

	// A boss saved when its preset had other inputs gets the preset's on every load, which all go through fromProto.
	describe('target inputs', () => {
		it("gives a boss saved with other inputs the preset's, at their defaults, on load", () => {
			const fixture = staleTargetInputsFixture();
			const encounter = fixture.newEncounter();
			const saved = fixture.staleEncounter();

			encounter.fromProto(saved);

			fixture.expectRepaired(encounter);
			expect(saved.targets[0].targetInputs.map(input => input.label)).toContain('Kill share %');
		});

		it('keeps the values of inputs whose labels match the preset', () => {
			const fixture = staleTargetInputsFixture();
			const encounter = fixture.newEncounter();
			const saved = fixture.staleEncounter();
			saved.targets[0].targetInputs.splice(1, 1);

			encounter.fromProto(saved);

			expect(encounter.primaryTarget.targetInputs.map(input => input.numberValue || input.boolValue)).toEqual([30, false]);
		});

		it('leaves the inputs alone before the database is in', () => {
			const fixture = staleTargetInputsFixture();
			const encounter = makeEncounter();

			encounter.fromProto(fixture.staleEncounter());

			expect(encounter.primaryTarget.targetInputs).toHaveLength(3);
		});

		it('gives asLoaded the inputs a load gives', () => {
			const fixture = staleTargetInputsFixture();
			const encounter = fixture.newEncounter();
			encounter.fromProto(fixture.staleEncounter());

			expect(EncounterProto.equals(Encounter.asLoaded(fixture.staleEncounter(), fixture.db), encounter.toProto())).toBe(true);
		});

		it('repairs a load from before the database was in once it is', () => {
			const fixture = staleTargetInputsFixture();
			const sim = { store: createSimStore(), db: null as unknown };
			const encounter = new Encounter(sim as unknown as Sim);
			encounter.fromProto(fixture.staleEncounter());

			sim.db = fixture.db;
			encounter.repairTargetInputs();

			fixture.expectRepaired(encounter);
		});

		it('copies the database preset inputs rather than aliasing them', () => {
			const fixture = staleTargetInputsFixture();
			const dbInputs = fixture.preset.target!.targetInputs;
			const encounter = fixture.newEncounter();

			encounter.fromProto(fixture.staleEncounter());

			const stored = encounter.primaryTarget.targetInputs;
			expect(stored[0]).not.toBe(dbInputs[0]);
			encounter.primaryTarget.targetInputs[0].numberValue = 9;
			expect(dbInputs[0].numberValue).toBe(10);
		});
	});
});
