import i18n from '@i18n/config';

import { useResultsTable } from '../../hooks/useResultsTable';
import { type PaneRows, upgradeRowCount } from '../../model/results_view';
import { BelowCutoffGroup } from '../BelowCutoffGroup';
import { EmptyState } from '../EmptyState';
import { ResultRows, ResultsTable, type RowContext, ScreenReaderResultsHead, ShowAllRowsButton, SortableResultsHead } from '../ResultsTable';

export interface ResultsPaneProps {
	rows: PaneRows;
	rowContext: RowContext;
	rowCap: number;
	expanded: boolean;
	onExpandedChange: (expanded: boolean) => void;
	groupOpen: boolean;
	onGroupOpenChange: (open: boolean) => void;
}

export const ResultsPane = ({ rows, rowContext, rowCap, expanded, onExpandedChange, groupOpen, onGroupOpenChange }: ResultsPaneProps) => {
	const { main, notUpgradeKeys, belowCutoff, emptyReason } = rows;
	const mainTable = useResultsTable(main, rowContext);
	const groupTable = useResultsTable(belowCutoff, rowContext);
	return (
		<>
			{main.length > 0 ? (
				<>
					<ResultsTable>
						<SortableResultsHead table={mainTable} />
						<ResultRows table={mainTable} rowContext={rowContext} notUpgradeKeys={notUpgradeKeys} upgradeRowCap={expanded ? Infinity : rowCap} />
					</ResultsTable>
					<ShowAllRowsButton rowCount={upgradeRowCount(rows)} rowCap={rowCap} expanded={expanded} onExpandedChange={onExpandedChange} />
				</>
			) : belowCutoff.length > 0 ? null : emptyReason === 'no-upgrades' ? (
				<EmptyState
					title={i18n.t('upgrades_tab.results.empty_no_upgrades', { ns: 'upgrades' })}
					body={i18n.t('upgrades_tab.results.empty_no_upgrades_body', { ns: 'upgrades' })}
				/>
			) : (
				<EmptyState body={i18n.t('upgrades_tab.results.empty_no_source_row', { ns: 'upgrades' })} />
			)}
			{belowCutoff.length > 0 && (
				<BelowCutoffGroup
					head={main.length > 0 ? <ScreenReaderResultsHead table={groupTable} /> : <SortableResultsHead table={groupTable} />}
					table={groupTable}
					rowContext={rowContext}
					open={groupOpen}
					onOpenChange={onGroupOpenChange}
				/>
			)}
		</>
	);
};
