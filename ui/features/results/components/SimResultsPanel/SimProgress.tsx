import type { ProgressMetrics } from '@generated/proto/api';
import i18n from '@i18n/config';
import { useSim } from '@sim/context/SimHostContext';
import { useDisplayMetrics } from '@sim/hooks/useDisplayMetrics';
import { useLayoutEffect, useRef } from 'react';

import { hasKnownTotal, runningPrecisionLine } from '../../model/target_precision';
import type { ResultsPanelStore } from './results_panel_store';

export interface SimProgressProps {
	panel: ResultsPanelStore;
}

/**
 * The counter: the presim caption, a count, or a Target ± run's ± against its target, with "calculating" until the run
 * has its first ± or a total its blocks forecast. Only a count, or the presim before one, reads as iterations complete.
 */
const counterOf = (progress: ProgressMetrics): { text: string; isCount: boolean } => {
	if (progress.presimRunning) return { text: i18n.t('sidebar.results.progress.presim_running'), isCount: true };
	if (progress.precisionTarget > 0) {
		if (!hasKnownTotal(progress) || !(progress.precisionError > 0)) return { text: i18n.t('sidebar.results.progress.calculating'), isCount: false };
		return { text: runningPrecisionLine(progress)!, isCount: false };
	}
	return { text: `${progress.completedIterations} / ${progress.totalIterations}`, isCount: true };
};

/** The numbers are `textContent` writes off the store's progress listener, never renders: the callback fires up to ten times a second. */
export const SimProgress = ({ panel }: SimProgressProps) => {
	const { damage: showDamage, healing: showHealing } = useDisplayMetrics(useSim());
	const dps = useRef<HTMLSpanElement>(null);
	const hps = useRef<HTMLSpanElement>(null);
	const counter = useRef<HTMLSpanElement>(null);
	const counterLabel = useRef<HTMLSpanElement>(null);

	useLayoutEffect(() => {
		const write = (progress: ProgressMetrics) => {
			if (dps.current) dps.current.textContent = progress.dps.toFixed(2);
			if (hps.current) hps.current.textContent = progress.hps.toFixed(2);
			const { text, isCount } = counterOf(progress);
			if (counter.current) counter.current.textContent = text;
			if (counterLabel.current) counterLabel.current.textContent = isCount ? i18n.t('sidebar.results.progress.iterations_complete') : '';
		};
		// The tick that mounted this block carried the first numbers; without this read the panel stays blank until tick two.
		if (panel.latestProgress) write(panel.latestProgress);
		return panel.onProgress(write);
	}, [panel]);

	return (
		<div data-testid="results-sim" className="text-center">
			{showDamage && (
				<div data-testid="results-sim-dps" className="font-bold">
					<span ref={dps} data-testid="topline-result-avg" className="text-2xl" />
				</div>
			)}
			{showHealing && (
				<div className="font-bold" data-testid="results-sim-hps">
					<span ref={hps} data-testid="topline-result-avg" className="text-2xl" />
				</div>
			)}
			<div>
				<span ref={counter} className="tabular-nums" />
				<br />
				<span ref={counterLabel}>{i18n.t('sidebar.results.progress.iterations_complete')}</span>
			</div>
		</div>
	);
};
