import i18n from '@i18n/config';
import type { ActionMetrics } from '@sim/proto/sim_result';
import { formatToCompactNumber, formatToNumber, formatToPercent } from '@sim/utils/format';
import type { RefObject } from 'react';

import { createMetricsColumnHelper, type MetricsColumnMeta, nameColumn } from '../MetricsTable';
import { MetricsTotalBar } from '../MetricsTotalBar';

const helper = createMetricsColumnHelper<ActionMetrics>();

/** The three fallback formats the attack tables share. A column that needs another one passes its own `cell`. */
export const attackFormat = {
	number: (value: number) => formatToNumber(value, { fallbackString: '-' }),
	compact: (value: number) => formatToCompactNumber(value, { fallbackString: '-' }),
	percent: (value: number) => formatToPercent(value, { fallbackString: '-' }),
};

export interface PrimaryMetricColumnConfig {
	id: string;
	header: string;
	/** The column's sort value, and the bar's compact readout. */
	total: (metric: ActionMetrics) => number;
	/** The bar's numerator, measured against `max`. */
	value: (metric: ActionMetrics) => number;
	percentage: (metric: ActionMetrics) => number | undefined | null;
	max: RefObject<number | null>;
	/** The darkened second bar — shielding, healing's only. */
	overlay?: (metric: ActionMetrics) => number;
	tooltipId: string;
}

export interface TicksColumnConfig {
	id: string;
	header: string;
	/** The main number. `tick` follows it in parentheses when both are non-zero, and stands in for it when it is zero. */
	value: (metric: ActionMetrics) => number;
	tick: (metric: ActionMetrics) => number;
	format: (value: number) => string;
	/** Sorts as 0 whatever the cell shows. */
	zeroWhen?: (metric: ActionMetrics) => boolean;
	/** Renders a dash instead of the numbers. Damage dashes a passive action's Avg Cast, and dtps does not. */
	dashWhen?: (metric: ActionMetrics) => boolean;
	meta?: MetricsColumnMeta;
}

export interface RateColumnConfig {
	id: string;
	header: string;
	value: (metric: ActionMetrics) => number;
	tooltipId?: string;
}

const withTicks = ({ id, header, value, tick, format, zeroWhen, dashWhen, meta }: TicksColumnConfig) =>
	helper.accessor(row => (zeroWhen?.(row.metric) ? 0 : value(row.metric) || tick(row.metric)), {
		id,
		header,
		meta,
		cell: info => {
			const metric = info.row.original.metric;
			if (dashWhen?.(metric)) return '-';
			const primary = value(metric);
			const ticks = tick(metric);
			return (
				<>
					{format(primary || ticks)}
					{!!primary && !!ticks && <> ({format(ticks)})</>}
				</>
			);
		},
	});

/**
 * The columns the damage, damage-taken, healing and threat tables share.
 *
 * The caller writes its own array and hands each builder the tooltip ids it wants. `primary`, `withTicks` and `rate`
 * fix only how one named shape renders, and take the metric fields and the header too. A column none of these covers is
 * written inline with `createMetricsColumnHelper` and dropped into the same array.
 */
export const attackMetricsColumns = {
	name: nameColumn<ActionMetrics>,

	primary: ({ id, header, total, value, percentage, max, overlay, tooltipId }: PrimaryMetricColumnConfig) =>
		helper.accessor(row => total(row.metric), {
			id,
			header,
			meta: { columnClass: 'w-100', headerCellClass: 'text-center', tooltipId, primaryColumn: true },
			cell: info => {
				const metric = info.row.original.metric;
				return (
					<MetricsTotalBar
						spellSchool={metric.spellSchool}
						percentage={percentage(metric)}
						max={max.current}
						total={total(metric)}
						value={value(metric)}
						overlayValue={overlay?.(metric)}
					/>
				);
			},
		}),

	casts: (meta?: MetricsColumnMeta) =>
		helper.accessor(row => row.metric.casts, {
			id: 'casts',
			header: i18n.t('results_tab.details.columns.casts'),
			meta,
			cell: info => attackFormat.number(info.getValue()),
		}),

	withTicks,

	hits: (meta: MetricsColumnMeta) =>
		withTicks({
			id: 'hits',
			header: i18n.t('results_tab.details.columns.hits'),
			value: metric => metric.landedHits,
			tick: metric => metric.landedTicks,
			format: attackFormat.number,
			meta,
		}),

	avgHit: (meta?: MetricsColumnMeta) =>
		withTicks({
			id: 'avg-hit',
			header: i18n.t('results_tab.details.columns.avg_hit'),
			value: metric => metric.avgHit,
			tick: metric => metric.avgTick,
			format: attackFormat.compact,
			meta,
		}),

	critPercent: () =>
		withTicks({
			id: 'crit-percent',
			header: i18n.t('results_tab.details.columns.crit_percent'),
			value: metric => metric.critPercent + metric.blockedCritPercent,
			tick: metric => metric.critTickPercent,
			format: attackFormat.percent,
		}),

	missPercent: (meta: MetricsColumnMeta) =>
		helper.accessor(row => row.metric.totalMissesPercent, {
			id: 'miss-percent',
			header: i18n.t('results_tab.details.columns.miss_percent'),
			meta,
			cell: info => attackFormat.percent(info.getValue()),
		}),

	rate: ({ id, header, value, tooltipId }: RateColumnConfig) =>
		helper.accessor(row => value(row.metric), {
			id,
			header,
			meta: { dataClass: 'text-success', tooltipId },
			cell: info => formatToNumber(info.getValue(), { minimumFractionDigits: 2, fallbackString: '-' }),
		}),
};
