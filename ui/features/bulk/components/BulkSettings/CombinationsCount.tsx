import i18n from '@i18n/config';
import { useSim } from '@sim/context/SimHostContext';
import { formatToNumber } from '@sim/utils/format';

import { useBulkMode } from '../../hooks/useBulkMode';
import { useBulkState } from '../../hooks/useBulkState';
import type { BulkBuildsCount } from '../../model/builds/builds';
import { bulkIterationsLimit } from '../../model/run/limits';
import { bulkTopResults } from '../../model/run/top_results';
import { bulkGearIterations } from '../../model/selectors';
import { BULK_COUNT_LIST_CLASS, BulkCountError, BulkCountRow } from '../BulkCountRow';
import { TotalIterations } from '../TotalIterations';

type CombinationsCountBuilds = Pick<BulkBuildsCount, 'setups' | 'bundles' | 'encounters' | 'runs' | 'builds' | 'totalIterations' | 'largestRequestIterations'>;

export interface CombinationsCountViewProps {
	/** A spinner replaces the numbers while the count is not final. */
	pending: boolean;
	combinations: number;
	iterations: number;
	iterationsLimit: number;
	/** Whether the limit warning ends with a hint to lower Top results. It is true while the Top results control shows. */
	topResultsHint?: boolean;
	/** Null in Gear mode, which counts the combinations and iterations of its one run. */
	builds: CombinationsCountBuilds | null;
	// Why the selection gives no combination, shown under the numbers.
	error?: string | null;
}

const untickedColumns = (builds: CombinationsCountBuilds) =>
	(
		[
			['builds', builds.bundles],
			['encounters', builds.encounters],
		] as const
	).flatMap(([column, count]) => (count === 0 ? [column] : []));

export const CombinationsCountView = ({
	pending,
	combinations,
	iterations,
	iterationsLimit,
	topResultsHint = false,
	builds,
	error,
}: CombinationsCountViewProps) => {
	// A Builds batch sends its runs one at a time, so the limit is per run.
	const overLimit = builds ? builds.largestRequestIterations > iterationsLimit : !pending && iterations > iterationsLimit;

	return (
		<>
			<dl className={BULK_COUNT_LIST_CLASS} data-testid="bulk-combinations-count">
				{builds ? (
					<BulkCountRow label={i18n.t('bulk_tab.settings.gear_setups')} value={builds.setups} pending={pending} testId="bulk-gear-setups" />
				) : (
					<BulkCountRow label={i18n.t('bulk_tab.settings.combinations')} value={combinations} pending={pending} testId="bulk-combinations" />
				)}
				{builds && builds.setups > 0 && (
					<>
						<dt className="self-start font-normal" data-testid="bulk-runs-label">
							{i18n.t('bulk_tab.settings.runs.builds', {
								bundles: i18n.t('bulk_tab.settings.runs.bundles', { count: builds.bundles }),
								encounters: i18n.t('bulk_tab.settings.runs.encounters', { count: builds.encounters }),
							})}
						</dt>
						<dd className="mb-0 self-start text-right font-bold tabular-nums" data-testid="bulk-runs-count">
							{i18n.t('bulk_tab.settings.runs.total', { count: builds.runs, runs: formatToNumber(builds.runs) })}
						</dd>
					</>
				)}
				<TotalIterations
					pending={pending}
					iterations={builds ? builds.totalIterations : iterations}
					empty={!builds && !error && combinations < 2}
					overLimit={overLimit}
					iterationsLimit={iterationsLimit}
					topResultsHint={topResultsHint}
				/>
				{builds && !pending && builds.runs === 0 && (
					<dd className="col-span-2 mb-0 text-sm text-gray-400" data-testid="bulk-runs-hint">
						{untickedColumns(builds).map(column => (
							<p key={column} className="mb-0">
								{i18n.t('bulk_tab.settings.runs.tick', { column: i18n.t(`bulk_tab.builds.columns.${column}.title`) })}
							</p>
						))}
					</dd>
				)}
				{/* Simulate Batch waits for a second build to compare, as `canRunBuildsBatch` does. */}
				{builds && !pending && builds.runs > 0 && builds.builds <= 1 && (
					<dd className="col-span-2 mb-0 text-sm text-gray-400" data-testid="bulk-runs-hint">
						{i18n.t('bulk_tab.settings.runs.second_build')}
					</dd>
				)}
			</dl>
			{!builds && !pending && error && <BulkCountError error={error} />}
		</>
	);
};

export const CombinationsCount = ({ builds, pending }: Pick<CombinationsCountViewProps, 'builds' | 'pending'>) => {
	const sim = useSim();
	const combinations = useBulkState(slice => slice.combinations);
	const { powerTools } = useBulkMode();
	const iterations = useBulkState(slice => bulkGearIterations(slice, bulkTopResults(powerTools, slice)));
	const error = useBulkState(slice => slice.combinationsError);

	return (
		<CombinationsCountView
			pending={pending}
			combinations={combinations}
			iterations={iterations}
			iterationsLimit={bulkIterationsLimit(sim.isNative)}
			topResultsHint={powerTools}
			builds={builds}
			error={error}
		/>
	);
};
