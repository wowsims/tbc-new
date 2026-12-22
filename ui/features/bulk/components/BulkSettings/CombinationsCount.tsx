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
import type { BulkBuildsCount } from '../../model/builds/builds';
import { bulkIterationsLimit } from '../../model/run/limits';
import { bulkTopResults } from '../../model/run/top_results';
import { bulkGearIterations } from '../../model/selectors';

export interface CombinationsCountProps {
	/** Null in Gear mode, which counts the combinations and iterations of its one run. */
	builds?: BulkBuildsCount | null;
	/** False until the sim is ready. Builds counts its gear setups from the database, so its numbers wait for it. */
	ready?: boolean;
}

const untickedColumns = (builds: BulkBuildsCount) =>
	(
		[
			['builds', builds.bundles],
			['encounters', builds.encounters],
		] as const
	).flatMap(([column, count]) => (count === 0 ? [column] : []));

export const CombinationsCount = ({ builds = null, ready = true }: CombinationsCountProps) => {
	const sim = useSim();
	const tooltipId = useId();
	const pending = useBulkState(slice => slice.combinationsPending);
	const combinations = useBulkState(slice => slice.combinations);
	const { powerTools } = useBulkMode();
	const iterations = useBulkState(slice => bulkGearIterations(slice, bulkTopResults(powerTools, slice)));
	const error = useBulkState(slice => slice.combinationsError);
	const countPending = builds ? !ready : pending;

	if (countPending) {
		return (
			<div className="mb-0 flex items-center gap-2 text-fluid-xl leading-heading font-bold xl:max-xxl:flex-wrap" data-testid="bulk-combinations-count">
				<Spinner size="sm" />
			</div>
		);
	}

	const iterationsLimit = bulkIterationsLimit(sim.isNative);
	// A Builds batch sends its runs one at a time, so the limit is per run.
	const showWarning = builds ? builds.largestRequestIterations > iterationsLimit : iterations > iterationsLimit;
	const limitText = i18n.t('bulk_tab.warning.iterations_limit', { limit: formatToNumber(iterationsLimit) });
	// With power tools the Top results control shows, and lowering it is the way under the limit.
	const warningText = powerTools ? `${limitText} ${i18n.t('bulk_tab.warning.lower_top_results')}` : limitText;
	return (
		<div className="mb-0 flex items-center gap-2 text-fluid-xl leading-heading font-bold xl:max-xxl:flex-wrap" data-testid="bulk-combinations-count">
			<span className={clsx(showWarning && 'text-danger')}>
				{builds ? (
					<span data-testid="bulk-gear-setups">
						{i18n.t('bulk_tab.settings.gear_setups_count', { count: builds.setups, amount: formatToNumber(builds.setups) })}
					</span>
				) : combinations === 1 ? (
					i18n.t('bulk_tab.settings.combination_singular')
				) : (
					i18n.t('bulk_tab.settings.combinations_count', { amount: formatToNumber(combinations) })
				)}
				{builds && builds.setups > 0 && (
					<>
						<br />
						<small className="text-base" data-testid="bulk-runs-count">
							{i18n.t('bulk_tab.settings.runs.builds', {
								bundles: i18n.t('bulk_tab.settings.runs.bundles', { count: builds.bundles }),
								encounters: i18n.t('bulk_tab.settings.runs.encounters', { count: builds.encounters }),
							})}
							{': '}
							{i18n.t('bulk_tab.settings.runs.total', { count: builds.runs, runs: formatToNumber(builds.runs) })}
						</small>
					</>
				)}
				<br />
				<small className="text-base">
					{formatToNumber(builds ? builds.totalIterations : iterations)} {i18n.t('bulk_tab.settings.iterations')}
				</small>
				{builds && builds.runs === 0 && (
					<small className="block text-base font-normal text-muted" data-testid="bulk-runs-hint">
						{untickedColumns(builds).map(column => (
							<span key={column} className="block">
								{i18n.t('bulk_tab.settings.runs.tick', { column: i18n.t(`bulk_tab.builds.columns.${column}.title`) })}
							</span>
						))}
					</small>
				)}
				{/* Simulate Batch waits for a second build to compare, as `canRunBuildsBatch` does. */}
				{builds && builds.runs > 0 && builds.builds <= 1 && (
					<small className="block text-base font-normal text-muted" data-testid="bulk-runs-hint">
						{i18n.t('bulk_tab.settings.runs.second_build')}
					</small>
				)}
				{!builds && error && (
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
