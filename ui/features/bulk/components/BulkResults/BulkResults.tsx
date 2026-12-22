import i18n from '@i18n/config';
import { Icon } from '@ui-kit/Icon';

import { useBulkMode } from '../../hooks/useBulkMode';
import { useBulkResults } from '../../hooks/useBulkResults';
import { useBulkState } from '../../hooks/useBulkState';
import { bulkModeStarted } from '../../model/mode';
import { BulkResultRow } from './BulkResultRow';

export interface BulkResultsProps {
	/** Index of the finished encounter whose ranking to show. */
	selected?: number;
}

export const BulkResults = ({ selected = 0 }: BulkResultsProps) => {
	const { builds } = useBulkMode();
	const results = useBulkResults();
	const started = useBulkState(slice => bulkModeStarted(builds, slice));

	if (!results) {
		// Starting a run empties the pane, so the invitation to run one does not come back.
		return started ? null : <div className="flex items-center justify-center p-6">{i18n.t('bulk_tab.results.run_simulation')}</div>;
	}

	const shown = (results[selected] ?? results[0]).results;
	return (
		<>
			{shown.skippedByConstraints > 0 && (
				<div className="mb-6 text-sm text-muted" data-testid="bulk-results-constraints-note">
					<Icon name="filter" className="mr-1" />
					{i18n.t(builds ? 'bulk_tab.results.skipped_bundles_by_constraints' : 'bulk_tab.results.skipped_by_constraints', {
						skipped: shown.skippedByConstraints,
						total: shown.checkedByConstraints,
					})}
				</div>
			)}
			{shown.chains.map((chain, chainIdx) =>
				chain.length > 1 ? (
					<div
						key={chainIdx}
						className="mb-6 flex flex-col rounded-md border border-l-3 border-border border-l-warning px-4 py-2"
						data-testid="bulk-results-tie-group">
						<span className="mb-6">{i18n.t('bulk_tab.results.tied_group')}</span>
						{chain.map((result, idx) => (
							<BulkResultRow key={idx} result={result} results={shown} />
						))}
					</div>
				) : (
					<BulkResultRow key={chainIdx} result={chain[0]} results={shown} />
				),
			)}
		</>
	);
};
