import { type ConsumesSpec, Profession } from '@generated/proto/common';
import { expect, it } from 'vitest';

interface Presets {
	DefaultConsumables?: ConsumesSpec;
	OtherDefaults?: { profession1?: Profession; profession2?: Profession };
}

const PRESETS = import.meta.glob<Presets>('./*/*/presets.ts', { eager: true });

// Adamantite Grenade, Fel Iron Bomb, Super and Goblin Sapper Charge.
const NEEDS_ENGINEERING = [23737, 23736, 23827, 10646];

// The sim uses these only for an engineer.
it('gives the explosives that need Engineering by default to engineers alone', () => {
	const idle = Object.entries(PRESETS)
		.filter(([, { DefaultConsumables: consumes }]) => consumes && [consumes.explosiveId, ...consumes.extraIds].some(id => NEEDS_ENGINEERING.includes(id)))
		.filter(([, { OtherDefaults: other }]) => other && ![other.profession1, other.profession2].includes(Profession.Engineering))
		.map(([file]) => file);

	expect(idle).toEqual([]);
});
