import type { ProgressMetrics } from '@generated/proto/api';
import i18n from '@i18n/config';
import { useSim } from '@sim/context/SimHostContext';
import { useDisplayMetrics } from '@sim/hooks/useDisplayMetrics';
import { useUiStore } from '@sim/hooks/useUiStore';
import { ProgressTrackerBar } from '@ui-kit/ProgressTrackerDialog';
import { Spinner } from '@ui-kit/Spinner';
import clsx, { ClassValue } from 'clsx';
import { useLayoutEffect, useState } from 'react';

import { formatDurationSeconds, formatToNumber } from '../../../../sim/utils/format';
import { resultMetricLabel } from '../../model/sim_results';
import { hasKnownTotal, runningReadout } from '../../model/target_precision';
import type { ResultsPanelStore } from './results_panel_store';

export interface SimProgressProps {
	panel: ResultsPanelStore;
	className?: ClassValue;
}

const fractionDone = (progress: ProgressMetrics | null): number | undefined =>
	progress && hasKnownTotal(progress) && progress.totalIterations > 0 ? progress.completedIterations / progress.totalIterations : undefined;

/** None before a report has averages, which a presim's report carries none of. */
export const runningAverage = (progress: ProgressMetrics | null, metric: 'dps' | 'hps'): number | undefined =>
	progress?.completedIterations && (progress.dps || progress.hps) ? progress[metric] : undefined;

const readoutOf = (progress: ProgressMetrics | null, powerTools: boolean): string => {
	if (progress?.presimRunning) return i18n.t('sidebar.results.progress.presim_running');
	if (!progress?.completedIterations) return i18n.t('sidebar.results.progress.starting');
	// A Target ± run before its first ±: a count here would give way to the ± a moment later. With power tools the
	// readout waits for that ±, while a forecast ahead of it already moves the bar.
	const awaitsError = powerTools && progress.precisionTarget > 0 && !(progress.precisionError > 0);
	if (!hasKnownTotal(progress) || awaitsError) return i18n.t('sidebar.results.progress.calculating');
	return runningReadout(progress, powerTools) ?? `${formatToNumber(progress.completedIterations)} / ${formatToNumber(progress.totalIterations)}`;
};

interface ProgressMetricProps {
	metric: 'dps' | 'hps';
	value: number | undefined;
	compact: boolean;
}

const ProgressMetric = ({ metric, value, compact }: ProgressMetricProps) => (
	<div data-testid={`results-sim-${metric}`} className="text-left font-bold" data-size={compact ? 'sm' : 'md'}>
		<span data-testid="topline-result-avg" className={compact ? 'text-base' : 'text-2xl leading-none'}>
			{value === undefined ? '—' : value.toFixed(2)}
		</span>
		<span className="text-ui font-normal"> {resultMetricLabel(metric)}</span>
	</div>
);

/** The run's latest progress. Mount the caller with the run: it starts from the store's `latestProgress`, which a new run clears. */
export const useRunProgress = (panel: ResultsPanelStore) => {
	const [tick, setTick] = useState(() => ({ progress: panel.latestProgress, secondsRemaining: undefined as number | undefined }));
	useLayoutEffect(() => panel.onProgress(next => setTick({ progress: next, secondsRemaining: panel.secondsRemaining(next) })), [panel]);
	return { ...tick, fraction: fractionDone(tick.progress) };
};

/** Laid out like the finished run's summary, so the sidebar barely moves when the result replaces it. */
export const SimProgress = ({ panel, className }: SimProgressProps) => {
	const { damage: showDamage, healing: showHealing } = useDisplayMetrics(useSim());
	const { progress, secondsRemaining, fraction } = useRunProgress(panel);
	const powerTools = useUiStore('showPowerTools');

	return (
		<div data-testid="results-sim" className={clsx('flex w-full flex-col gap-2', className)}>
			<div className="flex items-center justify-between gap-2 text-sm" data-testid="results-progress-header">
				<span>{i18n.t('sidebar.results.progress.running')}</span>
				{!fraction ? (
					<Spinner size="xs" />
				) : (
					secondsRemaining !== undefined && (
						<span className="tabular-nums" data-testid="results-sim-time-remaining">
							{i18n.t('sidebar.results.progress.time_remaining', {
								time: formatDurationSeconds(secondsRemaining, { separatorStyle: 'colon', minimumUnit: 'minutes' }).padStart(5, '0'),
							})}
						</span>
					)
				)}
			</div>
			{showDamage && <ProgressMetric metric="dps" value={runningAverage(progress, 'dps')} compact={false} />}
			{showHealing && <ProgressMetric metric="hps" value={runningAverage(progress, 'hps')} compact={showDamage} />}
			<ProgressTrackerBar
				running
				pulse
				progress={fraction}
				readout={readoutOf(progress, powerTools)}
				className="w-full max-w-full"
				testId="results-sim-progress"
			/>
		</div>
	);
};
