import { runningPrecisionLine } from '@features/results/model/target_precision';
import { BulkRankingStep, ProgressMetrics } from '@generated/proto/api';
import i18n from '@i18n/config';
import { formatToNumber } from '@sim/utils/format';
import { timeRemainingAtRate } from '@sim/utils/math';

export interface BulkRequestIterations {
	/** What the request is expected to sim, `estimateBulkSimIterations` of its candidates. */
	expected: number;
	/** How far the request is, 0 to 1. */
	fraction: number;
}

/** A tick of the gem optimizer's pre-pass, which counts gear sets where a ranking tick counts iterations. */
export const isGemsTick = ({ rankingStep }: ProgressMetrics): boolean => rankingStep === BulkRankingStep.BulkRankingStepReforge;

/**
 * How far the request's ranking is, 0 to 1: its run's completed iterations over its total, which a gem optimizer tick
 * leaves alone. The runner holds the fraction it shows, and a tick that would read lower changes nothing, so this never
 * falls.
 */
export const requestIterationsProgress = (request: BulkRequestIterations, metrics: ProgressMetrics): number => {
	if (!isGemsTick(metrics) && metrics.totalIterations > 0)
		request.fraction = Math.max(request.fraction, Math.min(1, metrics.completedIterations / metrics.totalIterations));
	return request.fraction;
};

export interface BulkStepsTiming {
	/** Each step's bundle group, as its index in the batch's groups. */
	groups: readonly number[];
	/** The iterations each step's requests are expected to sim. */
	weights: readonly number[];
	/** How long each finished step took, in seconds, in step order. */
	seconds: readonly number[];
	/** 0-based index of the step in progress. */
	running: number;
	/** How far the running step is, 0 to 1, each of its requests weighted by the iterations it is expected to sim. It never moves back within a step. */
	progress: number;
	/** The running step's progress against its rule's projection, which falls when the projection rises: what the time left reads. */
	projectedProgress: number;
}

// A step costs what its bundle group cost under the latest encounter, scaled by their planned iterations: in a real
// batch one group took up to four times as long as another with the same plan.
/** The seconds left, or undefined until every bundle group has finished a step, which is after the first encounter. */
export const batchSecondsRemaining = ({ groups, weights, seconds, running, projectedProgress }: BulkStepsTiming): number | undefined => {
	const finished = seconds.length;
	if (!finished || running >= groups.length) return undefined;
	if (new Set(groups.slice(0, finished)).size < new Set(groups).size) return undefined;
	const predict = (step: number) => {
		const measured = groups.lastIndexOf(groups[step], finished - 1);
		return seconds[measured] * (weights[step] / weights[measured]);
	};
	let left = predict(running) * (1 - projectedProgress);
	for (let step = running + 1; step < groups.length; step++) left += predict(step);
	return left;
};

/** What a Drops run goes through, in order, as its progress dialog lists it. The gem optimizer and the stat constraints of the combined sets run inside `combined`. */
export type BulkDropsPhase = 'gems' | 'constraints' | 'compare' | 'combined';

/** The phases a Drops run has: `gems` with the gem optimizer, `constraints` with stat constraints, `combined` with Combined gain. */
export interface BulkDropsPhases {
	phases: readonly BulkDropsPhase[];
	/** 0-based index of the phase in progress. The ones before it are done. */
	running: number;
	/** How far the running phase is, 0 to 1. */
	progress: number;
}

export interface BulkProgress {
	stage: string;
	title: string;
	current?: number;
	total?: number;
	/** The bar's text in place of current/total. */
	readout?: string;
	secondsRemaining?: number;
	/** Only the sim stages carry these, and only with power tools; the candidate stages report a time estimate alone. */
	iterations?: { completed: number; total: number };
	/** With a Target ± and power tools, the ranking's ± and its target, then its settled pairs once the rows meet the target. It shows in place of the iterations. */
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

	const secondsRemaining = startedAt !== undefined ? timeRemainingAtRate((now - startedAt) / 1000, completed, total) : undefined;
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
	const secondsRemaining = timeRemainingAtRate((now - startedAt) / 1000, completedIterations, expected) ?? 0;

	if (isNaN(secondsRemaining)) return null;

	return {
		stage: isGemsTick(progress) ? 'reforging' : 'sim',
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
