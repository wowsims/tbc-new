import { describe, expect, it, vi } from 'vitest';

import type { PoolEntry } from './pool';
import { withCandidateSuffixes } from './random-suffix';
import { SIM_ORDER, type SimItemSpec } from './slots';

vi.mock('@sim/proto/database', importOriginal => import('../../testing/database_mock').then(m => m.withTestDatabase(importOriginal)));

const RAVAGERS_BRACERS = 30687;
const LURKERS_CORD_WITH_ONLY_CASTER_SUFFIXES = 30675;
const OF_STRENGTH = -17;
const OF_THE_BEAST = -41;
const STRENGTH_ONLY = { '0': 1 };

const entry = (itemId: number, name: string, slot: PoolEntry['slot']): PoolEntry => ({ itemId, name, slot, phase: 1, source: { kind: 'unknown' } });
const wearing = (worn: SimItemSpec | undefined): SimItemSpec[] => SIM_ORDER.map(slot => (slot === 'wrist' && worn ? worn : { gems: [] }));

describe('withCandidateSuffixes', () => {
	it('gives a suffix item its highest-EP option and names the row with it', () => {
		const [out] = withCandidateSuffixes([entry(RAVAGERS_BRACERS, "Ravager's Bracers", 'wrist')], wearing(undefined), STRENGTH_ONLY);
		expect(out).toMatchObject({ randomSuffix: OF_STRENGTH, name: "Ravager's Bracers of Strength" });
	});

	it('leaves an item bare when no option is worth anything to the spec, as the gear picker offers it none', () => {
		const cord = entry(LURKERS_CORD_WITH_ONLY_CASTER_SUFFIXES, "Lurker's Cord", 'waist');
		const [out] = withCandidateSuffixes([cord], wearing(undefined), STRENGTH_ONLY);
		expect(out).toBe(cord);
	});

	it('keeps the suffix the player wears on that item, even when another option scores higher', () => {
		const worn = { id: RAVAGERS_BRACERS, randomSuffix: OF_THE_BEAST, gems: [] };
		const [out] = withCandidateSuffixes([entry(RAVAGERS_BRACERS, "Ravager's Bracers", 'wrist')], wearing(worn), STRENGTH_ONLY);
		expect(out).toMatchObject({ randomSuffix: OF_THE_BEAST, name: "Ravager's Bracers of the Beast" });
	});

	it('leaves a worn copy with no suffix bare, so its row is the gear the player wears', () => {
		const bracers = entry(RAVAGERS_BRACERS, "Ravager's Bracers", 'wrist');
		const [out] = withCandidateSuffixes([bracers], wearing({ id: RAVAGERS_BRACERS, gems: [] }), STRENGTH_ONLY);
		expect(out).toBe(bracers);
	});
});
