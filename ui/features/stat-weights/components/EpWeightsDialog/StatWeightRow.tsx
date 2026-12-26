import type { StatWeightsResult, StatWeightValues } from '@generated/proto/api';
import i18n from '@i18n/config';
import type { DisplayMetrics } from '@sim/hooks/useDisplayMetrics';
import { useStoreSubscribe } from '@sim/hooks/useStoreSubscribe';
import type { Player } from '@sim/player/player';
import { exclusionPseudoStat } from '@sim/proto/equipped_item';
import { scaledEpValue, type Stats, type UnitStat } from '@sim/proto/stats';
import type { StatWeightActionSettings } from '@sim/settings/stat_weight_settings';
import { subscribeStatWeightsChange } from '@sim/state/subscriptions';
import { sanitizeId } from '@sim/utils/format';
import { BooleanPicker } from '@ui-kit/BooleanPicker';
import { TableCell, TableRow } from '@ui-kit/Table';
import { NumberField } from '@ui-kit/TextField';
import { TooltipButton } from '@ui-kit/TooltipButton';
import clsx from 'clsx';

import { statSampleCount } from '../../model/stat_samples';
import { StatWeightCells } from './StatWeightCells';
import { statHelpLines } from './utils';

/** One shown metric's pair of cells: the weights it computed (none before a run, or for a stat the run did not weigh or that is excluded) and its EP ratio. */
export interface StatWeightRowMetric {
	ratioIndex: number;
	statWeights?: StatWeightValues;
	epRatio: number;
}

export interface StatWeightRowInclude {
	value: boolean;
	disabled: boolean;
	onChange: (included: boolean) => void;
}

export interface StatWeightRowViewProps {
	stat: UnitStat;
	fullName: string;
	shortName: string;
	/** The tooltip of the icon next to the stat name, one line each, with no icon without any. */
	helpLines?: string[];
	metrics: StatWeightRowMetric[];
	/** The paired samples behind the row's weights. */
	iterations: number;
	/** The row's weighted EP minus its current EP weight, which colours the EP cells. */
	epDelta: number;
	currentEp: number;
	onCurrentEpChange: (value: number) => void;
	/** Absent for a stat outside the spec's EP set: the Update cell stays empty. */
	include?: StatWeightRowInclude;
	showThreatMetrics: boolean;
	showUpdateColumn?: boolean;
}

export const StatWeightRowView = ({
	stat,
	fullName,
	shortName,
	helpLines = [],
	metrics,
	iterations,
	epDelta,
	currentEp,
	onCurrentEpChange,
	include,
	showThreatMetrics,
	showUpdateColumn = true,
}: StatWeightRowViewProps) => {
	const cellClassName = clsx('ui-ep-weights-table-cell', showThreatMetrics && 'max-lg:pl-0');

	return (
		<TableRow>
			<TableCell className={cellClassName}>
				<span className="inline-flex items-center gap-1">
					{fullName}
					{helpLines.length > 0 && (
						<TooltipButton
							tooltip={helpLines.map(line => (
								<div key={line}>{line}</div>
							))}
							label={helpLines.join(', ')}
						/>
					)}
				</span>
			</TableCell>
			{showUpdateColumn && (
				<TableCell testId="swcalc-include-toggle" className={cellClassName}>
					{include && (
						<BooleanPicker
							id={`sw-stat-toggle-${sanitizeId(fullName)}`}
							aria-label={`${i18n.t('sidebar.buttons.stat_weights.modal.column_headers.update')} ${fullName}`}
							value={include.value}
							disabled={include.disabled}
							onChange={include.onChange}
						/>
					)}
				</TableCell>
			)}
			{metrics.map(({ statWeights, ratioIndex, epRatio }) => (
				<StatWeightCells
					key={ratioIndex}
					stat={stat}
					statWeights={statWeights}
					iterations={iterations}
					epRatio={epRatio}
					epDelta={epDelta}
					cellClassName={cellClassName}
				/>
			))}
			<TableCell testId="current-ep" className={cellClassName}>
				<NumberField
					id={`ep-weight-stat-${sanitizeId(shortName)}`}
					aria-label={fullName}
					float
					value={currentEp}
					onChange={onCurrentEpChange}
					inputClassName={showThreatMetrics ? 'ui-ep-weights-compact-input' : undefined}
				/>
			</TableCell>
		</TableRow>
	);
};

export interface StatWeightRowProps {
	stat: UnitStat;
	result: StatWeightsResult | null;
	epRatios: number[];
	epWeights: Stats;
	settings: StatWeightActionSettings;
	player: Player<any>;
	/** A reference stat counts as included whatever the saved exclusions say, and its toggle is locked. */
	isReferenceStat: (stat: UnitStat) => boolean;
	includable: boolean;
	showThreatMetrics: boolean;
	displayMetrics: DisplayMetrics;
	showUpdateColumn?: boolean;
}

export const StatWeightRow = ({
	stat,
	result,
	epRatios,
	epWeights,
	settings,
	player,
	isReferenceStat,
	includable,
	showThreatMetrics,
	displayMetrics,
	showUpdateColumn = true,
}: StatWeightRowProps) => {
	const reference = isReferenceStat(stat);
	// A row that shares another row's exclusion follows that row's toggle.
	const followsAnother = !stat.isStat() && exclusionPseudoStat(stat.getPseudoStat()) !== stat.getPseudoStat();
	const excluded = useStoreSubscribe(subscribeStatWeightsChange(settings), () => settings.isUnitStatExcludedFromCalc(stat)) && !reference;
	const rowResult = excluded ? null : result;
	const allMetrics: { statWeights: StatWeightValues | undefined; metric: keyof DisplayMetrics }[] = [
		{ statWeights: rowResult?.dps, metric: 'damage' },
		{ statWeights: rowResult?.hps, metric: 'healing' },
		{ statWeights: rowResult?.tps, metric: 'threat' },
		{ statWeights: rowResult?.dtps, metric: 'threat' },
		{ statWeights: rowResult?.tmi, metric: 'threat' },
		{ statWeights: rowResult?.pDeath, metric: 'threat' },
	];
	const metrics = allMetrics
		.map(({ statWeights, metric }, ratioIndex) => ({ statWeights, metric, ratioIndex, epRatio: epRatios[ratioIndex] }))
		.filter(entry => displayMetrics[entry.metric]);
	const currentEp = epWeights.getUnitStat(stat);

	return (
		<StatWeightRowView
			stat={stat}
			fullName={stat.getFullName(player.getClass())}
			shortName={stat.getShortName(player.playerClass.classID)}
			helpLines={statHelpLines(stat, rowResult)}
			metrics={metrics}
			iterations={rowResult ? statSampleCount(stat, rowResult) : 0}
			epDelta={scaledEpValue(stat, epRatios, rowResult) - currentEp}
			currentEp={currentEp}
			onCurrentEpChange={value => player.setEpWeights(player.getEpWeights().withUnitStat(stat, value))}
			include={
				includable
					? {
							value: !excluded,
							disabled: reference || followsAnother,
							onChange: included => settings.setStatExcluded(stat, !included),
						}
					: undefined
			}
			showThreatMetrics={showThreatMetrics}
			showUpdateColumn={showUpdateColumn}
		/>
	);
};
