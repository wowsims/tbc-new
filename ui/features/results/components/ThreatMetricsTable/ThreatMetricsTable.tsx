import i18n from '@i18n/config';
import type { ActionMetrics } from '@sim/proto/sim_result';
import { percentOf } from '@sim/utils/math';
import { Tooltip } from '@ui-kit/Tooltip';
import { useMemo } from 'react';

import { useActionRows } from '../../hooks/useActionRows';
import { indexMetricRows } from '../../model/grouping';
import { groupActionsWithPets } from '../../model/pet_groups';
import { shownPlayer, type SimResultData } from '../../model/result_data';
import {
	amountHeader,
	attackFormat,
	attackMetricsColumns,
	breakdownGroup,
	castsTooltip,
	hitsTooltip,
	missTooltip,
	useMetricMax,
} from '../AttackMetricsColumns';
import { MetricsCombinedTooltip } from '../MetricsCombinedTooltip';
import { createMetricsColumnHelper, metricForAnchor, MetricsTable, MetricTooltip } from '../MetricsTable';

const helper = createMetricsColumnHelper<ActionMetrics>();

const TOOLTIP = {
	casts: 'threat-metrics-casts',
	avgCastHeader: 'threat-metrics-avg-cast-header',
	hits: 'threat-metrics-hits',
	missPercent: 'threat-metrics-miss-percent',
	tps: 'threat-metrics-tps',
};

const threatGroups = (resultData: SimResultData): Array<Array<ActionMetrics>> => {
	const player = shownPlayer(resultData);
	if (!player) return [];

	return groupActionsWithPets(player, unit => unit.getThreatActions().map(action => action.forTarget(resultData.filter)));
};

/**
 * The per-action threat table. Threat is a first-class metric here — TPS decides who tanks — so it
 * gets its own tab rather than the per-column threat tooltips the damage table carries. The table is
 * mounted only while `showThreatMetrics` is on, and nothing inside it re-checks that.
 */
export const ThreatMetricsTable = () => {
	const { resultData, rows } = useActionRows(threatGroups);
	const metricsByRowId = useMemo(() => indexMetricRows(rows), [rows]);
	const maxThreat = useMetricMax(rows, metric => metric.threat);

	const columns = useMemo(
		() =>
			helper.columns([
				attackMetricsColumns.name(),
				attackMetricsColumns.primary({
					id: 'threat-done',
					header: i18n.t('results_tab.details.columns.threat_done'),
					total: metric => metric.avgThreat,
					value: metric => metric.threat,
					percentage: metric => metric.totalThreatPercent,
					max: maxThreat,
					// The bar carries the whole breakdown, so there is no second tooltip on this column.
					tooltipId: 'threat-metrics-threat-done',
				}),
				attackMetricsColumns.casts({ tooltipId: TOOLTIP.casts }),
				attackMetricsColumns.withTicks({
					id: 'avg-cast',
					header: i18n.t('results_tab.details.columns.avg_cast'),
					value: metric => metric.avgCastThreat,
					tick: () => 0,
					format: attackFormat.compact,
					zeroWhen: metric => metric.isPassiveAction,
					dashWhen: metric => metric.isPassiveAction,
					meta: {
						headerTooltipId: TOOLTIP.avgCastHeader,
						headerTooltip: i18n.t('results_tab.details.tooltips.damage_avg_cast_tooltip'),
					},
				}),
				attackMetricsColumns.hits({ tooltipId: TOOLTIP.hits }),
				helper.accessor(row => row.metric.avgHitThreat, {
					id: 'avg-hit',
					header: i18n.t('results_tab.details.columns.avg_hit'),
					cell: info => attackFormat.compact(info.getValue()),
				}),
				attackMetricsColumns.critPercent(),
				attackMetricsColumns.missPercent({ tooltipId: TOOLTIP.missPercent }),
				helper.accessor(row => row.metric.threatThroughput, {
					id: 'tpet',
					header: i18n.t('results_tab.details.columns.tpet'),
					cell: info => attackFormat.compact(info.getValue()),
				}),
				attackMetricsColumns.rate({
					id: 'tps',
					header: i18n.t('results_tab.details.columns.tps'),
					value: metric => metric.tps,
					tooltipId: TOOLTIP.tps,
				}),
			]),
		[maxThreat],
	);

	const forAnchor = metricForAnchor(metricsByRowId);

	return (
		<>
			<MetricsTable rootTestId="threat-metrics-root" columns={columns} rows={rows} sortColumnId="tps" hasResult={!!resultData} />
			<Tooltip id={TOOLTIP.avgCastHeader} />
			<MetricTooltip id={TOOLTIP.casts} forAnchor={forAnchor} body={castsTooltip} />
			<MetricTooltip id={TOOLTIP.hits} forAnchor={forAnchor} body={hitsTooltip} />
			<MetricTooltip id={TOOLTIP.missPercent} forAnchor={forAnchor} body={missTooltip} />
			<MetricTooltip
				id={TOOLTIP.tps}
				forAnchor={forAnchor}
				body={metric => {
					if (!metric.tps) return null;
					const peak = Math.max(metric.avgCastThreat, metric.avgHitThreat);
					return (
						<MetricsCombinedTooltip
							headerValues={amountHeader()}
							groups={[
								breakdownGroup(metric, [
									{
										name: i18n.t('results_tab.details.tooltip_table.per_cast'),
										value: metric.avgCastThreat,
										percentage: percentOf(metric.avgCastThreat, peak),
									},
									{
										name: i18n.t('results_tab.details.tooltip_table.per_hit'),
										value: metric.avgHitThreat,
										percentage: percentOf(metric.avgHitThreat, peak),
									},
								]),
							]}
						/>
					);
				}}
			/>
		</>
	);
};
