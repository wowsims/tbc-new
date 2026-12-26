import i18n from '@i18n/config';
import { Icon } from '@ui-kit/Icon';

import { useBulkMode } from '../../hooks/useBulkMode';
import { useBulkResults } from '../../hooks/useBulkResults';
import { BulkRankingList } from '../BulkRankingList';
import { BulkResultRow } from './BulkResultRow';

export interface BulkResultsProps {
	onActivateTab: (id: string) => void;
	/** Index of the finished encounter whose ranking to show. */
	selected: number;
}

export const BulkResults = ({ onActivateTab, selected }: BulkResultsProps) => {
	const { builds, runMode } = useBulkMode();
	const results = useBulkResults();

	if (!results) return null;

	const shown = results[selected].results;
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
			<BulkRankingList
				key={`${runMode}:${selected}`}
				chains={shown.chains}
				renderRow={result => <BulkResultRow result={result} results={shown} onActivateTab={onActivateTab} />}
			/>
		</>
	);
};
