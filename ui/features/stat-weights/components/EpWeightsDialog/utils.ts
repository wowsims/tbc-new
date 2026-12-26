import type { StatWeightsResult } from '@generated/proto/api';
import { PseudoStat, type Stat, type UnitStats } from '@generated/proto/common';
import i18n from '@i18n/config';
import { translateStat } from '@i18n/localization';
import type { UnitStat } from '@sim/proto/stats';
import { formatToNumber } from '@sim/utils/format';

import { isSchoolHitStat, statSteps } from '../../model/stat_samples';
import type { StatsTableColumn } from '../../model/stats_table';
import type { EpColumn } from './types';

/** One tooltip serves every anchor in the dialog, and each anchor carries its own `data-tooltip-content`. */
export const EP_TOOLTIP_ID = 'ep-weights-tooltip';

export const statName = (stat: Stat | undefined): string => (stat !== undefined ? translateStat(stat) : '??');

/**
 * How far the run moved the stat to measure it, in the unit its row is shown in: rating or points for a stat and a
 * school's hit, percent for any other percent pseudo stat. ± for a stat run on both sides of the baseline, + for one run above it only. Undefined without a
 * run of the stat.
 */
const simulatedStepText = (stat: UnitStat, result: StatWeightsResult | null): string | undefined => {
	if (!result) return undefined;
	const { below, above } = statSteps(stat, result);
	if (above === 0) return undefined;
	// A weapon speed row runs both sides at the same speed step, so the step shows with its own sign.
	const sign = above < 0 ? '' : below !== 0 && below !== above ? '±' : '+';
	const percent = !stat.isStat() && !isSchoolHitStat(stat) && PseudoStat[stat.getPseudoStat()].includes('Percent');
	return `${sign}${formatToNumber(above)}${percent ? '%' : ''}`;
};

/** The step of the last run, or empty before one. */
export const statHelpLines = (stat: UnitStat, result: StatWeightsResult | null): string[] => {
	const step = simulatedStepText(stat, result);
	return step ? [i18n.t('sidebar.buttons.stat_weights.modal.simulated_step', { step })] : [];
};

/** The reference stat is read at render, so the tooltip follows a change of it. */
const columnLabelTooltip = (column: StatsTableColumn): string => {
	if (!column.getEpRefStat) return column.labelTooltip;
	const refStatName = statName(column.getEpRefStat());
	return `${column.labelTooltip} ${i18n.t('sidebar.buttons.stat_weights.modal.tooltips.normalized_by', { refStatName })}`;
};

export const buildEpColumns = (columns: StatsTableColumn[], onCopy: (weights: UnitStats | undefined, column: StatsTableColumn) => void): EpColumn[] => {
	const ratioIndexes = { ep: 0, weight: 0 };
	return columns.map((column, index) => ({
		...column,
		id: `ep-col-${index}`,
		ratioIndex: column.type === 'action' ? undefined : ratioIndexes[column.type]++,
		labelTooltip: columnLabelTooltip(column),
		onCopy: () => onCopy(column.getWeights(), column),
	}));
};
