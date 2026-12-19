import i18n from '@i18n/config';
import { useSim } from '@sim/context/SimHostContext';
import { formatToNumber } from '@sim/utils/format';
import { Icon } from '@ui-kit/Icon';
import { Spinner } from '@ui-kit/Spinner';
import { Tooltip, tooltipAnchorProps } from '@ui-kit/Tooltip';
import clsx from 'clsx';
import { useId } from 'react';

import { useBulkMode } from '../../hooks/useBulkMode';
import { useBulkState } from '../../hooks/useBulkState';
import { bulkIterationsLimit } from '../../model/limits';
import { bulkGearIterations } from '../../model/selectors';
import { bulkTopResults } from '../../model/top_results';

export const CombinationsCount = () => {
	const sim = useSim();
	const tooltipId = useId();
	const pending = useBulkState(slice => slice.combinationsPending);
	const combinations = useBulkState(slice => slice.combinations);
	const { powerTools } = useBulkMode();
	const iterations = useBulkState(slice => bulkGearIterations(slice, bulkTopResults(powerTools, slice)));
	const error = useBulkState(slice => slice.combinationsError);

	if (pending) {
		return (
			<div className="mb-0 flex items-center gap-2 text-fluid-xl leading-heading font-bold xl:max-xxl:flex-wrap" data-testid="bulk-combinations-count">
				<Spinner size="sm" />
			</div>
		);
	}

	const iterationsLimit = bulkIterationsLimit(sim.isNative);
	const showWarning = iterations > iterationsLimit;
	const limitText = i18n.t('bulk_tab.warning.iterations_limit', { limit: formatToNumber(iterationsLimit) });
	// With power tools the Top results control shows, and lowering it is the way under the limit.
	const warningText = powerTools ? `${limitText} ${i18n.t('bulk_tab.warning.lower_top_results')}` : limitText;
	return (
		<div className="mb-0 flex items-center gap-2 text-fluid-xl leading-heading font-bold xl:max-xxl:flex-wrap" data-testid="bulk-combinations-count">
			<span className={clsx(showWarning && 'text-danger')}>
				{combinations === 1
					? i18n.t('bulk_tab.settings.combination_singular')
					: i18n.t('bulk_tab.settings.combinations_count', { amount: formatToNumber(combinations) })}
				<br />
				<small className="text-base">
					{formatToNumber(iterations)} {i18n.t('bulk_tab.settings.iterations')}
				</small>
				{error && (
					<>
						<br />
						<small className="text-base font-normal text-danger" role="alert" data-testid="bulk-combinations-error">
							{error}
						</small>
					</>
				)}
			</span>
			{showWarning && (
				<>
					<button
						type="button"
						aria-label={warningText}
						className="text-link-warning xl:max-xxl:-order-1"
						data-testid="warning"
						{...tooltipAnchorProps(tooltipId)}>
						<Icon name="exclamation-triangle" size="2x" />
					</button>
					<Tooltip id={tooltipId} place="left" content={warningText} />
				</>
			)}
		</div>
	);
};
