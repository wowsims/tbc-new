import { PrecisionOptions, type PrecisionText } from '@features/components/PrecisionOptions';
import { runningPrecisionLine } from '@features/results/model/target_precision';
import { EP_UNIT_STATS, isEpStat } from '@features/stat-weights/model/ep_unit_stats';
import i18n from '@i18n/config';
import { usePlayer, useSim, useSpecConfig } from '@sim/context/SimHostContext';
import { useDisplayMetrics } from '@sim/hooks/useDisplayMetrics';
import { useSimStore } from '@sim/hooks/useSimStore';
import { useStoreSubscribe } from '@sim/hooks/useStoreSubscribe';
import { Stats } from '@sim/proto/stats';
import { precisionRunnable } from '@sim/settings/precision';
import type { StatSweepSettings } from '@sim/settings/stat_sweep_settings';
import { SimRunKind, type StatSweepMetric } from '@sim/state/sim_store';
import { subscribeStatSweepChange } from '@sim/state/subscriptions';
import { Button } from '@ui-kit/Button';
import { Dialog } from '@ui-kit/Dialog';
import {
	HandleProgressStepList,
	type ProgressStepListHandle,
	ProgressTrackerDialog,
	type ProgressTrackerHandle,
	type ProgressTrackerProgress,
	TimeLeft,
} from '@ui-kit/ProgressTrackerDialog';
import { downloadString } from '@ui-kit/utils/dom';
import { type Ref, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';

import { useStatSweep } from '../../hooks/useStatSweep';
import { offeredSweepMetrics, shownSweepMetric, statSweepCsv, type StatSweepProgress, sweepStep } from '../../model/stat_sweep';
import { StatSweepChart } from '../StatSweepChart';
import { StatSweepHistory } from '../StatSweepHistory';
import { StatSweepPanel } from '../StatSweepPanel';

const t = (key: string, options: Record<string, unknown> = {}) => i18n.t(`sidebar.buttons.stat_sweep.${key}`, options);

const CSV_FILE_NAME = 'wowsims-stat-sweep.csv';

// The bar spans every stat, read out in iterations at the running stat's expected count. Before a stat has one it
// counts stats. The title names the running stat, and a Target ± run adds the running stat's ± and its target in the
// metric's unit.
const trackerProgress = (progress: StatSweepProgress, metric: StatSweepMetric, statLabel: string): ProgressTrackerProgress => {
	const { statCount, running, completed, iterationsPerStat } = progress;
	const scale = iterationsPerStat || 1;
	const title = t('progress', { stat: statLabel, current: running + 1, total: statCount });
	const precision = runningPrecisionLine(progress, i18n.t(`sidebar.results.metrics.${metric}.label`));
	return {
		title: precision ? `${title} · ${precision}` : title,
		current: completed * scale,
		total: statCount * scale,
	};
};

// The sweep the settings and the spec describe.
const useSweepSetup = (settings: StatSweepSettings) => {
	const player = usePlayer();
	const { epStats, epPseudoStats } = useSpecConfig();
	const displayMetrics = useDisplayMetrics(useSim());
	const metrics = useMemo(() => offeredSweepMetrics(displayMetrics), [displayMetrics]);

	const unitStats = useMemo(() => EP_UNIT_STATS.filter(stat => isEpStat(stat, { epStats, epPseudoStats: epPseudoStats ?? [] })), [epStats, epPseudoStats]);
	const statOptions = useMemo(() => unitStats.map(stat => ({ value: stat.getKey(), label: stat.getFullName(player.getClass()) })), [unitStats, player]);
	const values = useStoreSubscribe(subscribeStatSweepChange(settings), () => settings.values);
	const { stats: storedStats, range, step, showSpread, precisionMode, iterations, target, maxIterationMultiplier } = values;
	const precision = { precisionMode, iterations, target, maxIterationMultiplier };
	const metric = shownSweepMetric(values.metric, metrics);
	// The stored stats the spec offers, in the order offered, or the first one
	// offered when none is stored or none of them is offered. A cleared list stays empty.
	const selectedStats = useMemo(() => {
		if (storedStats?.length === 0) return [];
		const offered = unitStats.filter(stat => storedStats?.some(stored => stored.equals(stat)));
		return offered.length ? offered : unitStats.slice(0, 1);
	}, [unitStats, storedStats]);
	const selectedKeys = useMemo(() => selectedStats.map(stat => stat.getKey()), [selectedStats]);
	const labelOf = (key: string) => statOptions.find(option => option.value === key)?.label ?? '';
	// A picked stat that runs at more than the step entered says so.
	const stepNotes = selectedStats.flatMap(stat => {
		const runs = sweepStep(stat, step);
		return step > 0 && runs > step ? [t('min_step_note', { stat: labelOf(stat.getKey()), step: runs })] : [];
	});
	// A range or step of 0, or a range below a stat's step, would run only the current value.
	const runnable = selectedStats.length > 0 && step > 0 && selectedStats.every(stat => range >= sweepStep(stat, step)) && precisionRunnable(precision);
	return { player, unitStats, statOptions, metrics, metric, range, step, showSpread, precision, selectedStats, selectedKeys, labelOf, stepNotes, runnable };
};

interface StatSweepBodyHandle {
	run: () => void;
}

interface RunState {
	runnable: boolean;
	isRunning: boolean;
}

interface StatSweepBodyProps {
	settings: StatSweepSettings;
	ref: Ref<StatSweepBodyHandle>;
	onRunStateChange: (state: RunState) => void;
}

const precisionTextFor =
	(metric: StatSweepMetric): PrecisionText =>
	key =>
		t(`precision.${key}`, { metric: i18n.t(`sidebar.results.metrics.${metric}.label`) });

// The dialog's popup mounts this on open and drops it once the close transition ends, so the setup is read, the history
// loads and a run goes only while the dialog shows.
const StatSweepBody = ({ settings, ref, onRunStateChange }: StatSweepBodyProps) => {
	const { player, unitStats, statOptions, metrics, metric, range, step, showSpread, precision, selectedStats, selectedKeys, labelOf, stepNotes, runnable } =
		useSweepSetup(settings);
	const progressRef = useRef<ProgressTrackerHandle>(null);
	const statListRef = useRef<ProgressStepListHandle>(null);
	const secondsRemaining = useRef<number>(undefined);
	const sweep = useStatSweep();
	const defaultIterations = useSimStore('iterations');

	useEffect(() => onRunStateChange({ runnable, isRunning: sweep.isRunning }), [onRunStateChange, runnable, sweep.isRunning]);

	useImperativeHandle(ref, () => ({
		run: () => {
			if (!runnable) return;
			const finalStats = player.getCurrentStats()?.finalStats;
			const totals = finalStats ? Stats.fromProto(finalStats) : null;
			const labels = selectedKeys.map(labelOf);
			secondsRemaining.current = undefined;
			sweep
				.run(
					{
						stats: selectedStats.map(unitStat => ({
							unitStat,
							label: t('run_label', { stat: labelOf(unitStat.getKey()), range }),
							baseStatValue: totals?.getUnitStat(unitStat) ?? 0,
						})),
						range,
						step,
						metric,
						precision,
						batchLabel: t('batch_label', { stats: labels.join(', '), range }),
					},
					progress => {
						secondsRemaining.current = progress.secondsRemaining;
						progressRef.current?.setProgress(trackerProgress(progress, metric, labels[progress.running] ?? ''));
						statListRef.current?.setRunning(progress.running);
					},
				)
				.catch(console.error);
		},
	}));

	const onExportCsv = sweep.series.some(run => run.points.length) ? () => downloadString(statSweepCsv(sweep.series), CSV_FILE_NAME, 'text/csv') : undefined;

	return (
		<>
			<StatSweepPanel
				settings={settings}
				statOptions={statOptions}
				stats={selectedKeys}
				onStatsChange={keys => settings.set({ stats: unitStats.filter(stat => keys.includes(stat.getKey())) })}
				stepNotes={stepNotes}
				precision={
					<PrecisionOptions
						model={settings}
						storeSubscribe={subscribeStatSweepChange}
						precisionMode={precision.precisionMode}
						defaultIterations={defaultIterations}
						idPrefix="stat-sweep-precision"
						text={precisionTextFor(metric)}
						maxDecimalDigits={2}
						disabled={sweep.isRunning}
					/>
				}
				chart={
					<StatSweepChart
						series={sweep.series}
						metric={metric}
						metrics={metrics}
						onMetricChange={metric => settings.set({ metric })}
						showSpread={showSpread}
						onShowSpreadChange={showSpread => settings.set({ showSpread })}
					/>
				}
				history={
					<StatSweepHistory batches={sweep.historyBatches} onOverlayChange={sweep.setOverlaid} onDelete={sweep.remove} onExportCsv={onExportCsv} />
				}
				running={sweep.isRunning}
			/>
			{sweep.isRunning && (
				<ProgressTrackerDialog
					ref={progressRef}
					open
					testId="stat-sweep-progress-dialog"
					title={t('title')}
					state={{ stage: 'running' }}
					hasProgressBar
					belowBar={<HandleProgressStepList ref={statListRef} labels={selectedKeys.map(labelOf)} />}
					afterElapsed={<TimeLeft secondsRemaining={() => secondsRemaining.current} />}
					onCancel={sweep.cancel}
				/>
			)}
		</>
	);
};

export interface StatSweepDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	settings: StatSweepSettings;
}

/** Closing it cancels a run. */
export const StatSweepDialog = ({ open, onOpenChange, settings }: StatSweepDialogProps) => {
	const sim = useSim();
	const bodyRef = useRef<StatSweepBodyHandle>(null);
	const [runState, setRunState] = useState<RunState>({ runnable: false, isRunning: false });

	return (
		<Dialog
			open={open}
			onOpenChange={next => {
				if (!next) sim.runs.abort(SimRunKind.StatSweep).catch(console.error);
				onOpenChange(next);
			}}
			testId="stat-sweep-dialog"
			size="xl"
			scrollContents
			title={t('title')}
			footer={
				<Button
					variant="primary"
					data-testid="stat-sweep-run"
					disabled={runState.isRunning || !runState.runnable}
					onClick={() => bodyRef.current?.run()}>
					{t('run')}
				</Button>
			}>
			<StatSweepBody ref={bodyRef} settings={settings} onRunStateChange={setRunState} />
		</Dialog>
	);
};
