import { describe, expect, it, vi } from 'vitest';

import { MAGE_CHAR, mageEntry, mageGearSource, mageSkeleton } from '../testing/mage_scenario';
import { specWeightRecord } from '../testing/spec_ep_weights';
import { rankUpgrades } from './engine/rank';
import type { SimObservation, SimRunner } from './engine/seams/sim-runner';
import { MemoryStore } from './engine/seams/store';

vi.mock('@sim/proto/database', importOriginal => import('../testing/database_mock').then(m => m.withTestDatabase(importOriginal)));

const sim: SimRunner = {
	version: async () => 'synthetic-1',
	run: async (): Promise<SimObservation> => ({
		dps: 1000,
		stdev: 1.5,
		iterationsDone: 3000,
		simVersion: 'synthetic-1',
		spellDamageBySchool: { 64: 1 },
	}),
	computeStats: async () => ({ stats: [], pseudoStats: new Array<number>(25).fill(0) }),
};

const WORN_TRINKET = 29370;
const SCORES: Record<number, number> = { [WORN_TRINKET]: 50, 32349: 40, 32589: 30, 28762: 20 };

describe('rankUpgrades: candidate cap', () => {
	it('gives a worn item inside the first N no cap place', async () => {
		const ranking = await rankUpgrades(
			{ spec: 'mage', character: MAGE_CHAR, maxPhase: 3, candidateCap: 2 },
			{
				gear: mageGearSource(),
				sim,
				store: new MemoryStore(),
				clock: () => new Date('2026-11-07T00:00:00Z'),
				raidSimSkeleton: mageSkeleton(),
				epWeights: specWeightRecord('mage'),
				itemEp: itemId => SCORES[itemId] ?? 0,
				pool: [mageEntry(WORN_TRINKET, 'trinket'), mageEntry(32349, 'neck'), mageEntry(32589, 'neck'), mageEntry(28762, 'neck')],
				concurrency: 1,
			},
		);

		expect(ranking.items.map(i => i.itemId).sort((a, b) => a - b)).toEqual([WORN_TRINKET, 32349, 32589].sort((a, b) => a - b));
	});
});
