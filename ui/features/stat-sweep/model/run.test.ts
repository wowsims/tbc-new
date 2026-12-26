import { ComputeStatsResult, Raid, RaidSimRequest, SimOptions, type StatSweepRequest, StatSweepResult } from '@generated/proto/api';
import { PseudoStat, Spec, Stat } from '@generated/proto/common';
import { Stats, UnitStat } from '@sim/proto/stats';
import type { Sim } from '@sim/sim';
import { describe, expect, it, vi } from 'vitest';

import { runStatSweep, type StatSweepStatArgs } from './run';

vi.mock('@sim/cache/stat_sweep_history', () => ({ saveRun: vi.fn(async () => {}) }));

// A sim whose stat computation adds the swept stat's bonus to a total of 100 and whose sweep only records its requests.
const stubSim = (unitStat: UnitStat) => {
	const requests: StatSweepRequest[] = [];
	const sim = {
		runs: { start: (_kind: unknown, run: () => Promise<void>) => run(), isAborting: () => false },
		waitForInit: async () => {},
		getRunPrecision: () => ({ precisionMode: 'iterations', iterations: 3000, target: 0, maxIterationMultiplier: 0 }),
		makeRaidSimRequest: () =>
			RaidSimRequest.create({
				raid: Raid.create({ parties: [{ players: [{ bonusStats: new Stats().toProto() }] }] }),
				simOptions: SimOptions.create({ iterations: 3000, randomSeed: 7n }),
			}),
		computeRaidStats: async (raid: Raid) => {
			const total = 100 + Stats.fromProto(raid.parties[0].players[0].bonusStats).getUnitStat(unitStat);
			return ComputeStatsResult.create({ raidStats: { parties: [{ players: [{ finalStats: new Stats().withUnitStat(unitStat, total).toProto() }] }] } });
		},
		statSweep: async (request: StatSweepRequest) => {
			requests.push(request);
			return StatSweepResult.create();
		},
	};
	return { sim: sim as unknown as Sim, requests };
};

const sweep = async (stat: StatSweepStatArgs, range: number, step: number) => {
	const { sim, requests } = stubSim(stat.unitStat);
	const noop = () => {};
	await runStatSweep(
		{ sim, specId: Spec.SpecDpsWarrior },
		{
			stats: [stat],
			range,
			step,
			metric: 'dps',
			precision: { precisionMode: 'iterations', iterations: 0, target: 0, maxIterationMultiplier: 0 },
			firstColorSlot: 0,
			batchLabel: '',
		},
		{ onProgress: noop, onRunUpdate: noop, onRunEnd: noop },
	);
	return requests[0];
};

const bonuses = (request: StatSweepRequest, unitStat: UnitStat) => request.bonusStats.map(bonus => Stats.fromProto(bonus).getUnitStat(unitStat));

describe('runStatSweep', () => {
	it('runs a fixed sweep with no count of its own at the run precision, with its steps as lanes, change 0 first, then up, then down', async () => {
		const hit = UnitStat.fromStat(Stat.StatMeleeHitRating);
		const request = await sweep({ unitStat: hit, label: 'Hit', baseStatValue: 100 }, 20, 10);

		expect(request.baseRequest!.simOptions!.iterations).toBe(3000);
		expect(request.target).toBeUndefined();
		expect(bonuses(request, hit)).toEqual([0, 10, 20, -10, -20]);
		expect(request.upwardLanes).toBe(3);
	});

	it('steps expertise rating by a whole point at least, so no three steps share one TBC expertise value', async () => {
		const expertise = UnitStat.fromStat(Stat.StatExpertiseRating);
		const request = await sweep({ unitStat: expertise, label: 'Expertise', baseStatValue: 100 }, 8, 1);

		expect(bonuses(request, expertise)).toEqual([0, 4, 8, -4, -8]);
	});

	it('adds a percent stat the percent its points of rating give', async () => {
		const meleeHit = UnitStat.fromPseudoStat(PseudoStat.PseudoStatMeleeHitPercent);
		const request = await sweep({ unitStat: meleeHit, label: 'Melee Hit', baseStatValue: 100 }, 15.769233, 15.769233);

		expect(bonuses(request, meleeHit).map(bonus => Math.round(bonus * 1e6) / 1e6)).toEqual([0, 1, -1]);
	});
});
