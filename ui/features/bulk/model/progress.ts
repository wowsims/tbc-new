import { runningPrecisionLine } from '@features/results/model/target_precision';
import { BulkRankingStep, ProgressMetrics } from '@generated/proto/api';
import i18n from '@i18n/config';
import { formatToNumber } from '@sim/utils/format';

export interface BulkProgress {
	stage: string;
	title: string;
	current?: number;
	total?: number;
	secondsRemaining?: number;
	/** Only the sim stages carry these, and only with power tools; the candidate stages report a time estimate alone. */
	iterations?: { completed: number; total: number };
	/** With a Target ±, the ranking's ± and its target, then its settled pairs once the rows meet the target. */
	precision?: string;
}

export interface CandidateGearProgressInput {
	completed?: number;
	total?: number;
	title?: string;
	stage?: string;
	startedAt?: number;
	now: number;
}

export const candidateGearProgress = ({
	completed,
	total,
	title = i18n.t('bulk_tab.progress.building_candidate_gear_sets'),
	stage = 'preparing',
	startedAt,
	now,
}: CandidateGearProgressInput): BulkProgress => {
	if (completed === undefined || total === undefined) return { stage, title };

	const secondsRemaining = startedAt !== undefined && completed > 0 ? ((now - startedAt) / 1000 / completed) * Math.max(0, total - completed) : undefined;
	return { stage, title, current: completed, total, secondsRemaining };
};

export const constraintsProgress = (checked: number, total: number): BulkProgress => ({
	stage: 'constraints',
	title: i18n.t('bulk_tab.progress.checking_constraints'),
	current: checked,
	total,
});

/**
 * Null where there is no update to report: an unusable estimate leaves the last frame up. The bar reads the run's
 * completed iterations over its total. The ranking's runner lowers that total to hold the fraction shown while its rule's
 * projection rises, so the time left reads the projection itself. The iterations and the ranking's ± are power tools.
 */
export const simProgress = (progress: ProgressMetrics, title: string, startedAt: number, now: number, powerTools: boolean): BulkProgress | null => {
	const { completedIterations, totalIterations, projectedIterations } = progress;
	const expected = projectedIterations > completedIterations ? projectedIterations : totalIterations;
	const elapsedSeconds = (now - startedAt) / 1000;
	const secondsRemaining = completedIterations > 0 ? (elapsedSeconds / completedIterations) * Math.max(0, expected - completedIterations) : 0;

	if (isNaN(secondsRemaining)) return null;

	return {
		stage: progress.rankingStep == BulkRankingStep.BulkRankingStepReforge ? 'reforging' : 'sim',
		title,
		current: completedIterations,
		total: totalIterations,
		secondsRemaining,
		iterations: powerTools ? { completed: completedIterations, total: totalIterations } : undefined,
		precision: powerTools ? rankingPrecisionLine(progress) : undefined,
	};
};

// Once the rows meet the Target ± the ranking runs on until their order is clear, and the Go rule sends the order's
// counts only from then.
const rankingPrecisionLine = (progress: ProgressMetrics) =>
	progress.totalPairs > 0
		? i18n.t('sidebar.precision.running_order', { settled: formatToNumber(progress.settledPairs), total: formatToNumber(progress.totalPairs) })
		: runningPrecisionLine(progress);
