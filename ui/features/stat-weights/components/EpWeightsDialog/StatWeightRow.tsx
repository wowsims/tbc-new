import type { StatWeightsResult, StatWeightValues } from '@generated/proto/api';
import i18n from '@i18n/config';
import type { DisplayMetrics } from '@sim/hooks/useDisplayMetrics';
import { useStoreSubscribe } from '@sim/hooks/useStoreSubscribe';
import type { Player } from '@sim/player/player';
import { scaledEpValue, type Stats, type UnitStat } from '@sim/proto/stats';
import type { StatWeightActionSettings } from '@sim/settings/stat_weight_settings';
import { subscribeStatWeightsChange } from '@sim/state/subscriptions';
import { sanitizeId } from '@sim/utils/format';
import { BooleanPicker } from '@ui-kit/BooleanPicker';
import { NumberPicker } from '@ui-kit/NumberPicker';
import { TooltipButton } from '@ui-kit/TooltipButton';
import clsx from 'clsx';

import { statSampleCount } from '../../model/stat_samples';
import { StatWeightCells } from './StatWeightCells';
import { simulatedStepText } from './utils';

export interface StatWeightRowProps {
	stat: UnitStat;
	result: StatWeightsResult | null;
	epRatios: number[];
	epWeights: Stats;
	settings: StatWeightActionSettings;
	player: Player<any>;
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
	const excluded = useStoreSubscribe(subscribeStatWeightsChange(settings), () => settings.isUnitStatExcludedFromCalc(stat)) && !reference;
	const rowResult = excluded ? null : result;
	const epDelta = scaledEpValue(stat, epRatios, rowResult) - epWeights.getUnitStat(stat);
	const fullName = stat.getFullName(player.getClass());
	const cellClassName = clsx('ui-ep-weights-table-cell', showThreatMetrics && 'max-lg:pl-0');
	const allMetrics: { statWeights: StatWeightValues | undefined; metric: keyof DisplayMetrics }[] = [
		{ statWeights: rowResult?.dps, metric: 'damage' },
		{ statWeights: rowResult?.hps, metric: 'healing' },
		{ statWeights: rowResult?.tps, metric: 'threat' },
		{ statWeights: rowResult?.dtps, metric: 'threat' },
		{ statWeights: rowResult?.tmi, metric: 'threat' },
		{ statWeights: rowResult?.pDeath, metric: 'threat' },
	];
	const metrics = allMetrics.map((entry, ratioIndex) => ({ ...entry, ratioIndex })).filter(entry => displayMetrics[entry.metric]);
	const samples = rowResult ? statSampleCount(stat, rowResult) : 0;
	const step = simulatedStepText(stat, rowResult);

	return (
		<tr className="odd:bg-(--table-row-odd-bg) even:bg-(--table-row-even-bg)">
			<td className={cellClassName}>
				<span className="inline-flex items-center gap-1">
					{fullName}
					{step && <TooltipButton tooltip={i18n.t('sidebar.buttons.stat_weights.modal.simulated_step', { step })} />}
				</span>
			</td>
			{showUpdateColumn && (
				<td data-testid="swcalc-include-toggle" className={cellClassName}>
					{includable && (
						<BooleanPicker
							modObject={settings}
							config={{
								id: `sw-stat-toggle-${sanitizeId(fullName)}`,
								value: !excluded,
								onChange: included => settings.setStatExcluded(stat, !included),
								enableWhen: () => !reference,
								extraClassNames: ['mb-0'],
							}}
						/>
					)}
				</td>
			)}
			{metrics.map(({ statWeights, ratioIndex }) => (
				<StatWeightCells
					key={ratioIndex}
					stat={stat}
					statWeights={statWeights}
					samples={samples}
					epRatio={epRatios[ratioIndex]}
					epDelta={epDelta}
					cellClassName={cellClassName}
				/>
			))}
			<td data-testid="current-ep" className={cellClassName}>
				<NumberPicker
					modObject={player}
					config={{
						id: `ep-weight-stat-${sanitizeId(stat.getShortName(player.playerClass.classID))}`,
						float: true,
						storeField: 'epWeights',
						getValue: subject => subject.getEpWeights().getUnitStat(stat),
						setValue: (subject, newValue) => subject.setEpWeights(subject.getEpWeights().withUnitStat(stat, newValue)),
						extraClassNames: ['mb-0'],
					}}
					inputClassName={showThreatMetrics ? 'ui-ep-weights-compact-input' : undefined}
				/>
			</td>
		</tr>
	);
};
