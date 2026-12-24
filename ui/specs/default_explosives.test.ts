import { type ConsumesSpec, Profession } from '@generated/proto/common';
import { expect, it } from 'vitest';

interface Presets {
	DefaultConsumables?: ConsumesSpec;
	OtherDefaults?: { profession1?: Profession; profession2?: Profession };
}

const PRESETS = import.meta.glob<Presets>('./*/*/presets.ts', { eager: true });

// The sim uses explosives only for an engineer.
it('gives explosives by default to engineers alone', () => {
	const idle = Object.entries(PRESETS)
		.filter(([, { DefaultConsumables: consumes }]) => consumes?.explosiveId || consumes?.superSapper || consumes?.goblinSapper)
		.filter(([, { OtherDefaults: other }]) => other && ![other.profession1, other.profession2].includes(Profession.Engineering))
		.map(([file]) => file);

	expect(idle).toEqual([]);
});
