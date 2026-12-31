import { Encounter as EncounterProto, PresetEncounter, PresetTarget, Target as TargetProto } from '@generated/proto/common';
import { expect, it } from 'vitest';

import { presetPreview } from './preset_preview';

it("takes the preset's targets on the current fight's length and execute phases, and changes neither", () => {
	const current = () =>
		EncounterProto.create({
			duration: 240,
			durationVariation: 10,
			executeProportion20: 0.25,
			executeProportion35: 0.4,
			targets: [TargetProto.create({ id: 1, name: 'Current Target' })],
		});
	const preset = () =>
		PresetEncounter.create({
			path: 'raid/preset',
			targets: [
				PresetTarget.create({ path: 'boss', target: TargetProto.create({ id: 2, name: 'Boss', level: 73 }) }),
				PresetTarget.create({ path: 'add', target: TargetProto.create({ id: 3, name: 'Add', level: 72 }) }),
			],
		});
	const encounter = current();
	const source = preset();
	const { targets, ...fight } = presetPreview(encounter, source);

	expect(targets.map(target => target.name)).toEqual(['Boss', 'Add']);
	expect(fight).toMatchObject({ duration: 240, durationVariation: 10, executeProportion20: 0.25, executeProportion35: 0.4 });
	expect(EncounterProto.equals(encounter, current())).toBe(true);
	expect(PresetEncounter.equals(source, preset())).toBe(true);
});
