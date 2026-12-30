import { describe, expect, it, vi } from 'vitest';

import { MAGE_CHAR, mageEntry, mageGearSource, mageSkeleton } from '../testing/mage_scenario';
import { quiet } from '../testing/quiet';
import {
	COPY_OFFSET,
	MODEL_SIM_ERROR,
	NEUTRAL,
	runScenario,
	type Scenario,
	type ScenarioRun,
	SCREEN_RUN_SCENARIO,
	STOP_SCENARIOS,
	withValues,
	wornGear,
} from '../testing/set_bonus_scenario';
import { specEpWeights, specWeightRecord } from '../testing/spec_ep_weights';
import { rankUpgrades } from './engine/rank';
import { type PlayerStatsObservation, type RaidSimRequest, type SimObservation, type SimRunner } from './engine/seams/sim-runner';
import { MemoryStore } from './engine/seams/store';
import { SimCancelled } from './engine/sim-calls';
import { itemEpFor } from './item_ep';

vi.mock('@sim/proto/database', importOriginal => import('../testing/database_mock').then(m => m.withTestDatabase(importOriginal)));

const RINGS = [29305, 32527];

const RINGS_SCENARIO: Scenario = {
	worn: wornGear({ head: NEUTRAL.head[0] }),
	pool: [
		{ itemId: RINGS[0]!, slot: 'finger' },
		{ itemId: RINGS[1]!, slot: 'finger' },
		{ itemId: NEUTRAL.shoulder[0], slot: 'shoulder' },
		{ itemId: NEUTRAL.hands[0], slot: 'hands' },
		{ itemId: NEUTRAL.legs[0], slot: 'legs' },
		{ itemId: NEUTRAL.chest[0], slot: 'chest' },
	],
	itemValue: withValues([
		[RINGS[0]!, 20],
		[RINGS[1]!, 30],
	]),
	concurrency: 4,
};

const poolIds = new Set(RINGS_SCENARIO.pool.map(p => p.itemId));
const candidateOf = (ids: readonly number[]) => ids.find(id => poolIds.has(id));

class CountingSimRunner implements SimRunner {
	runs = 0;
	async version(): Promise<string> {
		return 'synthetic-1';
	}
	async run(): Promise<SimObservation> {
		this.runs++;
		return { dps: 1000, stdev: 1.5, iterationsDone: 3000, simVersion: 'synthetic-1', spellDamageBySchool: { 64: 1 } };
	}
	async computeStats(_req: RaidSimRequest): Promise<PlayerStatsObservation> {
		return { stats: [], pseudoStats: new Array<number>(25).fill(0) };
	}
}

describe('Stop before the baseline is measured', () => {
	it('a Stop that cancels the baseline sim rejects with SimCancelled', async () => {
		await quiet(async () => {
			await expect(runScenario({ ...SCREEN_RUN_SCENARIO, stopDuringCall: 0, cancelsOnStop: true })).rejects.toBeInstanceOf(SimCancelled);
		});
	});

	it('a run whose signal has already aborted starts no sim and rejects with SimCancelled', async () => {
		const controller = new AbortController();
		controller.abort();
		const sim = new CountingSimRunner();
		await expect(
			rankUpgrades(
				{ spec: 'mage', character: MAGE_CHAR, maxPhase: 3 },
				{
					gear: mageGearSource(),
					sim,
					store: new MemoryStore(),
					clock: () => new Date('2026-12-09T00:00:00Z'),
					raidSimSkeleton: mageSkeleton(),
					epWeights: specWeightRecord('mage'),
					itemEp: itemEpFor(specEpWeights('mage')),
					pool: [mageEntry(29305, 'finger'), mageEntry(32349, 'neck')],
					concurrency: 1,
					signal: controller.signal,
				},
			),
		).rejects.toBeInstanceOf(SimCancelled);
		expect(sim.runs).toBe(0);
	});
});

describe('Stop during the candidate sims', () => {
	it('starts no sim after Stop', async () => {
		await quiet(async () => {
			const full = await runScenario(RINGS_SCENARIO);
			expect(full.ranking.complete).toBe(true);
			for (let stopAt = 1; stopAt < full.runCount; stopAt++) {
				const stopped = await runScenario({ ...RINGS_SCENARIO, stopDuringCall: stopAt, cancelsOnStop: true });
				expect(stopped.startedAfterStop, `Stop during call ${stopAt}`).toBe(0);
			}
		});
	});

	it('shows a cancelled candidate as neither a row nor a skipped item', async () => {
		await quiet(async warn => {
			const full = await runScenario(RINGS_SCENARIO);
			expect(full.calls.slice(1).every(ids => candidateOf(ids) !== undefined)).toBe(true);
			const fullDelta = new Map(full.ranking.items.map(row => [row.itemId, row.deltaDps]));
			let cancelledSims = 0;
			for (let stopAt = 1; stopAt < full.runCount; stopAt++) {
				warn.mockClear();
				const at = `Stop during call ${stopAt}`;
				const stopped = await runScenario({ ...RINGS_SCENARIO, stopDuringCall: stopAt, cancelsOnStop: true });
				expect(stopped.ranking.complete, at).toBe(false);
				const cancelledItems = new Set(stopped.cancelled.map(candidateOf));
				cancelledSims += stopped.cancelled.length;
				const skipNotes = stopped.ranking.substitutions.filter(note => /^item \d+$/.test(note.field));
				expect(skipNotes, at).toEqual([]);
				for (const row of stopped.ranking.items.filter(r => r.simmed !== false)) {
					expect(cancelledItems.has(row.itemId), `${at}: item ${row.itemId}`).toBe(false);
					expect(row.deltaDps, `${at}: item ${row.itemId}`).toBe(fullDelta.get(row.itemId));
				}
				expect(warn, at).not.toHaveBeenCalled();
			}
			expect(cancelledSims).toBeGreaterThan(0);
		});
	});

	it('shows a real sim error that settles after Stop as the same skip note it gives with no Stop', async () => {
		await quiet(async () => {
			const failing: Scenario = { ...RINGS_SCENARIO, failWhen: ids => ids.includes(RINGS[1]!) };
			const noteOf = (run: ScenarioRun) => run.ranking.substitutions.find(note => note.field === `item ${RINGS[1]}`);
			const full = await runScenario(failing);
			expect(noteOf(full)?.error).toContain(MODEL_SIM_ERROR);
			const stopped = await runScenario({ ...failing, stopDuringCall: full.calls.findIndex(ids => ids.includes(RINGS[1]!)) });
			expect(stopped.ranking.complete).toBe(false);
			expect(noteOf(stopped)).toEqual(noteOf(full));
		});
	});
});

const firstSetPhaseCall = (calls: readonly number[][]) => calls.findIndex(ids => ids.some(id => id >= COPY_OFFSET));

const REPLICATED_SCENARIO: Scenario = {
	...SCREEN_RUN_SCENARIO,
	setScreenMode: 'on',
	seeds: [11, 5011, 10011],
};

describe('Stop during the set phase and replication', () => {
	for (const [name, scenario] of STOP_SCENARIOS) {
		it(`${name}: a Stop that cancels any set-phase sim returns the last-candidate Stop result with no warning`, async () => {
			await quiet(async warn => {
				const full = await runScenario(scenario);
				const first = firstSetPhaseCall(full.calls);
				expect(first).toBeGreaterThan(0);
				const before = await runScenario({ ...scenario, stopDuringCall: first - 1 });
				expect(before.ranking.complete).toBe(false);
				for (let i = first; i < full.runCount; i++) {
					warn.mockClear();
					const at = `Stop during call ${i}`;
					const stopped = await runScenario({ ...scenario, stopDuringCall: i, cancelsOnStop: true });
					expect(stopped.cancelled.length, at).toBeGreaterThan(0);
					expect(stopped.ranking, at).toEqual(before.ranking);
					expect(warn, at).not.toHaveBeenCalled();
				}
			});
		});
	}

	it('a Stop that cancels any replication sim returns the last-candidate Stop result', async () => {
		await quiet(async warn => {
			const full = await runScenario(REPLICATED_SCENARIO);
			const firstSet = firstSetPhaseCall(full.calls);
			const firstReplica = full.callOpts.findIndex(o => o.seed !== 11);
			expect(firstReplica).toBeGreaterThan(firstSet);
			const before = await runScenario({ ...REPLICATED_SCENARIO, stopDuringCall: firstSet - 1 });
			for (let i = firstReplica; i < full.runCount; i++) {
				warn.mockClear();
				const at = `Stop during call ${i}`;
				const stopped = await runScenario({ ...REPLICATED_SCENARIO, stopDuringCall: i, cancelsOnStop: true });
				expect(stopped.cancelled.length, at).toBeGreaterThan(0);
				expect(stopped.ranking, at).toEqual(before.ranking);
				expect(warn, at).not.toHaveBeenCalled();
			}
		});
	});
});
