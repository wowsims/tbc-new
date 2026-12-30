import { describe, expect, it, vi } from 'vitest';

import { runScenario, SCREEN_RUN_SCENARIO } from '../testing/set_bonus_scenario';

vi.mock('@sim/proto/database', importOriginal => import('../testing/database_mock').then(m => m.withTestDatabase(importOriginal)));

describe('Replicate seeds', () => {
	it('with no seeds, the five replicates run at 11 + k × iterations', async () => {
		const run = await runScenario({
			...SCREEN_RUN_SCENARIO,
			setScreenMode: 'on',
			seeds: 'engine-default',
			iterations: 3000,
		});
		expect(run.ranking.items.some(r => r.seMethod === 'paired-replicate')).toBe(true);
		const seeds = [...new Set(run.callOpts.map(o => o.seed))].sort((a, b) => a - b);
		expect(seeds).toEqual([11, 3011, 6011, 9011, 12011]);
		expect(run.ranking.assumptions.seeds).toEqual([11, 3011, 6011, 9011, 12011]);
	});

	it('seeds closer than the iteration count are refused', async () => {
		const err: unknown = await runScenario({
			...SCREEN_RUN_SCENARIO,
			seeds: [11, 22],
			iterations: 3000,
		}).then(
			() => undefined,
			(e: unknown) => e,
		);
		expect(err).toMatchObject({ name: 'RankError', kind: 'internal' });
		expect((err as Error).message).toMatch(/at least 3000 apart/);
		const boundary = await runScenario({
			...SCREEN_RUN_SCENARIO,
			seeds: [11, 3011],
			iterations: 3000,
		});
		expect(boundary.ranking.complete).toBe(true);
	});
});
