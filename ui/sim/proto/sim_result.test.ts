import {
	EncounterMetrics,
	Raid,
	RaidMetrics,
	RaidSimRequest,
	RaidSimResult,
	SimPrecision,
	TargetedActionMetrics as TargetedActionMetricsProto,
} from '@generated/proto/api';
import { Encounter } from '@generated/proto/common';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@i18n/localization', () => ({
	translateStat: (stat: unknown) => String(stat),
	translatePseudoStat: (pseudoStat: unknown) => String(pseudoStat),
}));

import { SimResult, TargetedActionMetrics } from './sim_result';

// TBC calls a blocked critical hit `blockedCrit*` where MoP renamed the same three fields to
// `critBlock*`. Both names exist in the two codebases and neither is a type error against the
// other's proto, so pin TBC's.
describe('TargetedActionMetrics blocked-crit and crush getters', () => {
	const metrics = (over: Partial<TargetedActionMetricsProto>) =>
		new TargetedActionMetrics(TargetedActionMetricsProto.create(over), { iterations: 2, duration: 100 });

	it('averages blockedCrits and blockedCritDamage over the iterations', () => {
		const m = metrics({ blockedCrits: 10, blockedCritDamage: 5000 });
		expect(m.blockedCrits).toBe(5);
		expect(m.blockedCritDamage).toBe(5000);
		expect(m.avgBlockedCritDamage).toBe(2500);
	});

	it('takes blockedCritPercent against every hit attempt', () => {
		// 10 blocked crits out of 40 attempts (10 hits + 10 crits + 10 misses + 10 blocked crits).
		const m = metrics({ hits: 10, crits: 10, misses: 10, blockedCrits: 10 });
		expect(m.hitAttempts).toBe(40);
		expect(m.blockedCritPercent).toBe(25);
	});

	it('counts blocked crits and crushes as landed hits', () => {
		const m = metrics({ hits: 2, blockedCrits: 4, crushes: 6 });
		expect(m.landedHitsRaw).toBe(12);
	});

	it('exposes the TBC-only crush family', () => {
		const m = metrics({ hits: 10, crushes: 10, crushDamage: 4000 });
		expect(m.crushes).toBe(5);
		expect(m.crushDamage).toBe(4000);
		expect(m.avgCrushDamage).toBe(2000);
		expect(m.crushPercent).toBe(50);
	});
});

describe('SimResult.iterations', () => {
	const iterationsOf = async (requestId: string, requested: number, done: number) => {
		const request = RaidSimRequest.create({ requestId, raid: Raid.create(), encounter: Encounter.create(), simOptions: { iterations: requested } });
		request.simOptions!.precision = SimPrecision.create({ targetErrorPct: 0.2 });
		const result = RaidSimResult.create({ iterationsDone: done, raidMetrics: RaidMetrics.create(), encounterMetrics: EncounterMetrics.create() });
		return (await SimResult.makeNew(request, result)).iterations;
	};

	it('averages a Target ± run over the iterations it ran, not the cap its request carries', async () => {
		expect(await iterationsOf('target-run', 2147483647, 50)).toBe(50);
	});

	it("reads the request's count for a result saved without one", async () => {
		expect(await iterationsOf('saved-run', 3000, 0)).toBe(3000);
	});
});
