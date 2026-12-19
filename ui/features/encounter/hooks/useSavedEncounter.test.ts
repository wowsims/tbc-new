import { describe, expect, it } from 'vitest';

import { savedEncounterCodec } from './useSavedEncounter';

describe('savedEncounterCodec', () => {
	it('loads an encounter saved with the dropped execute bands', () => {
		const saved = savedEncounterCodec.fromJson({
			encounter: { duration: 200, executeProportion20: 0.2, executeProportion25: 0.25, executeProportion45: 0.45, executeProportion90: 0.9 },
		});

		expect(saved.encounter?.duration).toBe(200);
		expect(saved.encounter?.executeProportion20).toBe(0.2);
	});
});
