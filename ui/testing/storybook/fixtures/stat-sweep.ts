import {
	ComputeStatsResult,
	type ErrorOutcome,
	PlayerStats,
	ProgressMetrics,
	type Raid as RaidProto,
	RaidSimRequest,
	StatSweepLane,
	type StatSweepRequest,
	StatSweepResult,
} from '@generated/proto/api';
import { Class, Spec, Stat } from '@generated/proto/common';
import type { MetricSummary, StatSweepPoint } from '@sim/cache/stat_sweep_history';
import { Stats, UnitStat } from '@sim/proto/stats';
import { StatSweepSettings } from '@sim/settings/stat_sweep_settings';
import type { IndividualSimHost } from '@sim/sim_host';
import { SimRuns } from '@sim/sim_runs';
import { createSimStore, patchSlice, PLAYER_FIELDS, seedKeyed, type SimStore, type StatSweepMetric, zeroVersions } from '@sim/state/sim_store';

import type { StatSweepSeries } from '../../../features/stat-sweep/components/StatSweepChart';
import type { StatSweepHistoryEntry } from '../../../features/stat-sweep/components/StatSweepHistory';
import { buildSweepOffsets, type SweepBatch, sweepBonus, sweepSteps } from '../../../features/stat-sweep/model/stat_sweep';

export const HIT_RATING = UnitStat.fromStat(Stat.StatMeleeHitRating);
export const CRIT_RATING = UnitStat.fromStat(Stat.StatMeleeCritRating);
export const DEFENSE_RATING = UnitStat.fromStat(Stat.StatDefenseRating);

// Every fixture sweep goes this far, in steps of 10 points.
const SWEEP_RANGE = 100;

// In points, as `dpsAt` reads a hit sweep's total.
const HIT_CAP = 150;
const DPS_PER_POINT = 2.1;

// DPS climbs until the cap and then flattens.
const dpsAt = (value: number) => 1180 + DPS_PER_POINT * Math.min(value, HIT_CAP) - 0.004 * (Math.min(value, HIT_CAP) - 80) ** 2;

type MetricsAt = (value: number, samples: number) => Record<StatSweepMetric, MetricSummary>;

const pointsFrom = (unitStat: UnitStat, base: number, samples: number, metricsAt: MetricsAt): StatSweepPoint[] => {
	const offsets = buildSweepOffsets(SWEEP_RANGE, 10);
	return sweepSteps(
		unitStat,
		offsets,
		offsets.map(offset => base + sweepBonus(unitStat, offset)),
	).map(step => ({ ...step, metrics: metricsAt(step.statValue, samples) }));
};

// A damage dealer: threat follows damage, and nothing is healed or taken.
const dealerMetrics =
	(dps: (value: number) => number): MetricsAt =>
	(value, n) => ({
		dps: { avg: dps(value), stdev: 450, n },
		hps: { avg: 0, stdev: 0, n },
		tps: { avg: dps(value) * 0.71, stdev: 320, n },
		dtps: { avg: 0, stdev: 0, n },
		tmi: { avg: 0, stdev: 0, n },
	});

// A tank whose damage taken and TMI fall as the stat rises.
const tankMetrics: MetricsAt = (value, n) => ({
	dps: { avg: 640 + 0.2 * value, stdev: 90, n },
	hps: { avg: 0, stdev: 0, n },
	tps: { avg: 1450 + 0.35 * value, stdev: 160, n },
	dtps: { avg: 1250 - 1.6 * value, stdev: 210, n },
	tmi: { avg: 18 - 0.03 * value, stdev: 4.5, n },
});

/** A ±100 hit sweep in steps of 10 from `base`, against a hit cap at 150. */
export const makeHitSweepPoints = (base: number, samples = 20_000): StatSweepPoint[] => pointsFrom(HIT_RATING, base, samples, dealerMetrics(dpsAt));

/** A ±100 crit sweep in steps of 10 from `base`, with no cap in reach. */
export const makeCritSweepPoints = (base: number, samples = 20_000): StatSweepPoint[] =>
	pointsFrom(
		CRIT_RATING,
		base,
		samples,
		dealerMetrics(value => 1300 + 1.1 * value),
	);

/** A ±100 defense sweep in steps of 10 from `base`, for a tank. */
export const makeDefenseSweepPoints = (base: number, samples = 20_000): StatSweepPoint[] => pointsFrom(DEFENSE_RATING, base, samples, tankMetrics);

const rangeLabel = (statLabel: string) => `${statLabel} ±${SWEEP_RANGE}`;

export const sweepSeries = (
	id: string,
	unitStat: UnitStat,
	statLabel: string,
	base: number,
	points: StatSweepPoint[],
	colorSlot = 0,
	label = rangeLabel(statLabel),
): StatSweepSeries => ({ id, label, colorSlot, unitStat, statLabel, baseStatValue: base, points });

const historyEntry = (
	id: string,
	statLabel: string,
	createdAt: number,
	overlaid: boolean,
	colorSlot?: number,
	metric: StatSweepMetric = 'dps',
): StatSweepHistoryEntry => ({ id, label: rangeLabel(statLabel), statLabel, createdAt, overlaid, colorSlot, metric });

/** Newest first: a four-stat sweep drawn whole, a one-stat sweep, and an older TPS sweep with one of its two runs drawn. */
export const SWEEP_HISTORY_BATCHES: SweepBatch<StatSweepHistoryEntry>[] = [
	{
		id: 'melee',
		runs: [
			historyEntry('crit', 'Crit', Date.UTC(2026, 9, 13, 14, 3), true, 0),
			historyEntry('haste', 'Haste', Date.UTC(2026, 9, 13, 14, 5), true, 1),
			historyEntry('arp', 'Armor Penetration', Date.UTC(2026, 9, 13, 14, 7), true, 2),
			historyEntry('expertise', 'Expertise', Date.UTC(2026, 9, 13, 14, 9), true, 3),
		],
	},
	{ id: 'hit', runs: [historyEntry('hit', 'Hit', Date.UTC(2026, 9, 12, 21, 40), false)] },
	{
		id: 'threat',
		runs: [
			historyEntry('strength', 'Strength', Date.UTC(2026, 9, 10, 18, 15), true, 4, 'tps'),
			historyEntry('agility', 'Agility', Date.UTC(2026, 9, 10, 18, 17), false, undefined, 'tps'),
		],
	},
];

/** One sweep step's lane, left over `iterations`, each metric moving with `dps`. TPS has the widest spread. */
export const makeSweepLane = (iterations: number, dps = 1000, tmi = dps / 100): StatSweepLane =>
	StatSweepLane.create({
		dps: { avg: dps, stdev: 100, n: iterations },
		hps: { avg: 10, stdev: 5, n: iterations },
		tps: { avg: 2 * dps, stdev: 400, n: iterations },
		dtps: { avg: 3000 - dps, stdev: 300, n: iterations },
		tmi: { avg: tmi, stdev: 2, n: iterations },
	});

/** One lane of a stat's run, as the fake sim reads it off the request. */
export interface SweepLaneRun {
	request: StatSweepRequest;
	lane: number;
	/** The count without a target, 1,000 with one. */
	iterations: number;
	seed: number;
	/** The first player's bonus stats, the step's offset included. */
	bonusStats: Stats;
	/** The lane's own progress, which the fake reads across the stat's lanes, and the stat's ± so far when it has one. */
	onProgress: (progress: Pick<ProgressMetrics, 'completedIterations'> & Partial<Pick<ProgressMetrics, 'precisionError'>>) => void;
}

/** One DPS per bonus point of Strength or Agility, so every step's DPS differs. */
export const sweepStepDps = ({ bonusStats }: Pick<SweepLaneRun, 'bonusStats'>) =>
	1000 + bonusStats.getStat(Stat.StatStrength) + bonusStats.getStat(Stat.StatAgility);

export interface StatSweepHostParts {
	/** Each lane in lane order, one after another. An error ends the stat's run with the lanes before it. */
	simulateLane?: (lane: SweepLaneRun) => Promise<StatSweepLane | ErrorOutcome>;
	abortType?: (typeMask: number) => Promise<void>;
	simDisabled?: boolean;
	showPowerTools?: boolean;
}

export interface StatSweepHostFixture {
	host: IndividualSimHost<any>;
	store: SimStore;
	settings: StatSweepSettings;
}

const firstPlayerBonus = (raid: RaidProto | undefined) => Stats.fromProto(raid!.parties[0].players[0].bonusStats);

// A stat's run as the sim reports it: its lanes one after another, the iterations across every lane, the lanes that
// left so far with every message, with a target the target and the ± a lane last reported, and last a message that
// carries the result alone.
const runStat = async (request: StatSweepRequest, onProgress: (progress: ProgressMetrics) => void, simulateLane: StatSweepHostParts['simulateLane'] & {}) => {
	const finish = (result: StatSweepResult) => {
		onProgress(ProgressMetrics.create({ finalSweepResult: result }));
		return result;
	};
	const options = request.baseRequest!.simOptions!;
	const iterations = request.target ? 1000 : options.iterations;
	const total = iterations * request.bonusStats.length;
	const lanes: StatSweepLane[] = [];
	let precisionError = 0;
	for (const [lane, bonusStats] of request.bonusStats.entries()) {
		const report = (completedIterations: number) =>
			onProgress(
				ProgressMetrics.create({
					completedIterations,
					totalIterations: total,
					sweepLanes: StatSweepResult.create({ lanes }),
					precisionError,
					precisionTarget: request.target?.ci ?? 0,
				}),
			);
		const result = await simulateLane({
			request,
			lane,
			iterations,
			seed: Number(options.randomSeed),
			bonusStats: Stats.fromProto(bonusStats),
			onProgress: progress => {
				precisionError = progress.precisionError ?? precisionError;
				report(lane * iterations + progress.completedIterations);
			},
		});
		if (!('dropped' in result)) return finish(StatSweepResult.create({ lanes, error: result }));
		lanes.push(result);
		report((lane + 1) * iterations);
	}
	return finish(StatSweepResult.create({ lanes }));
};

/** A host for the stat sweep: a warrior weighing Strength and Agility with no stats of its own, so a step's totals are its bonus. */
export const makeStatSweepHost = ({ simulateLane, abortType, simDisabled = false, showPowerTools = false }: StatSweepHostParts = {}): StatSweepHostFixture => {
	const store = createSimStore();
	patchSlice(store, 'ui', { showPowerTools });
	const storage = new Map<string, string>();
	const env = { storage: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) } };
	seedKeyed(store, 'players', 0, { v: zeroVersions(PLAYER_FIELDS) } as never);
	const simulate = simulateLane ?? (async (lane: SweepLaneRun) => makeSweepLane(lane.iterations, sweepStepDps(lane)));
	const sim = {
		store,
		env,
		runs: new SimRuns(store, { abortType: abortType ?? (async () => {}) }),
		waitForInit: () => Promise.resolve(),
		getRunPrecision: () => ({ precisionMode: 'iterations', iterations: 1000, target: 0, maxIterationMultiplier: 0 }),
		raid: { getPlayer: () => null },
		getShowDamageMetrics: () => store.getState().ui.showDamageMetrics,
		getShowHealingMetrics: () => store.getState().ui.showHealingMetrics,
		getShowThreatMetrics: () => store.getState().ui.showThreatMetrics,
		makeRaidSimRequest: () =>
			RaidSimRequest.create({
				raid: { parties: [{ players: [{ bonusStats: new Stats().toProto() }] }] },
				simOptions: { iterations: 1000, randomSeed: 7n },
			}),
		computeRaidStats: async (raid: RaidProto) =>
			ComputeStatsResult.create({ raidStats: { parties: [{ players: [{ finalStats: firstPlayerBonus(raid).toProto() }] }] } }),
		statSweep: (request: StatSweepRequest, onProgress: (progress: ProgressMetrics) => void) => runStat(request, onProgress, simulate),
	};
	const player = {
		storeKey: 0,
		sim,
		getClass: () => Class.ClassWarrior,
		getSpec: () => Spec.SpecUnknown,
		getCurrentStats: () => PlayerStats.create(),
	};
	const settings = new StatSweepSettings(player as never, 'stat-sweep-fixture');
	const host = {
		player,
		sim,
		simDisabled,
		individualConfig: { epStats: [Stat.StatStrength, Stat.StatAgility], epPseudoStats: [], epReferenceStat: Stat.StatStrength },
	};
	return { host: host as never, store, settings };
};
