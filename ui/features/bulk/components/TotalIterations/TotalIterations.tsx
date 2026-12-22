import i18n from '@i18n/config';
import { formatToNumber } from '@sim/utils/format';
import { Button } from '@ui-kit/Button';
import { Icon } from '@ui-kit/Icon';
import { Spinner } from '@ui-kit/Spinner';
import { Tooltip, tooltipAnchorProps } from '@ui-kit/Tooltip';
import { TooltipButton } from '@ui-kit/TooltipButton';
import clsx from 'clsx';
import { useId } from 'react';

export interface TotalIterationsProps {
	/** A spinner replaces the number while the count is not final. */
	pending: boolean;
	iterations: number;
	/** Nothing to run yet: a dash stands in for the number. */
	empty?: boolean;
	overLimit: boolean;
	/** The limit the warning icon names when `overLimit`. */
	iterationsLimit: number;
	/** Whether the warning ends with a hint to lower Top results. It is true while the Top results control shows. */
	topResultsHint?: boolean;
}

// The Minimum iterations row of a run card's count list: a label with its help, and the number with the limit warning. In a
// narrow card the label wraps, and the help, the number and the warning stay on its first line.
export const TotalIterations = ({ pending, iterations, empty = false, overLimit, iterationsLimit, topResultsHint = false }: TotalIterationsProps) => {
	const tooltipId = useId();
	const limitText = i18n.t('bulk_tab.warning.iterations_limit', { limit: formatToNumber(iterationsLimit) });
	const warningText = topResultsHint ? `${limitText} ${i18n.t('bulk_tab.warning.lower_top_results')}` : limitText;
	return (
		<>
			<dt className="flex items-start gap-1 self-start font-normal">
				<span>{i18n.t('bulk_tab.settings.total_iterations')}</span>
				<span className="flex h-lh shrink-0 items-center">
					<TooltipButton tooltip={i18n.t('bulk_tab.settings.total_iterations_tooltip')} label={i18n.t('common.help')} />
				</span>
			</dt>
			<dd
				className={clsx('mb-0 flex min-h-lh items-center justify-end gap-2 self-start font-bold tabular-nums', overLimit && 'text-danger')}
				data-testid="bulk-total-iterations"
				data-over-limit={overLimit ? '' : undefined}>
				{overLimit && (
					<>
						<Button
							variant="unstyled"
							aria-label={warningText}
							className="text-link-warning"
							data-testid="warning"
							{...tooltipAnchorProps(tooltipId)}>
							<Icon name="triangle-exclamation" />
						</Button>
						<Tooltip id={tooltipId} place="left" content={warningText} />
					</>
				)}
				{pending ? <Spinner size="xs" /> : empty ? '–' : formatToNumber(iterations)}
			</dd>
		</>
	);
};
