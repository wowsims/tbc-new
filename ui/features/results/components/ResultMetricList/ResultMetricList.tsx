import { Icon } from '@ui-kit/Icon';
import { Tooltip, tooltipAnchorProps } from '@ui-kit/Tooltip';
import clsx from 'clsx';
import { useId } from 'react';

import type { ReferenceDiffs } from '../../model/reference_diffs';
import { resultMetricCategories, type ResultMetrics } from '../../model/sim_results';
import type { ResultMetric } from '../../model/topline_metrics';
import { ResultMetricValue } from '../ResultMetricValue';
import { ResultReferenceDiff } from './ResultReferenceDiff';
import { formatAverage, formatStdev, hasMetricTooltip, type ResultMetricLayout, resultMetricTooltip } from './utils';

export interface ResultMetricListProps {
	metrics: Array<ResultMetric>;
	layout: ResultMetricLayout;
	referenceDiffs?: ReferenceDiffs;
	size?: 'md' | 'sm';
}

export const ResultMetricList = ({ metrics, layout, referenceDiffs, size = 'md' }: ResultMetricListProps) => {
	const tooltipId = useId();
	const diffTooltipId = useId();
	const anchorFor = (metric: keyof ResultMetrics) => tooltipAnchorProps(hasMetricTooltip(metric, layout) ? tooltipId : undefined);

	return (
		<>
			{layout === 'row' ? (
				// Each metric's left divider sits one pixel outside the row at the start of a line, where the row clips it.
				<div className="flex flex-wrap gap-y-2 overflow-hidden">
					{metrics.map(column => (
						<div
							key={column.metric}
							data-testid="topline-metric"
							className={clsx(
								'-ml-px flex flex-1 cursor-pointer flex-col items-center border-l border-white/20 px-2 font-bold whitespace-nowrap',
								column.extraClass,
							)}
							data-metric={column.metric}
							data-metric-category={resultMetricCategories[column.metric]}
							{...anchorFor(column.metric)}>
							<div className="text-xs">{column.name}</div>
							<div data-testid="topline-result-avg" className="text-2xl">
								{formatAverage(column, layout)}
							</div>
							{column.stdev ? (
								<div data-testid="topline-result-stdev" className="text-ui font-normal">
									<Icon name="plus-minus" size="xs" /> {formatStdev(column, layout)}
								</div>
							) : undefined}
							<ResultReferenceDiff diff={referenceDiffs?.[column.metric]} tooltipId={diffTooltipId} />
						</div>
					))}
				</div>
			) : (
				metrics.map(column => (
					<div
						key={column.metric}
						data-testid="results-metric"
						className={clsx('text-left font-bold', column.extraClass)}
						data-metric={column.metric}
						data-metric-category={resultMetricCategories[column.metric]}
						data-size={size}
						{...anchorFor(column.metric)}>
						<ResultMetricValue
							average={formatAverage(column, layout)}
							unit={column.name}
							margin={column.stdev ? formatStdev(column, layout) : undefined}
							size={size}
						/>
						<ResultReferenceDiff diff={referenceDiffs?.[column.metric]} tooltipId={diffTooltipId} />
					</div>
				))
			)}
			<Tooltip
				id={tooltipId}
				place={layout === 'list' ? 'right' : 'top'}
				render={({ activeAnchor }) => resultMetricTooltip(activeAnchor?.getAttribute('data-metric') as keyof ResultMetrics | null, layout)}
			/>
			{referenceDiffs && <Tooltip id={diffTooltipId} />}
		</>
	);
};
