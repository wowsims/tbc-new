import { describe, expect, it, vi } from 'vitest';

import { MAGE_CHAR, mageEntry, mageGearSource, mageSkeleton } from '../testing/mage_scenario';
import { specEpWeights, specWeightRecord } from '../testing/spec_ep_weights';
import { simSlotsForPoolSlot } from './engine/pool';
import { rankUpgrades } from './engine/rank';
import type { PlayerStatsObservation, RaidSimRequest, SimObservation, SimRunner } from './engine/seams/sim-runner';
import { MemoryStore } from './engine/seams/store';
import { itemEpFor } from './item_ep';

vi.mock('@sim/proto/database', importOriginal => import('../testing/database_mock').then(m => m.withTestDatabase(importOriginal)));

const WORN = { 29305: 'finger1', 32527: 'finger2', 30720: 'trinket1', 29370: 'trinket2' } as const;

class SyntheticSimRunner implements SimRunner {
	calls = 0;
	constructor(private readonly onRun: (calls: number) => void) {}
	async version(): Promise<string> {
		return 'synthetic-1';
	}
	async run(req: RaidSimRequest): Promise<SimObservation> {
		this.calls++;
		this.onRun(this.calls);
		const items =
			(req as { raid?: { parties?: Array<{ players?: Array<{ equipment?: { items?: Array<{ id?: number }> } }> }> } }).raid?.parties?.[0]?.players?.[0]
				?.equipment?.items ?? [];
		const acc = items.reduce((sum, item, i) => sum + ((item?.id ?? 0) % 977) * (i + 1), 0);
		return { dps: 1000 + (acc % 5000) / 10, stdev: 1.5, iterationsDone: 3000, simVersion: 'synthetic-1', spellDamageBySchool: { 64: 1 } };
	}
	async computeStats(): Promise<PlayerStatsObservation> {
		return { stats: [], pseudoStats: new Array<number>(25).fill(0) };
	}
}

describe('rankUpgrades: Stop placeholders for rings and trinkets', () => {
	it('name the slot the item is worn in, as its simmed row would', async () => {
		const controller = new AbortController();
		const ranking = await rankUpgrades(
			{ spec: 'mage', character: MAGE_CHAR, maxPhase: 3 },
			{
				gear: mageGearSource(),
				sim: new SyntheticSimRunner(calls => {
					if (calls === 2) controller.abort();
				}),
				store: new MemoryStore(),
				clock: () => new Date('2026-10-20T00:00:00Z'),
				raidSimSkeleton: mageSkeleton(),
				epWeights: specWeightRecord('mage'),
				itemEp: itemEpFor(specEpWeights('mage')),
				pool: [
					mageEntry(29305, 'finger'),
					mageEntry(32527, 'finger'),
					mageEntry(30720, 'trinket'),
					mageEntry(29370, 'trinket'),
					mageEntry(32349, 'neck'),
				],
				concurrency: 1,
				signal: controller.signal,
			},
		);

		expect(ranking.complete).toBe(false);
		const rows = Object.keys(WORN).map(id => ranking.items.find(i => i.itemId === Number(id))!);
		expect(rows.map(row => row.simmed)).toEqual([false, false, false, false]);
		const named = Object.fromEntries(rows.map(row => [row.itemId, row.slotChoice ?? simSlotsForPoolSlot(row.slot)[0]]));
		expect(named).toEqual(WORN);
	});
});
