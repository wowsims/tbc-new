import { EP_UNIT_STATS } from '@features/stat-weights/model/ep_unit_stats';
import { StatSweepLane } from '@generated/proto/api';
import { PseudoStat, Stat } from '@generated/proto/common';
import type { StatSweepRecord } from '@sim/cache/stat_sweep_history';
import { UnitStat } from '@sim/proto/stats';
import { describe, expect, it } from 'vitest';

import {
	advanceSweepProgress,
	buildSweepOffsets,
	displayColorSlots,
	mergeSweepHistory,
	nextColorSlot,
	offeredSweepMetrics,
	shownSweepMetric,
	startSweepProgress,
	statSweepCsv,
	sweepBatches,
	sweepBonus,
	sweepHasTotal,
	sweepMinStep,
	sweepStatRun,
	sweepStep,
	sweepSteps,
	sweepWalk,
} from './stat_sweep';

describe('offeredSweepMetrics', () => {
	it('offers DPS and TPS always, HPS with the healing metrics, and DTPS and TMI with the threat and tank options', () => {
		expect(offeredSweepMetrics({ healing: false, threat: false })).toEqual(['dps', 'tps']);
		expect(offeredSweepMetrics({ healing: true, threat: false })).toEqual(['dps', 'hps', 'tps']);
		expect(offeredSweepMetrics({ healing: false, threat: true })).toEqual(['dps', 'tps', 'dtps', 'tmi']);
		expect(offeredSweepMetrics({ healing: true, threat: true })).toEqual(['dps', 'hps', 'tps', 'dtps', 'tmi']);
	});

	it('shows the stored metric while it is offered, else DPS', () => {
		expect(shownSweepMetric('tmi', ['dps', 'tps', 'dtps', 'tmi'])).toBe('tmi');
		expect(shownSweepMetric('tmi', ['dps', 'tps'])).toBe('dps');
	});
});

describe('buildSweepOffsets', () => {
	it('steps from -range to +range through 0', () => {
		expect(buildSweepOffsets(30, 10)).toEqual([-30, -20, -10, 0, 10, 20, 30]);
	});

	it('stops at the last multiple of step inside the range', () => {
		expect(buildSweepOffsets(25, 10)).toEqual([-20, -10, 0, 10, 20]);
		expect(buildSweepOffsets(5, 10)).toEqual([0]);
	});

	it('keeps fractional steps exact', () => {
		expect(buildSweepOffsets(0.3, 0.1)).toEqual([-0.3, -0.2, -0.1, 0, 0.1, 0.2, 0.3]);
	});

	it('returns only 0 for a step or range that cannot step', () => {
		expect(buildSweepOffsets(50, 0)).toEqual([0]);
		expect(buildSweepOffsets(50, -10)).toEqual([0]);
		expect(buildSweepOffsets(-50, 10)).toEqual([0]);
	});
});

const STRENGTH = UnitStat.fromStat(Stat.StatStrength);
const CRIT_RATING = UnitStat.fromStat(Stat.StatMeleeCritRating);
const HIT_RATING = UnitStat.fromStat(Stat.StatMeleeHitRating);
const DEFENSE_RATING = UnitStat.fromStat(Stat.StatDefenseRating);
const EXPERTISE_RATING = UnitStat.fromStat(Stat.StatExpertiseRating);
const RANGED_CRIT_PERCENT = UnitStat.fromPseudoStat(PseudoStat.PseudoStatRangedCritPercent);
const SHADOW_HIT_PERCENT = UnitStat.fromPseudoStat(PseudoStat.PseudoStatSchoolHitPercentShadow);
const MAIN_HAND_DPS = UnitStat.fromPseudoStat(PseudoStat.PseudoStatMainHandDps);

describe('sweepSteps', () => {
	it('places each offset at its total and drops those whose total falls below 0, keeping one that lands on 0', () => {
		expect(sweepSteps(STRENGTH, [-30, -20, -10, 0, 10], [-13, 0, 11, 22, 33])).toEqual([
			{ offset: -20, bonus: -20, statValue: 0 },
			{ offset: -10, bonus: -10, statValue: 11 },
			{ offset: 0, bonus: 0, statValue: 22 },
			{ offset: 10, bonus: 10, statValue: 33 },
		]);
	});

	it('rounds float noise out of the totals', () => {
		expect(sweepSteps(STRENGTH, [10], [0.1 + 0.2])).toEqual([{ offset: 10, bonus: 10, statValue: 0.3 }]);
	});
});

describe('sweepWalk', () => {
	it('runs change 0 and the steps above it going up, then the steps below it going down', () => {
		const steps = [-20, -10, 0, 10, 20].map(offset => ({ offset, bonus: offset, statValue: 100 + offset }));

		expect(sweepWalk(steps).map(step => step.offset)).toEqual([0, 10, 20, -10, -20]);
	});
});

describe('sweepStatRun', () => {
	const walk = [0, 10, 20, 30, -10].map(offset => ({ offset, bonus: offset / 10, statValue: 100 + offset }));
	const sample = (avg: number) => ({ avg, stdev: avg / 10, n: 1200 });
	const left = (dps: number, flags: Partial<StatSweepLane> = {}) =>
		StatSweepLane.create({ dps: sample(dps), hps: sample(1), tps: sample(2 * dps), dtps: sample(3), tmi: sample(4), ...flags });

	it("draws a point for each lane that left, at its step, sorted by change, with every metric's average, spread and count", () => {
		const run = sweepStatRun(walk, [left(1000), StatSweepLane.create(), left(1020), StatSweepLane.create(), left(990)]);

		expect(run.points.map(point => [point.offset, point.bonus, point.statValue, point.metrics.dps.avg])).toEqual([
			[-10, -1, 90, 990],
			[0, 0, 100, 1000],
			[20, 2, 120, 1020],
		]);
		expect(run.points[1].metrics).toEqual({ dps: sample(1000), hps: sample(1), tps: sample(2000), dtps: sample(3), tmi: sample(4) });
		expect(run.cappedStep).toBeUndefined();
	});

	it('names the capped step, which may still run, and draws no point for a lane dropped above it', () => {
		const run = sweepStatRun(walk, [left(1000), StatSweepLane.create({ capped: true }), left(1010), StatSweepLane.create({ dropped: true }), left(990)]);

		expect(run.cappedStep).toEqual(walk[1]);
		expect(run.points.map(point => point.offset)).toEqual([-10, 0, 20]);
	});
});

describe('advanceSweepProgress', () => {
	it("counts the stats done plus the running stat's share of its run, and estimates the rest at the rate so far", () => {
		const progress = advanceSweepProgress(startSweepProgress(4), 1, 2500, 5000, 30);

		expect(progress).toEqual({
			statCount: 4,
			running: 1,
			completed: 1.5,
			iterationsPerStat: 5000,
			secondsRemaining: 50,
			precisionError: 0,
			precisionTarget: 0,
		});
	});

	it('never falls back when a run projects more iterations than it did', () => {
		const before = advanceSweepProgress(startSweepProgress(2), 0, 900, 1000, 30);
		const grown = advanceSweepProgress(before, 0, 1000, 5000, 31);

		expect(grown.completed).toBe(before.completed);
		expect(grown.iterationsPerStat).toBe(5000);
	});

	it('counts no share and keeps the last size while a run has no total yet', () => {
		const before = advanceSweepProgress(startSweepProgress(3), 0, 5000, 5000, 20);

		expect(advanceSweepProgress(before, 1, 800, 0, 21)).toMatchObject({ running: 1, completed: 1, iterationsPerStat: 5000 });
	});

	it('has no estimate before anything completes', () => {
		expect(advanceSweepProgress(startSweepProgress(4), 0, 0, 1000, 5).secondsRemaining).toBeUndefined();
	});
});

describe('mergeSweepHistory', () => {
	const sweepRun = (id: string, createdAt: number, label = id) => ({ id, createdAt, label }) as StatSweepRecord;

	it('keeps a run finished before the stored list arrived, newest first, and lists a run held in both once, as stored', () => {
		const merged = mergeSweepHistory([sweepRun('new', 3), sweepRun('a', 2, 'memory')], [sweepRun('a', 2, 'stored'), sweepRun('older', 0)]);

		expect(merged.map(run => [run.id, run.label])).toEqual([
			['new', 'new'],
			['a', 'stored'],
			['older', 'older'],
		]);
	});
});

describe('sweepBatches', () => {
	it('groups runs by sweep, newest sweep first with its runs in run order, and makes a run with no batch a batch of its own', () => {
		const run = (id: string, batchId?: string) => ({ id, batchId });

		const batches = sweepBatches([
			run('agility', 'new'),
			run('strength', 'new'),
			run('saved-before-batches'),
			run('haste', 'old'),
			run('crit', 'old'),
			run('hit', 'old'),
		]);

		expect(batches.map(({ id, runs }) => [id, runs.map(run => run.id)])).toEqual([
			['new', ['strength', 'agility']],
			['saved-before-batches', ['saved-before-batches']],
			['old', ['hit', 'crit', 'haste']],
		]);
	});
});

describe('color slots', () => {
	it('starts at 0 and follows the newest saved run, wrapping at the slot count', () => {
		expect(nextColorSlot([], 8)).toBe(0);
		expect(nextColorSlot([{ colorSlot: 2 }, { colorSlot: 5 }], 8)).toBe(3);
		expect(nextColorSlot([{ colorSlot: 7 }], 8)).toBe(0);
	});

	it('moves the later of two runs sharing a slot to the next free one', () => {
		expect(
			displayColorSlots(
				[
					{ id: 'a', colorSlot: 1 },
					{ id: 'b', colorSlot: 2 },
					{ id: 'c', colorSlot: 1 },
				],
				4,
			),
		).toEqual({ a: 1, b: 2, c: 3 });
	});
});

describe('statSweepCsv', () => {
	const metrics = (dps: number, dpsStdev: number, n: number) => ({
		dps: { avg: dps, stdev: dpsStdev, n },
		hps: { avg: 5, stdev: 1, n },
		tps: { avg: dps * 2, stdev: dpsStdev * 2, n },
		dtps: { avg: 300, stdev: 30, n },
		tmi: { avg: 9.5, stdev: 0.25, n },
	});

	it('writes one row per point of every run, with its batch, the points added, every metric and its spread, and a quoted label', () => {
		const csv = statSweepCsv([
			{
				label: 'Strength, ±100',
				unitStat: STRENGTH,
				batchLabel: 'Crit, Strength ±100',
				statLabel: 'Strength',
				baseStatValue: 120,
				points: [
					{ offset: -20, bonus: -20, statValue: 100, metrics: metrics(1500.5, 100, 10000) },
					{ offset: 0, bonus: 0, statValue: 120, metrics: metrics(1520, 0, 10000) },
				],
			},
			{
				label: 'Crit',
				unitStat: RANGED_CRIT_PERCENT,
				batchLabel: '',
				statLabel: 'Ranged "Crit"',
				baseStatValue: 5,
				points: [{ offset: 22, bonus: 1, statValue: 6, metrics: metrics(1600, 200, 400) }],
			},
		]);

		expect(csv.split('\n')).toEqual([
			'run,batch,stat,base_total,added,total,dps,dps_stdev,hps,hps_stdev,tps,tps_stdev,dtps,dtps_stdev,tmi,tmi_stdev,samples',
			'"Strength, ±100","Crit, Strength ±100",Strength,120,-20,100,1500.5,100,5,1,3001,200,300,30,9.5,0.25,10000',
			'"Strength, ±100","Crit, Strength ±100",Strength,120,0,120,1520,0,5,1,3040,0,300,30,9.5,0.25,10000',
			'Crit,,"Ranged ""Crit""",5,22,6,1600,200,5,1,3200,400,300,30,9.5,0.25,400',
			'',
		]);
	});

	it('leaves the totals of a gear stat empty and writes its points added', () => {
		const csv = statSweepCsv([
			{
				label: 'Crit ±100',
				unitStat: CRIT_RATING,
				batchLabel: 'Crit, Strength ±100',
				statLabel: 'Crit',
				baseStatValue: 70,
				points: [{ offset: 28, bonus: 28, statValue: 98, metrics: metrics(1600, 200, 400) }],
			},
		]);

		expect(csv.split('\n')[1]).toBe('Crit ±100,"Crit, Strength ±100",Crit,,28,,1600,200,5,1,3200,400,300,30,9.5,0.25,400');
	});
});

describe('sweepBonus', () => {
	it("turns the points of a percent stat into the percent they give, at TBC's rating per percent", () => {
		// The rating stat weights step the same pseudo stats by: spell hit for a school, melee hit for melee and ranged.
		expect(sweepBonus(SHADOW_HIT_PERCENT, 12.615385)).toBeCloseTo(1, 9);
		expect(sweepBonus(UnitStat.fromPseudoStat(PseudoStat.PseudoStatSpellHitPercent), 12.615385)).toBeCloseTo(1, 9);
		expect(sweepBonus(UnitStat.fromPseudoStat(PseudoStat.PseudoStatMeleeHitPercent), 15.769233)).toBeCloseTo(1, 9);
		expect(sweepBonus(UnitStat.fromPseudoStat(PseudoStat.PseudoStatSpellCritPercent), 22.076923)).toBeCloseTo(1, 9);
		expect(sweepBonus(RANGED_CRIT_PERCENT, -22.076923)).toBeCloseTo(-1, 9);
	});

	it('keeps the points of a rating and of a stat with no percent form', () => {
		expect(sweepBonus(HIT_RATING, 10)).toBe(10);
		expect(sweepBonus(CRIT_RATING, -20)).toBe(-20);
		expect(sweepBonus(UnitStat.fromStat(Stat.StatSpellHitRating), 10)).toBe(10);
		expect(sweepBonus(EXPERTISE_RATING, 8)).toBe(8);
		expect(sweepBonus(UnitStat.fromStat(Stat.StatArmorPenetration), 70)).toBe(70);
		expect(sweepBonus(STRENGTH, 10)).toBe(10);
		expect(sweepBonus(DEFENSE_RATING, 10)).toBe(10);
		expect(sweepBonus(MAIN_HAND_DPS, 10)).toBe(10);
	});

	it('scales every percent stat the sweep offers', () => {
		const percentStats = EP_UNIT_STATS.filter(stat => stat.isPseudoStat() && PseudoStat[stat.getPseudoStat()].includes('Percent'));
		expect(percentStats.length).toBeGreaterThan(0);
		for (const stat of percentStats) expect(sweepBonus(stat, 140), stat.getKey()).not.toBe(140);
	});
});

describe('sweepHasTotal', () => {
	it('holds for a stat whose total is what a player has, and not for a rating with a percent or skill form, whose own total is its rating', () => {
		const ratings = [
			CRIT_RATING,
			HIT_RATING,
			UnitStat.fromStat(Stat.StatSpellHitRating),
			UnitStat.fromStat(Stat.StatDodgeRating),
			EXPERTISE_RATING,
			DEFENSE_RATING,
		];
		for (const stat of ratings) expect(sweepHasTotal(stat), stat.getKey()).toBe(false);
		for (const stat of [STRENGTH, UnitStat.fromStat(Stat.StatArmorPenetration), RANGED_CRIT_PERCENT, SHADOW_HIT_PERCENT, MAIN_HAND_DPS])
			expect(sweepHasTotal(stat), stat.getKey()).toBe(true);
	});
});

describe('sweepStep', () => {
	it('keeps expertise and defense rating at a whole point and the attributes at one, so no three steps share a value', () => {
		expect(sweepMinStep(EXPERTISE_RATING)).toBe(4);
		expect(sweepMinStep(DEFENSE_RATING)).toBe(3);
		expect(sweepMinStep(STRENGTH)).toBe(1);
		expect(sweepMinStep(HIT_RATING)).toBe(0);
		expect(sweepMinStep(SHADOW_HIT_PERCENT)).toBe(0);

		expect(sweepStep(EXPERTISE_RATING, 1)).toBe(4);
		expect(sweepStep(EXPERTISE_RATING, 10)).toBe(10);
		expect(sweepStep(STRENGTH, 0.5)).toBe(1);
		expect(sweepStep(HIT_RATING, 0.5)).toBe(0.5);
	});

	it('moves expertise by a whole point at every least step, wherever the rating starts', () => {
		const expertise = (rating: number) => Math.floor(rating / 3.942308);
		for (let base = 0; base < 8; base += 0.25) {
			const points = buildSweepOffsets(40, sweepStep(EXPERTISE_RATING, 1)).map(offset => expertise(base + offset));
			for (let i = 1; i < points.length; i++) expect(points[i], `from ${base}`).toBeGreaterThan(points[i - 1]);
		}
	});
});
