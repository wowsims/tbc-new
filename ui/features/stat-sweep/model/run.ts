import { ErrorOutcomeType, type Raid as RaidProto, type StatSweepLane, StatSweepRequest, StatSweepTarget } from '@generated/proto/api';
import type { Spec } from '@generated/proto/common';
import i18n from '@i18n/config';
import { saveRun, type StatSweepRecord } from '@sim/cache/stat_sweep_history';
import { Stats, type UnitStat } from '@sim/proto/stats';
import { PRECISION_METRICS } from '@sim/settings/display_metrics';
import type { PrecisionSettings } from '@sim/settings/precision';
import { type Sim, SimError, withoutUserErrorMark } from '@sim/sim';
import { SimRunKind, type StatSweepMetric } from '@sim/state/sim_store';
import { randomUUID } from '@sim/utils/misc';
import { generateRequestId } from '@sim/workers/worker_pool';
import { toastManager } from '@ui-kit/Toast';
import { SimRequest } from '@worker/types';

import { trackEvent, trackSimOutcome } from '../../../tracking/utils';
import { SERIES_SLOT_COUNT } from './colors';
import {
	advanceSweepProgress,
	buildSweepOffsets,
	startSweepProgress,
	type StatSweepProgress,
	sweepBonus,
	sweepStatRun,
	sweepStep,
	sweepSteps,
	sweepWalk,
} from './stat_sweep';

export interface StatSweepDeps {
	sim: Sim;
	specId: Spec;
}

export interface StatSweepStatArgs {
	unitStat: UnitStat;
	label: string;
	/** The stat's current total. */
	baseStatValue: number;
}

export interface StatSweepArgs {
	/** Run one after another, each on its own and saved as its own run. */
	stats: StatSweepStatArgs[];
	/** In points. */
	range: number;
	/** In points. A stat whose least step is larger runs at that (sweepStep). */
	step: number;
	/** Sizes Target ±. */
	metric: StatSweepMetric;
	precision: PrecisionSettings;
	/** The first stat's colour slot. Each stat after it takes the next one. */
	firstColorSlot: number;
	/** Saved on every run of the sweep, with one batch id the sweep draws. */
	batchLabel: string;
}

export interface StatSweepCallbacks {
	onProgress: (progress: StatSweepProgress) => void;
	/** A stat's run as it starts and as its steps' points arrive. */
	onRunUpdate: (run: StatSweepRecord) => void;
	/** A stat's run once it ends. One with no finished step is not saved. */
	onRunEnd: (run: StatSweepRecord) => void;
}

// A copy of `raid` that shares everything but the first player's bonus stats.
const withFirstPlayerBonus = (raid: RaidProto, bonusStats: Stats): RaidProto => {
	const [party, ...parties] = raid.parties;
	const [player, ...players] = party.players;
	return { ...raid, parties: [{ ...party, players: [{ ...player, bonusStats: bonusStats.toProto() }, ...players] }, ...parties] };
};

/**
 * Sweeps each stat in turn, as one stat sweep run that a stat sweep abort or an abort of every request stops. Each stat
 * is one run whose lanes are its steps, built from the setup as the sweep starts, and every lane of every stat starts at
 * its seed, so the steps differ only by the stat. A step's point shows once its lane leaves, and a stat's run is saved
 * as it ends.
 */
export function runStatSweep({ sim, specId }: StatSweepDeps, args: StatSweepArgs, { onProgress, onRunUpdate, onRunEnd }: StatSweepCallbacks): Promise<void> {
	const { precision, metric } = args;
	const aborting = () => sim.runs.isAborting(SimRunKind.StatSweep);

	return sim.runs.start(SimRunKind.StatSweep, async () => {
		trackEvent({ action: 'sim', category: 'stat_sweep', label: 'start', value: args.stats.length });
		const runStartedAt = Date.now();
		let cancelled = false;
		let failure: string | undefined;
		// Set when a run comes back aborted though the sweep itself was not cancelled, as when another run aborts every request.
		let stoppedElsewhere = false;
		try {
			await sim.waitForInit();
			const base = sim.makeRaidSimRequest();
			const ownBonus = Stats.fromProto(base.raid!.parties[0].players[0].bonusStats);
			const iterations = precision.iterations || sim.getRunPrecision().iterations;
			const target =
				precision.precisionMode === 'target'
					? StatSweepTarget.create({ ci: precision.target, maxIterationMultiplier: precision.maxIterationMultiplier })
					: undefined;
			const bonusAt = (unitStat: UnitStat, bonus: number) => ownBonus.add(new Stats().withUnitStat(unitStat, bonus));
			const batchId = randomUUID();
			const startedAt = Date.now();
			// A Target ± sweep shows its target from the start. Each stat starts with no ± of its own, as the progress title
			// names the stat beside it.
			let progress: StatSweepProgress = {
				...startSweepProgress(args.stats.length),
				precisionTarget: target?.ci ?? 0,
			};
			onProgress(progress);
			for (const [statIndex, { unitStat, label, baseStatValue }] of args.stats.entries()) {
				if (aborting()) {
					cancelled = true;
					break;
				}
				if (statIndex > 0) {
					progress = { ...progress, running: statIndex, precisionError: 0 };
					onProgress(progress);
				}
				const record: StatSweepRecord = {
					id: randomUUID(),
					createdAt: Date.now(),
					specId,
					label,
					colorSlot: (args.firstColorSlot + statIndex) % SERIES_SLOT_COUNT,
					unitStat: unitStat.toJson(),
					metric,
					baseStatValue,
					points: [],
					batchId,
					batchLabel: args.batchLabel,
				};
				onRunUpdate(record);
				let finished = record;
				let stopped = false;
				try {
					const offsets = buildSweepOffsets(args.range, sweepStep(unitStat, args.step));
					// The stat's totals as it starts, so one stat's stat computations are in flight at a time.
					const totals = await Promise.all(
						offsets.map(async offset => {
							if (offset === 0) return baseStatValue;
							const result = await sim.computeRaidStats(withFirstPlayerBonus(base.raid!, bonusAt(unitStat, sweepBonus(unitStat, offset))));
							if (result.errorResult) throw new SimError(result.errorResult);
							return Stats.fromProto(result.raidStats!.parties[0].players[0].finalStats).getUnitStat(unitStat);
						}),
					);
					const walk = sweepWalk(sweepSteps(unitStat, offsets, totals));
					const show = (lanes: readonly StatSweepLane[]) => {
						const { points, cappedStep } = sweepStatRun(walk, lanes);
						if (points.length === finished.points.length && cappedStep?.offset === finished.capped?.offset) return;
						finished = { ...record, points, ...(cappedStep && { capped: { offset: cappedStep.offset, bonus: cappedStep.bonus } }) };
						onRunUpdate(finished);
					};
					if (aborting()) {
						cancelled = true;
						break;
					}
					const result = await sim.statSweep(
						StatSweepRequest.create({
							baseRequest: {
								...base,
								requestId: generateRequestId(SimRequest.statSweepAsync),
								simOptions: { ...base.simOptions!, iterations, debugFirstIteration: false, useLabeledRands: true },
							},
							bonusStats: walk.map(step => bonusAt(unitStat, step.bonus).toProto()),
							upwardLanes: walk.filter(step => step.offset >= 0).length,
							metric: PRECISION_METRICS[metric],
							target,
						}),
						({ completedIterations, totalIterations, sweepLanes, precisionError, precisionTarget, finalSweepResult }) => {
							if (sweepLanes) show(sweepLanes.lanes);
							progress = advanceSweepProgress(progress, statIndex, completedIterations, totalIterations, (Date.now() - startedAt) / 1000);
							if (!finalSweepResult) progress = { ...progress, precisionError, precisionTarget };
							onProgress(progress);
						},
					);
					show(result.lanes);
					if (result.error?.type === ErrorOutcomeType.ErrorOutcomeAborted) {
						stopped = true;
						cancelled = true;
						if (!aborting()) stoppedElsewhere = true;
					} else if (result.error) {
						throw new SimError(result.error.message);
					}
				} finally {
					onRunEnd(finished);
					if (finished.points.length) saveRun(finished).catch(console.error);
				}
				if (stopped) break;
			}
		} catch (error: any) {
			console.error(error);
			failure = String(error?.message ?? error);
			toastManager.add({ variant: 'error', body: withoutUserErrorMark(error?.message ?? '') || 'Something went wrong running the stat sweep.' });
		}
		trackSimOutcome('stat_sweep', failure !== undefined ? 'error' : cancelled ? 'cancel' : 'complete', runStartedAt, failure);
		if (stoppedElsewhere) toastManager.add({ variant: 'info', body: i18n.t('sidebar.buttons.stat_sweep.stopped') });
	});
}
