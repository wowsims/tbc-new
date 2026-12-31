import type { ProgressMetrics } from '@generated/proto/api';
import i18n from '@i18n/config';
import type { SimResult } from '@sim/proto/sim_result';
import { isPrecisionRun } from '@sim/settings/precision';
import { formatToNumber, formatToPercent } from '@sim/utils/format';

const formatPrecision = (value: number, digits = 2) => formatToNumber(value, { minimumFractionDigits: digits, maximumFractionDigits: digits });
// A target keeps the decimals it was entered with, from the result line's two to the stat weights field's four.
const targetDigits = (target: number) => Math.min(4, Math.max(2, (String(target).split('.')[1] ?? '').length));

// A tick's total is a forecast of the run's end past the presim, and in a Target ± run only once its rule has decided and
// carries a ±, or its blocks' spread forecasts the total ahead of that: before either the total is the cap.
export const hasKnownTotal = (progress: ProgressMetrics): boolean =>
	!progress.presimRunning && (progress.precisionTarget <= 0 || progress.precisionError > 0 || progress.projectedIterations > 0);

// The ± leads, so a truncated line keeps it and the cap mark beside it. The numbers take the page's number format.
export const finishedPrecisionLine = ({ request, result }: SimResult): string | undefined => {
	if (!isPrecisionRun(request.simOptions)) return undefined;
	const capReached = result.errorPct > request.simOptions!.precision!.targetErrorPct;
	return i18n.t(capReached ? 'sidebar.precision.result_cap_reached' : 'sidebar.precision.result', {
		iterations: formatToNumber(result.iterationsDone),
		error: formatPrecision(result.errorPct),
	});
};

// A running ± takes one decimal more than its target, so it reads as still above a target it rounds to.
const precisionErrorText = (error: number, target: number) => formatPrecision(error, targetDigits(target) + 1);

/** A Target ± run's ± and target, in percent or in `unit`. It is the target alone with no ± (0), and undefined with no target. */
export const runningPrecisionLine = ({ precisionError, precisionTarget }: Pick<ProgressMetrics, 'precisionError' | 'precisionTarget'>, unit?: string) => {
	if (!(precisionTarget > 0)) return undefined;
	const target = formatPrecision(precisionTarget, targetDigits(precisionTarget));
	const key = unit === undefined ? 'sidebar.precision.running' : 'sidebar.precision.running_unit';
	if (!(precisionError > 0)) return i18n.t(`${key}_target`, { target, unit });
	return i18n.t(key, { error: precisionErrorText(precisionError, precisionTarget), target, unit });
};

/** Rounded down, so it reads 100% only at the end. */
export const percentDone = (fraction: number) => formatToPercent(Math.floor(fraction * 100), { maximumFractionDigits: 0 });

/**
 * A Target ± run's readout while it goes: with power tools its ± against the target. Without them the target is not the
 * user's to set, so it reads how far the run is, its completed iterations over its total, or "calculating" before it
 * has a total. Undefined with no target.
 */
export const runningReadout = (
	progress: Pick<ProgressMetrics, 'precisionError' | 'precisionTarget' | 'completedIterations' | 'totalIterations'>,
	powerTools: boolean,
	unit?: string,
) => {
	if (powerTools || !(progress.precisionTarget > 0)) return runningPrecisionLine(progress, unit);
	if (!(progress.totalIterations > 0)) return i18n.t('sidebar.results.progress.calculating');
	return percentDone(progress.completedIterations / progress.totalIterations);
};
