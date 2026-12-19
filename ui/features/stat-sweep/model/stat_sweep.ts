import type { StatSweepLane, StatSweepSample } from '@generated/proto/api';
import { Stat } from '@generated/proto/common';
import type { MetricSummary, StatSweepPoint, StatSweepRecord } from '@sim/cache/stat_sweep_history';
import { DEFENSE_RATING_PER_DEFENSE_LEVEL, EXPERTISE_PER_QUARTER_PERCENT_REDUCTION } from '@sim/constants/mechanics';
import type { UnitStat } from '@sim/proto/stats';
import type { StatSweepMetric } from '@sim/state/sim_store';
import { distinct } from '@sim/utils/collections';
import { toCsv } from '@sim/utils/csv';
import { timeRemainingAtRate } from '@sim/utils/math';

// Rounds away float noise like 3 × 0.1 = 0.30000000000000004.
const roundFloat = (value: number) => Math.round(value * 1e6) / 1e6;

export type StatSweepStep = Pick<StatSweepPoint, 'offset' | 'bonus' | 'statValue'>;

/** Every metric a step records, in the order the toggle and the CSV list them. */
export const STAT_SWEEP_METRICS: ReadonlyArray<StatSweepMetric> = ['dps', 'hps', 'tps', 'dtps', 'tmi'];

/** DPS and TPS always, HPS with the healing metrics shown, DTPS and TMI with the threat and tank options on. */
export const offeredSweepMetrics = ({ healing, threat }: { healing: boolean; threat: boolean }): StatSweepMetric[] =>
	STAT_SWEEP_METRICS.filter(metric => metric === 'dps' || metric === 'tps' || (metric === 'hps' ? healing : threat));

/** The stored metric while it is offered, else DPS. */
export const shownSweepMetric = (stored: StatSweepMetric, offered: ReadonlyArray<StatSweepMetric>): StatSweepMetric =>
	offered.includes(stored) ? stored : 'dps';

/**
 * Multiples of `step` from −`range` to +`range`, ascending, always with 0. ±`range` itself is left out when `range` is
 * not a multiple of `step`.
 */
export function buildSweepOffsets(range: number, step: number): number[] {
	if (!(step > 0) || !(range > 0)) return [0];
	const offsets = [0];
	const count = Math.floor(roundFloat(range / step));
	for (let k = 1; k <= count; k++) {
		const offset = roundFloat(k * step);
		offsets.push(offset, -offset);
	}
	return offsets.sort((a, b) => a - b);
}

// The attributes the game stores as whole numbers, as flooredGameStats in sim/core/stats/stats.go.
const FLOORED_ATTRIBUTES = [Stat.StatStrength, Stat.StatAgility, Stat.StatStamina, Stat.StatIntellect, Stat.StatSpirit];

/**
 * The least step a stat moves by, in points. TBC counts expertise in whole points of 3.94 rating and defense in whole
 * skill of 2.37 rating, and the game floors the primary attributes. A smaller step can put three steps in a row on one
 * value, whose runs then repeat bit for bit, and the sweep would read the stat as capped there. A step of at least one
 * whole point always moves the value.
 */
export const sweepMinStep = (unitStat: UnitStat): number => {
	if (unitStat.equalsStat(Stat.StatExpertiseRating)) return Math.ceil(EXPERTISE_PER_QUARTER_PERCENT_REDUCTION);
	if (unitStat.equalsStat(Stat.StatDefenseRating)) return Math.ceil(DEFENSE_RATING_PER_DEFENSE_LEVEL);
	return FLOORED_ATTRIBUTES.some(stat => unitStat.equalsStat(stat)) ? 1 : 0;
};

/** The step `unitStat` runs at: the one asked for, or its least step where that is larger. */
export const sweepStep = (unitStat: UnitStat, step: number): number => Math.max(step, sweepMinStep(unitStat));

/**
 * Whether `unitStat` has a total to show. A rating's own total is its gear and buff rating, without the percent talents
 * add, so it is not the percent a player has. Defense's is rating too, without the base skill the character sheet adds.
 * Those are the ratings with a percent or skill form.
 */
export const sweepHasTotal = (unitStat: UnitStat): boolean => !(unitStat.isStat() && unitStat.convertRatingToPercent(1) !== null);

/** The bonus a step of `offset` points adds to `unitStat`: the points themselves, or for a percent stat the percent they give. */
export const sweepBonus = (unitStat: UnitStat, offset: number): number => unitStat.convertRatingToDefaultUnits(offset) ?? offset;

/**
 * Each offset with the bonus it adds to `unitStat` and the stat total it reaches, `totals` in the same order. An offset
 * whose total falls below 0 is dropped.
 */
export const sweepSteps = (unitStat: UnitStat, offsets: readonly number[], totals: readonly number[]): StatSweepStep[] =>
	offsets.map((offset, index) => ({ offset, bonus: sweepBonus(unitStat, offset), statValue: roundFloat(totals[index]) })).filter(step => step.statValue >= 0);

/** The stored runs plus any run in memory they do not hold yet, newest first. */
export const mergeSweepHistory = (inMemory: readonly StatSweepRecord[], stored: readonly StatSweepRecord[]): StatSweepRecord[] =>
	distinct([...stored, ...inMemory], (a, b) => a.id === b.id).sort((a, b) => b.createdAt - a.createdAt);

export interface SweepBatch<R> {
	id: string;
	/** In run order. */
	runs: R[];
}

/**
 * Groups `runs`, given newest first, by sweep, newest sweep first. A run with no batch id is a batch of its own, keyed
 * by its id.
 */
export function sweepBatches<R extends Pick<StatSweepRecord, 'id' | 'batchId'>>(runs: readonly R[]): SweepBatch<R>[] {
	const batches = new Map<string, R[]>();
	for (const run of runs) {
		const id = run.batchId ?? run.id;
		const batch = batches.get(id);
		if (batch) batch.push(run);
		else batches.set(id, [run]);
	}
	return [...batches].map(([id, runs]) => ({ id, runs: runs.reverse() }));
}

/** The steps in the order a stat's run holds them as lanes: change 0, the steps above it going up, then the steps below it going down. */
export const sweepWalk = (steps: readonly StatSweepStep[]): StatSweepStep[] => [
	...steps.filter(step => step.offset >= 0).sort((a, b) => a.offset - b.offset),
	...steps.filter(step => step.offset < 0).sort((a, b) => b.offset - a.offset),
];

const summaryOf = ({ avg, stdev, n }: StatSweepSample): MetricSummary => ({ avg, stdev, n });

export interface StatSweepStatRun {
	/** A point for every lane that left with a result, sorted by change. */
	points: StatSweepPoint[];
	/** The highest step that changed a metric: over their first 1,000 iterations the two steps above it each gave every metric of the step below, so more of the stat does nothing. */
	cappedStep?: StatSweepStep;
}

/** What a stat's run shows of the lanes Go reported, lane `i` running step `walk[i]`. */
export function sweepStatRun(walk: readonly StatSweepStep[], lanes: readonly StatSweepLane[]): StatSweepStatRun {
	const points = lanes
		.flatMap(({ dps, hps, tps, dtps, tmi }, lane) =>
			dps && hps && tps && dtps && tmi
				? [{ ...walk[lane], metrics: { dps: summaryOf(dps), hps: summaryOf(hps), tps: summaryOf(tps), dtps: summaryOf(dtps), tmi: summaryOf(tmi) } }]
				: [],
		)
		.sort((a, b) => a.offset - b.offset);
	const capped = lanes.findIndex(lane => lane.capped);
	return capped < 0 ? { points } : { points, cappedStep: walk[capped] };
}

export interface StatSweepProgress {
	/** The stats the sweep runs, one after another. */
	statCount: number;
	/** The stat being simulated, 0-based. */
	running: number;
	/** Stats done, with the running stat's done share. The total never falls. */
	completed: number;
	/** The running stat's expected iterations, every step together, or 0 until one is known. */
	iterationsPerStat: number;
	/** The time left at the rate so far, or undefined until a share of the sweep is done. */
	secondsRemaining?: number;
	/** The running stat's ± and its target as its run reports them, in the metric's unit. Both are 0 without a target. */
	precisionError: number;
	precisionTarget: number;
}

export const startSweepProgress = (statCount: number): StatSweepProgress => ({
	statCount,
	running: 0,
	completed: 0,
	iterationsPerStat: 0,
	precisionError: 0,
	precisionTarget: 0,
});

/**
 * `progress` with stat `index` (0-based) `done` iterations into the `total` its run reports, `elapsedSeconds` into the
 * sweep. A total of 0 is not known yet.
 */
export function advanceSweepProgress(progress: StatSweepProgress, index: number, done: number, total: number, elapsedSeconds: number): StatSweepProgress {
	const share = total > 0 ? Math.min(1, done / total) : 0;
	const completed = Math.max(progress.completed, index + share);
	return {
		...progress,
		running: index,
		completed,
		iterationsPerStat: total || progress.iterationsPerStat,
		secondsRemaining: timeRemainingAtRate(elapsedSeconds, completed, progress.statCount) ?? progress.secondsRemaining,
	};
}

/** The slot a new run takes: the one after the newest saved run's, wrapping at `slotCount`. */
export const nextColorSlot = (history: readonly Pick<StatSweepRecord, 'colorSlot'>[], slotCount: number): number =>
	history.length ? (history[0].colorSlot + 1) % slotCount : 0;

/**
 * The slot each shown run is drawn in, given oldest first. A run keeps its own slot unless an earlier run holds it, which
 * happens once the slots wrap around. A run that loses its slot this way takes the next free one.
 */
export function displayColorSlots(runs: readonly { id: string; colorSlot: number }[], slotCount: number): Record<string, number> {
	const shown: Record<string, number> = {};
	const taken = new Set<number>();
	for (const { id, colorSlot } of runs) {
		let slot = colorSlot;
		for (let tried = 0; taken.has(slot) && tried < slotCount; tried++) slot = (slot + 1) % slotCount;
		shown[id] = slot;
		taken.add(slot);
	}
	return shown;
}

export interface StatSweepCsvRun {
	label: string;
	unitStat: UnitStat;
	/** Empty for a run saved with no batch. */
	batchLabel: string;
	statLabel: string;
	baseStatValue: number;
	points: ReadonlyArray<StatSweepPoint>;
}

export const STAT_SWEEP_CSV_COLUMNS = [
	'run',
	'batch',
	'stat',
	'base_total',
	'added',
	'total',
	...STAT_SWEEP_METRICS.flatMap(metric => [metric, `${metric}_stdev`]),
	'samples',
] as const;

export function statSweepCsv(runs: ReadonlyArray<StatSweepCsvRun>): string {
	const rows = runs.flatMap(run => {
		const hasTotal = sweepHasTotal(run.unitStat);
		return run.points.map(point => [
			run.label,
			run.batchLabel,
			run.statLabel,
			hasTotal ? run.baseStatValue : '',
			point.offset,
			hasTotal ? point.statValue : '',
			...STAT_SWEEP_METRICS.flatMap(metric => [point.metrics[metric].avg, point.metrics[metric].stdev]),
			// Every metric comes from the same iterations.
			point.metrics.dps.n,
		]);
	});
	return toCsv([STAT_SWEEP_CSV_COLUMNS, ...rows]);
}
