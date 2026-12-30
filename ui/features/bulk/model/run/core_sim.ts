import { type BulkMetricResult, BulkRankingStep, BulkSettings, DistributionMetrics, ProgressMetrics } from '@generated/proto/api';
import i18n from '@i18n/config';
import { BulkSimReforgeCacheProgress } from '@sim/bulk/reforge_cache';
import { BulkSimOverrides, TopGearResult } from '@sim/bulk/types';
import { bulkRankingStepName, cleanBulkDpsMetrics, getCoreBulkSimTrackingMetrics } from '@sim/bulk/utils';
import { Gear } from '@sim/proto/gear';
import { ReforgeOptimizeConfig } from '@sim/sim';
import type { IndividualSimHost } from '@sim/sim_host';
import { BULK_SIM_DEFAULT_TOP_RESULTS } from '@sim/wasm/bulk_sim/constants_auto_gen';

import { isGemsTick } from './progress';

export interface CoreBulkSimContext {
	simUI: IndividualSimHost<any>;
	throwIfBulkAborted: (signal: AbortSignal) => void;
	runWithBulkAbort: <T>(promise: Promise<T>, signal: AbortSignal) => Promise<T>;
	/** `startedAt` is when the run's current phase began: the gem optimizer's pre-pass, then the ranking. */
	setSimProgress: (progress: ProgressMetrics, title: string, startedAt: number) => void;
	setCacheRestoreProgress?: (progress: BulkSimReforgeCacheProgress) => void;
	setConstraintsProgress?: (checked: number, total: number) => void;
	debugOptimisationRound: (message: string, data?: unknown) => void;
}

export interface CoreBulkSimResult {
	/** Empty for a Builds request that kept no candidate, whose `baseline` is null. */
	referenceDpsMetrics: DistributionMetrics;
	/** The baseline's metrics but the ranked one. */
	referenceOtherMetrics?: BulkMetricResult[];
	/**
	 * The gear the baseline ran in and the candidate it is, -1 for the sent baseline. A Builds request takes it from its
	 * candidates, and it is null when the gem pre-pass and the stat constraints kept none, so nothing ran.
	 */
	baseline: TopGearResult | null;
	topGearResults: TopGearResult[];
	// Candidates dropped for failing a stat constraint, before any of them were simmed, out of the
	// candidates the check examined.
	skippedByConstraints: number;
	checkedByConstraints: number;
	/** Iterations per displayed result, the count the ranking's last step ran to, or 0 when no step ran. Each row's own count is its `dpsMetrics.aggregatorData.n`. */
	iterations: number;
	metrics: Record<string, string | number>;
}

/**
 * The progress dialog's title: the candidates still in the narrow step and the shown rows they narrow to, then the shown
 * rows being sorted. It reads sorting once a report of the run carried order counts (`sorting`), while candidates
 * outside the shown rows still run: those count as open pairs. Go sends the counts only while the rows meet the target,
 * so the title keeps sorting when they fall back to 0. A narrow-step report with no more candidates left than the
 * shown rows, as at the cap, reads sorting too. A rank to the baseline names the selected items it compares with the
 * current gear, which a ring or a one-hander makes two candidates of, and its candidates on a request with no items.
 * Lane 0 is the baseline.
 */
const bulkRankingStepTitle = (
	{ rankingStep, totalSims, completedSims }: ProgressMetrics,
	sorting: boolean,
	bulkSettings: BulkSettings | undefined,
	{ topResults = BULK_SIM_DEFAULT_TOP_RESULTS, rankToBaseline }: BulkSimOverrides,
): string => {
	const candidates = Math.max(0, totalSims - 1);
	const left = Math.max(0, totalSims - completedSims - 1);
	if (!candidates) return i18n.t('bulk_tab.progress.baseline_round');
	if (rankToBaseline) return i18n.t('bulk_tab.progress.drops_step', { count: bulkSettings?.items.length || candidates });
	const goal = Math.min(topResults || candidates, candidates);
	switch (bulkRankingStepName(rankingStep)) {
		case 'narrow':
			return sorting || left <= goal ? i18n.t('bulk_tab.progress.sort_step', { count: goal }) : i18n.t('bulk_tab.progress.narrow_step', { left, goal });
		case 'sort':
			return i18n.t('bulk_tab.progress.sort_step', { count: goal });
		default:
			return i18n.t('bulk_tab.progress.refining_rounds');
	}
};

export async function runCoreBulkSim(
	context: CoreBulkSimContext,
	gearSets: Gear[],
	signal: AbortSignal,
	reforgeConfig?: ReforgeOptimizeConfig,
	bulkSettings?: BulkSettings,
	overrides: BulkSimOverrides = {},
): Promise<CoreBulkSimResult> {
	context.throwIfBulkAborted(signal);
	context.debugOptimisationRound('core bulk sim started', {
		gearSets: gearSets.length,
	});

	let reforging: boolean | undefined;
	let phaseStartedAt = new Date().getTime();
	let sorting = false;
	const updateProgress = (progress: ProgressMetrics) => {
		if (progress.rankingStep === BulkRankingStep.BulkRankingStepConstraints) {
			context.setConstraintsProgress?.(progress.completedSims, progress.totalSims);
			return;
		}
		sorting ||= progress.totalPairs > 0;
		if (progress.totalIterations <= 0) return;
		const isReforge = isGemsTick(progress);
		if (isReforge !== reforging) {
			reforging = isReforge;
			phaseStartedAt = new Date().getTime();
		}

		const title = isReforge ? i18n.t('bulk_tab.progress.reforging_iteration_rounds') : bulkRankingStepTitle(progress, sorting, bulkSettings, overrides);
		context.setSimProgress(progress, title, phaseStartedAt);
	};

	const result = await context.runWithBulkAbort(
		context.simUI.sim.runBulkSim(
			gearSets,
			updateProgress,
			reforgeConfig,
			bulkSettings,
			progress => context.setCacheRestoreProgress?.(progress),
			signal,
			overrides,
		),
		signal,
	);
	if (!result || (result && 'type' in result)) {
		throw new Error(result?.message);
	}
	const ranked = !!result.baseline?.dpsMetrics;
	if (!ranked && !overrides.baselineFromCandidates) {
		throw new Error(i18n.t('bulk_tab.notifications.no_baseline_results'));
	}

	const topGearResults = result.topResults
		.filter(topResult => topResult.gear && topResult.dpsMetrics)
		.map(topResult => ({
			candidateIndex: topResult.candidateIndex,
			gear: context.simUI.sim.db.lookupEquipmentSpec(topResult.gear!),
			dpsMetrics: cleanBulkDpsMetrics(topResult.dpsMetrics!),
			pairedErrorToBaseline: topResult.pairedErrorToBaseline,
			pairedDiffToBaseline: topResult.pairedDiffToBaseline,
			tieGroup: topResult.tieGroup,
			otherMetrics: topResult.otherMetrics,
		}));

	context.debugOptimisationRound('core bulk sim complete', {
		durationSeconds: result.timings?.totalSeconds ?? 0,
		gearSets: gearSets.length,
		stepMetrics: result.stepMetrics,
		topGearResults: topGearResults.map((topResult, index) => ({
			rank: index + 1,
			avg: topResult.dpsMetrics.avg,
			stdev: topResult.dpsMetrics.stdev,
		})),
	});

	return {
		referenceDpsMetrics: result.baseline?.dpsMetrics ?? DistributionMetrics.create(),
		referenceOtherMetrics: result.baseline?.otherMetrics,
		baseline: ranked
			? {
					candidateIndex: result.baseline!.candidateIndex,
					gear: context.simUI.sim.db.lookupEquipmentSpec(result.baseline!.gear!),
					dpsMetrics: result.baseline!.dpsMetrics!,
				}
			: null,
		topGearResults,
		skippedByConstraints: result.skippedByConstraints,
		checkedByConstraints: result.checkedByConstraints,
		iterations: result.stepMetrics.at(-1)?.iterations ?? 0,
		metrics: getCoreBulkSimTrackingMetrics(result),
	};
}
