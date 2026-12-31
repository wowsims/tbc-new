import type { StatWeightsResult } from '@generated/proto/api';
import type { Stat, UnitStats } from '@generated/proto/common';
import i18n from '@i18n/config';

import { EP_METRICS } from './ep_math';

export type StatsTableColumn = {
	metric?: 'damage' | 'healing' | 'threat';
	type: 'ep' | 'weight' | 'action';
	label: string;
	labelTooltip: string;
	actionTooltip: string;
	getWeights: () => UnitStats | undefined;
	getEpRefStat?: () => Stat;
};

export type StatsTableSources = {
	getPrevSimResult: () => StatWeightsResult;
	getDefaultEpWeights: () => UnitStats;
	getDpsEpRefStat: () => Stat;
	getHealEpRefStat: () => Stat;
	getTankEpRefStat: () => Stat;
};

export const statsTableColumns = ({
	getPrevSimResult,
	getDefaultEpWeights,
	getDpsEpRefStat,
	getHealEpRefStat,
	getTankEpRefStat,
}: StatsTableSources): StatsTableColumn[] => {
	const modalText = (key: string) => i18n.t(`sidebar.buttons.stat_weights.modal.${key}`);
	const refStats = { dps: getDpsEpRefStat, heal: getHealEpRefStat, tank: getTankEpRefStat };
	const copyToCurrentEpText = modalText('tooltips.copy_to_current_ep');
	return [
		...EP_METRICS.flatMap(({ field, metric, label, refStat }): StatsTableColumn[] => [
			{
				metric,
				type: 'weight',
				label: modalText(`${label}_weight.label`),
				labelTooltip: modalText(`${label}_weight.tooltip`),
				actionTooltip: copyToCurrentEpText,
				getWeights: () => getPrevSimResult()[field]!.weights,
			},
			{
				metric,
				type: 'ep',
				label: modalText(`${label}_ep.label`),
				labelTooltip: modalText(`${label}_ep.tooltip`),
				actionTooltip: copyToCurrentEpText,
				getWeights: () => getPrevSimResult()[field]!.epValues,
				getEpRefStat: () => refStats[refStat](),
			},
		]),
		{
			type: 'action',
			label: modalText('current_ep.label'),
			labelTooltip: modalText('current_ep.tooltip'),
			actionTooltip: modalText('tooltips.restore_default_ep'),
			getWeights: () => getDefaultEpWeights(),
		},
	];
};
