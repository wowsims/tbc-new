import type { BulkEncounterResults } from '@sim/bulk/types';
import { describe, expect, it } from 'vitest';

import { bulkMenuModes, bulkModeResults, bulkRunMode, bulkRunsBuilds, bulkRunsDrops } from './mode';

const GEAR = { name: 'gear' } as unknown as BulkEncounterResults;
const DROPS = { name: 'drops' } as unknown as BulkEncounterResults;

describe('bulk mode gates', () => {
	it('runs a stored Builds as Gear without power tools and keeps Drops', () => {
		expect(bulkRunMode(false, 'builds')).toBe('gear');
		expect(bulkRunMode(false, 'drops')).toBe('drops');
		expect(bulkRunMode(true, 'builds')).toBe('builds');
		expect(bulkRunsDrops(false, 'drops')).toBe(true);
		expect(bulkRunsBuilds(false, 'builds')).toBe(false);
	});

	it('lists Builds in the menu only with power tools on', () => {
		expect(bulkMenuModes(false)).toEqual(['drops', 'gear']);
		expect(bulkMenuModes(true)).toEqual(['drops', 'gear', 'builds']);
	});

	it('reads each mode’s own results', () => {
		const slice = { gearResults: [GEAR], dropsResults: [DROPS], buildsResults: null };
		expect(bulkModeResults('drops', slice)).toEqual([DROPS]);
		expect(bulkModeResults('builds', slice)).toBeNull();
		expect(bulkModeResults('gear', slice)).toEqual([GEAR]);
	});
});
