import i18n from '@i18n/config';
import { ActionMetrics } from '@sim/proto/sim_result';
import { percentOf } from '@sim/utils/math';
import { Tooltip } from '@ui-kit/Tooltip';
import { useMemo } from 'react';

import { useActionRows } from '../../hooks/useActionRows';
import { indexMetricRows, type MetricRow } from '../../model/grouping';
import { shownPlayer, type SimResultData } from '../../model/result_data';
import {
	type AttackBreakdownOptions,
	attackFormat,
	attackMetricsColumns,
	castsTooltip,
	damageBreakdownTooltip,
	hitsTooltip,
	missTooltip,
	useMetricMax,
} from '../AttackMetricsColumns';
import { createMetricsColumnHelper, metricForAnchor, MetricsTable, MetricTooltip } from '../MetricsTable';

const helper = createMetricsColumnHelper<ActionMetrics>();

/** Crushing blows land on the player, so this is the one table whose breakdowns carry them. */
const TAKEN: AttackBreakdownOptions = { crush: true };

const TOOLTIP = {
	damageTaken: 'dtps-metrics-damage-taken',
	casts: 'dtps-metrics-casts',
	avgCastHeader: 'dtps-metrics-avg-cast-header',
	hits: 'dtps-metrics-hits',
	missPercent: 'dtps-metrics-miss-percent',
	missPercentHeader: 'dtps-metrics-miss-percent-header',
};

const dtpsGroups = (resultData: SimResultData): Array<Array<ActionMetrics>> => {
	const player = shownPlayer(resultData);
	if (!player) return [];

	const targetActions = resultData.result
		.getTargets(resultData.filter)
		.flatMap(target => target.getDamageActions().map(action => action.forTarget({ player: player.unitIndex })));

	return ActionMetrics.groupById([...targetActions, ...resultData.result.getOwnSideDamageOn(player)]);
};

const addAttackLabel = ({ metric, subRows }: MetricRow<ActionMetrics>): string | undefined => {
	const addName = metric.unit?.targetName;
	if (!subRows && metric.actionId.isAddAttack && addName) {
		return `${i18n.t('common.action_names.attack')} (${addName})`;
	}
};

const shouldCollapse = () => true;

export const DtpsMetricsTable = () => {
	const { resultData, rows } = useActionRows(dtpsGroups, shouldCollapse);
	const metricsByRowId = useMemo(() => indexMetricRows(rows), [rows]);
	const maxDamage = useMetricMax(rows, metric => metric.damage);
	const damageTaken = resultData ? shownPlayer(resultData)?.totalDamageTaken : undefined;

	const columns = useMemo(
		() =>
			helper.columns([
				attackMetricsColumns.name({ label: addAttackLabel }),
				attackMetricsColumns.primary({
					id: 'damage-taken',
					header: i18n.t('results_tab.details.columns.damage_taken'),
					total: metric => metric.avgDamage,
					value: metric => metric.damage,
					percentage: metric => (damageTaken ? percentOf(metric.avgDamage, damageTaken) : undefined),
					max: maxDamage,
					tooltipId: TOOLTIP.damageTaken,
				}),
				attackMetricsColumns.casts({ tooltipId: TOOLTIP.casts }),
				attackMetricsColumns.withTicks({
					id: 'avg-cast',
					header: i18n.t('results_tab.details.columns.avg_cast'),
					value: metric => metric.avgCastHit,
					tick: metric => metric.avgCastTick,
					format: attackFormat.compact,
					zeroWhen: metric => metric.isPassiveAction,
					meta: { headerTooltipId: TOOLTIP.avgCastHeader, headerTooltip: i18n.t('results_tab.details.tooltips.damage_avg_cast_tooltip') },
				}),
				attackMetricsColumns.hits({ tooltipId: TOOLTIP.hits }),
				attackMetricsColumns.avgHit(),
				attackMetricsColumns.missPercent({
					tooltipId: TOOLTIP.missPercent,
					headerTooltipId: TOOLTIP.missPercentHeader,
					headerTooltip: i18n.t('results_tab.details.tooltips.hit_miss_percent_tooltip'),
				}),
				attackMetricsColumns.critPercent(),
				attackMetricsColumns.rate({
					id: 'dtps',
					header: i18n.t('results_tab.details.columns.dtps'),
					value: metric => metric.dps,
				}),
			]),
		[maxDamage, damageTaken],
	);

	const forAnchor = metricForAnchor(metricsByRowId);

	return (
		<>
			<MetricsTable rootTestId="dtps-metrics-root" columns={columns} rows={rows} sortColumnId="dtps" hasResult={!!resultData} />
			<Tooltip id={TOOLTIP.avgCastHeader} />
			<Tooltip id={TOOLTIP.missPercentHeader} />
			<MetricTooltip id={TOOLTIP.damageTaken} forAnchor={forAnchor} body={metric => damageBreakdownTooltip(metric, TAKEN)} />
			<MetricTooltip id={TOOLTIP.casts} forAnchor={forAnchor} body={metric => castsTooltip(metric, TAKEN)} />
			<MetricTooltip id={TOOLTIP.hits} forAnchor={forAnchor} body={metric => hitsTooltip(metric, TAKEN)} />
			<MetricTooltip id={TOOLTIP.missPercent} forAnchor={forAnchor} body={missTooltip} />
		</>
	);
};
