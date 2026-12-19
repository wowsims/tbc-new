import { PrecisionOptions, type PrecisionText } from '@features/components/PrecisionOptions';
import { showsEpRatios } from '@features/results/model/sim_results';
import { runningReadout } from '@features/results/model/target_precision';
import { ErrorOutcomeType, type StatWeightsResult } from '@generated/proto/api';
import { Stat } from '@generated/proto/common';
import i18n from '@i18n/config';
import { useSimHost, useSpecConfig } from '@sim/context/SimHostContext';
import { useDisplayMetrics } from '@sim/hooks/useDisplayMetrics';
import { usePlayerStore } from '@sim/hooks/usePlayerStore';
import { useSimStore } from '@sim/hooks/useSimStore';
import { useStatWeights } from '@sim/hooks/useStatWeights';
import { useStoreSubscribe } from '@sim/hooks/useStoreSubscribe';
import { useUiStore } from '@sim/hooks/useUiStore';
import { Stats, UnitStat } from '@sim/proto/stats';
import { precisionRunnable } from '@sim/settings/precision';
import { STAT_WEIGHTS_PRECISION_DEFAULTS, type StatWeightActionSettings } from '@sim/settings/stat_weight_settings';
import { subscribePlayerField, subscribeStatWeightsChange } from '@sim/state/subscriptions';
import { Button } from '@ui-kit/Button';
import { Dialog } from '@ui-kit/Dialog';
import { Icon } from '@ui-kit/Icon';
import { ProgressTrackerDialog, type ProgressTrackerHandle, type ProgressTrackerState } from '@ui-kit/ProgressTrackerDialog';
import { toastManager } from '@ui-kit/Toast';
import { Tooltip } from '@ui-kit/Tooltip';
import { useCallback, useMemo, useRef, useState } from 'react';

import { trackEvent } from '../../../../tracking/utils';
import {
	calculateEp,
	combineScaledEpValues,
	combineScaledWeights,
	emptyStatWeightsResult,
	epWeightsWithoutExcluded,
	precisionRunOptions,
	runReferenceStat,
} from '../../model/ep_math';
import { visibleEpUnitStats } from '../../model/ep_unit_stats';
import { statsTableColumns } from '../../model/stats_table';
import { SavedEpWeights } from '../SavedEpWeights';
import { EpReferenceOptions } from './EpReferenceOptions';
import { type EpStatProgressHandle, HandleEpStatProgress } from './EpStatProgress';
import { EpWeightsOptions } from './EpWeightsOptions';
import { EpWeightsTable } from './EpWeightsTable';
import { StatsType } from './types';
import { buildEpColumns, EP_TOOLTIP_ID } from './utils';

const precisionText: PrecisionText = key => i18n.t(`sidebar.buttons.stat_weights.precision.${key}`);

export interface EpWeightsDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	settings: StatWeightActionSettings;
}

export const EpWeightsDialog = ({ open, onOpenChange, settings }: EpWeightsDialogProps) => {
	const host = useSimHost();
	const { player, sim } = host;
	const individualConfig = useSpecConfig();

	const epStats = individualConfig.epStats;
	const epReferenceStat = individualConfig.epReferenceStat;
	const epPseudoStats = useMemo(() => individualConfig.epPseudoStats || [], [individualConfig]);
	const epStatSet = useMemo(() => ({ epStats, epPseudoStats }), [epStats, epPseudoStats]);

	const [statsType, setStatsType] = useState<StatsType>(StatsType.Ep);
	const [showAllStats, setShowAllStats] = useState(false);
	// The options live in the dialog body, which unmounts on close, so their read-back source is held here.
	const options = useRef({ statsType: 0, showAllStats: false });
	const [simResult, setSimResult] = useState<StatWeightsResult | null>(null);
	const [progress, setProgress] = useState<ProgressTrackerState>({ stage: 'initializing' });
	const progressRef = useRef<ProgressTrackerHandle>(null);
	const statProgressRef = useRef<EpStatProgressHandle>(null);
	const powerTools = useUiStore('showPowerTools');
	const {
		isRunning,
		isAborting,
		abort,
		start: startStatWeights,
	} = useStatWeights({
		onProgress: metrics => {
			// The result's message carries no counts, so the bar and the stats keep the last report until the dialog closes.
			if (metrics.finalWeightResult) return;
			// Every stat's lanes run in the same rounds and leave together at the count, so the lanes done would read 0 until
			// the end: the bar counts the iterations and each stat shows its own progress below it. A Target ± run's title
			// reads its widest EP ± against the target with power tools, and how far the run is without them.
			progressRef.current?.setProgress({
				title: runningReadout(metrics, powerTools, i18n.t('sidebar.buttons.stat_weights.modal.ep')),
				current: metrics.completedIterations,
				total: metrics.totalIterations,
			});
			statProgressRef.current?.setStats(metrics.weightStats);
		},
	});

	const simDisplayMetrics = useDisplayMetrics(sim);
	// A gear planner never computes weights, so none of the computed columns apply: only the
	// editable Current EP column is left (and the calculate button below is dropped).
	const editOnly = !!host.simDisabled;
	const displayMetrics = useMemo(() => (editOnly ? { damage: false, healing: false, threat: false } : simDisplayMetrics), [editOnly, simDisplayMetrics]);
	const { threat: showThreatMetrics } = displayMetrics;
	const showEpRatios = !editOnly && showsEpRatios(displayMetrics);
	const refStats = useStoreSubscribe(subscribePlayerField(player, 'epRefStat'), () => ({
		dps: player.getRefStat('dpsRefStat'),
		heal: player.getRefStat('healRefStat'),
		tank: player.getRefStat('tankRefStat'),
	}));
	const dpsReferenceStat = refStats.dps ?? epReferenceStat;
	const hpsReferenceStat = refStats.heal ?? epReferenceStat;
	// Only a healer's run targets HPS EP: the healing reference of any other spec weighs about 0.
	const targetMetrics = useMemo(() => ({ ...displayMetrics, healing: displayMetrics.healing && player.playerSpec.isHealingSpec }), [displayMetrics, player]);
	// The stats a run is sent as references, which it weighs whatever the saved exclusions say: the spec's, the picked DPS
	// one, and the picked healing one while healing shows. Their include toggles are locked on.
	const referenceStats = useMemo(
		() => [...new Set([epReferenceStat, dpsReferenceStat, ...(displayMetrics.healing ? [hpsReferenceStat] : [])])],
		[epReferenceStat, dpsReferenceStat, hpsReferenceStat, displayMetrics.healing],
	);
	const isReferenceStat = useCallback((stat: UnitStat) => stat.isStat() && referenceStats.includes(stat.getStat()), [referenceStats]);
	const savedPrecision = useStoreSubscribe(subscribeStatWeightsChange(settings), () => settings.precision);
	// The precision block is a power tool. Without it a calculation takes the defaults and leaves the saved precision
	// alone.
	const precision = powerTools ? savedPrecision : STAT_WEIGHTS_PRECISION_DEFAULTS;
	// What an empty Iterations field runs, shown as its placeholder.
	const defaultIterations = useSimStore('iterations');
	const epRatios = useStoreSubscribe(subscribePlayerField(player, 'epRatios'), () => player.getEpRatios());
	const epWeights = usePlayerStore('epWeights');

	// `calculateEp` writes `epValues` from `weights`, which normalisation leaves alone.
	const result = useMemo(() => (simResult ? calculateEp(simResult, refStats) : null), [simResult, refStats]);
	const prevSimResult = useMemo(() => result ?? emptyStatWeightsResult(), [result]);
	const stats = useMemo(() => visibleEpUnitStats(epStatSet, showAllStats), [epStatSet, showAllStats]);

	const applyWeights = useCallback(
		(newWeights: Stats) =>
			player.setEpWeights(
				epWeightsWithoutExcluded(newWeights, player.getEpWeights(), {
					excludedStats: settings.excludedStats.filter(stat => !referenceStats.includes(stat)),
					excludedPseudoStats: settings.excludedPseudoStats,
				}),
			),
		[player, settings, referenceStats],
	);

	const columns = useMemo(
		() =>
			buildEpColumns(
				statsTableColumns({
					getPrevSimResult: () => prevSimResult,
					getDefaultEpWeights: () => individualConfig.defaults.epWeights.toProto(),
					getDpsEpRefStat: () => dpsReferenceStat,
					getHealEpRefStat: () => hpsReferenceStat,
					getTankEpRefStat: () => refStats.tank ?? Stat.StatArmor,
				}),
				weights => applyWeights(Stats.fromProto(weights)),
			),
		[prevSimResult, individualConfig, dpsReferenceStat, hpsReferenceStat, refStats, applyWeights],
	);
	const visibleColumns = useMemo(() => columns.filter(column => !column.metric || displayMetrics[column.metric]), [columns, displayMetrics]);

	const onComputeEp = useCallback(() => {
		const combine = statsType === StatsType.Ep ? combineScaledEpValues : combineScaledWeights;
		applyWeights(combine(prevSimResult, player.getEpRatios()));
	}, [statsType, prevSimResult, player, applyWeights]);

	const handleOpenChange = useCallback(
		(next: boolean) => {
			onOpenChange(next);
			if (!next) abort().catch(console.error);
		},
		[onOpenChange, abort],
	);

	const onCancel = useCallback(() => {
		if (isAborting) return;
		abort().catch(error => {
			console.error('Error on stat weight abort!');
			console.error(error);
		});
	}, [abort, isAborting]);

	const onCalculate = useCallback(async () => {
		trackEvent({ action: 'sim', category: 'stat_weights', label: 'calculate' });
		if (isRunning) return;
		setProgress({ stage: 'initializing' });

		let result: StatWeightsResult | null = null;
		const weighedPseudoStats = epPseudoStats.filter(pseudoStat => !settings.isPseudoStatExcludedFromCalc(pseudoStat));
		try {
			setProgress({ stage: 'running' });
			result = await startStatWeights({
				epStats: epStats.filter(stat => referenceStats.includes(stat) || !settings.isStatExcludedFromCalc(stat)),
				epPseudoStats: weighedPseudoStats,
				// A target is measured against these stats' weights, so they have to be the ones the shown ± divides by.
				epReferenceStat: runReferenceStat(dpsReferenceStat, epReferenceStat, weighedPseudoStats),
				// Without healing shown the HPS reference is left unset, and Go divides HPS by the DPS reference: a non-healer's
				// stored healing reference adds no lane.
				options: {
					...precisionRunOptions(precision, targetMetrics),
					...(displayMetrics.healing ? { hpsReferenceStat: runReferenceStat(hpsReferenceStat, epReferenceStat, weighedPseudoStats) } : {}),
				},
			});
			if (result.error) {
				if (result.error.type === ErrorOutcomeType.ErrorOutcomeAborted) toastManager.add({ variant: 'info', body: 'Statweight sim cancelled.' });
				result = null;
			}
		} catch (error: any) {
			console.error(error);
			toastManager.add({
				variant: 'error',
				body: error?.message || 'Something went wrong calculating your stat weights. Reload the page and try again.',
			});
			result = null;
		}

		if (!result) return;
		setSimResult(result);
	}, [
		settings,
		precision,
		targetMetrics,
		displayMetrics.healing,
		referenceStats,
		dpsReferenceStat,
		hpsReferenceStat,
		epReferenceStat,
		epStats,
		epPseudoStats,
		isRunning,
		startStatWeights,
	]);

	return (
		<Dialog
			open={open}
			onOpenChange={handleOpenChange}
			testId="ep-weights-menu"
			size={showThreatMetrics ? 'xl' : 'lg'}
			scrollContents
			title={i18n.t('sidebar.buttons.stat_weights.modal.title')}
			footer={
				// A gear planner keeps the editor and drops the calculation: there is no sim to run it on.
				host.simDisabled ? undefined : (
					<Button data-testid="calc-weights" disabled={isRunning || !precisionRunnable(precision)} onClick={() => void onCalculate()}>
						<Icon name="calculator" className="mr-1" />
						{i18n.t('sidebar.buttons.stat_weights.modal.calculate')}
					</Button>
				)
			}>
			<div className="flex flex-col gap-4 lg:flex-row lg:items-start">
				<div className="order-1 w-full lg:order-0">
					<EpWeightsOptions options={options.current} onStatsTypeChange={setStatsType} onShowAllStatsChange={setShowAllStats} />
					{!editOnly && (
						<>
							<EpReferenceOptions epStats={epStats} epReferenceStat={epReferenceStat} displayMetrics={displayMetrics} />
							{powerTools && (
								<PrecisionOptions
									model={settings}
									storeSubscribe={subscribeStatWeightsChange}
									precisionMode={precision.precisionMode}
									defaultIterations={defaultIterations}
									idPrefix="ep-precision"
									text={precisionText}
									maxDecimalDigits={4}
									disabled={isRunning}
								/>
							)}
						</>
					)}
					<p>
						{i18n.t('sidebar.buttons.stat_weights.modal.current_ep_description')}
						{!editOnly && (
							<>
								<br />
								{i18n.t('sidebar.buttons.stat_weights.modal.copy_icon_description')}
							</>
						)}
					</p>
					<EpWeightsTable
						columns={visibleColumns}
						stats={stats}
						statsType={statsType}
						result={result}
						epRatios={epRatios}
						epWeights={epWeights}
						settings={settings}
						player={player}
						epStatSet={epStatSet}
						isReferenceStat={isReferenceStat}
						onComputeEp={onComputeEp}
						showThreatMetrics={showThreatMetrics}
						showEpRatios={showEpRatios}
						displayMetrics={displayMetrics}
						showUpdateColumn={!editOnly}
					/>
				</div>
				<div className="ui-ep-weights-sidebar order-0 min-w-42.5 lg:sticky lg:top-0 lg:z-sticky lg:order-1">
					<SavedEpWeights />
				</div>
			</div>
			<Tooltip id={EP_TOOLTIP_ID} />
			{isRunning && (
				<ProgressTrackerDialog
					ref={progressRef}
					open
					testId="progress-tracker-dialog"
					title={i18n.t('sidebar.buttons.stat_weights.modal.title')}
					state={progress}
					hasProgressBar
					belowBar={<HandleEpStatProgress ref={statProgressRef} nameOf={unitStat => UnitStat.fromIndex(unitStat).getFullName(player.getClass())} />}
					onCancel={onCancel}
				/>
			)}
		</Dialog>
	);
};
