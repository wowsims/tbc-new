import i18n from '@i18n/config';
import { formatDeltaText, formatSignificance, formatToNumber } from '@sim/utils/format';
import { Tooltip, tooltipAnchorProps } from '@ui-kit/Tooltip';
import { Fragment, useId } from 'react';

import { formatBulkPct } from '../../model/results/format';
import { type BulkOtherRowMetrics, gainPct, lowerIsBetter } from '../../model/results/row_metrics';
import { metricLabel } from '../../model/run/metric';

export interface BulkOtherMetricsProps {
	metrics: readonly BulkOtherRowMetrics[];
	/** The current gear's row: no differences. */
	isBase?: boolean;
	/** Leaves the differences uncoloured, as on outdated results. */
	noColor?: boolean;
}

/** A result row's metrics the run did not rank on, a line each: "TPS 1,234.5 ±3.1 +0.45%", the difference to the current gear's value. */
export const BulkOtherMetrics = ({ metrics, isBase = false, noColor = false }: BulkOtherMetricsProps) => {
	const tooltipId = useId();
	if (!metrics.length) return null;
	return (
		<div className="mt-2 grid grid-cols-[auto_1fr_auto] gap-x-2 gap-y-1 text-xs whitespace-nowrap tabular-nums" data-testid="bulk-other-metrics">
			{metrics.map(({ metric, avg, plusMinus, diff, baselineAvg, significance }) => {
				const label = metricLabel(metric);
				const { tone } = formatDeltaText(baselineAvg, baselineAvg + diff, 2, lowerIsBetter(metric), noColor || !significance.isDiff);
				return (
					<Fragment key={metric}>
						<span className="text-gray-400">{label}</span>
						<span>
							{formatToNumber(avg, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
							{plusMinus > 0 && (
								<span
									className="text-gray-400"
									{...tooltipAnchorProps(tooltipId, i18n.t('bulk_tab.results.other_margin_of_error', { metric: label }))}>
									{' '}
									±{formatToNumber(plusMinus, { maximumSignificantDigits: 2 })}
								</span>
							)}
						</span>
						<span
							className="text-right text-gray-400 data-[tone=negative]:text-danger data-[tone=positive]:text-success"
							data-tone={tone ?? undefined}
							data-testid="bulk-other-metric-diff"
							{...tooltipAnchorProps(isBase ? undefined : tooltipId, formatSignificance(significance))}>
							{!isBase && formatBulkPct(gainPct(diff, baselineAvg))}
						</span>
					</Fragment>
				);
			})}
			<Tooltip id={tooltipId} />
		</div>
	);
};
