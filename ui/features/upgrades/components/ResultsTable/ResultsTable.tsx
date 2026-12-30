import type { Row } from '@tanstack/react-table';
import { type ComponentPropsWithoutRef, useMemo, useRef, useState } from 'react';

import { type ResultsTableFeatures, type ResultsTableModel, useResultsTable } from '../../hooks/useResultsTable';
import { useVirtualRows } from '../../hooks/useVirtualRows';
import type { RankedItem } from '../../model/engine/rank';
import { ALL_SLOTS_ROW_CAP, simmedBestFirst } from '../../model/results_view';
import { ResultRow, type RowContext } from './ResultRow';
import { RESULTS_COLGROUP, RESULTS_COLUMN_COUNT, SortableResultsHead } from './ResultsTableHead';
import { ShowAllRowsButton } from './ShowAllRowsButton';

export type ResultsTableProps = Omit<ComponentPropsWithoutRef<'table'>, 'className'>;

export const ResultsTable = ({ children, ...attributes }: ResultsTableProps) => (
	<div data-testid="upgrades-table-scroll" className="relative overflow-x-auto">
		<table {...attributes} className="w-full min-w-172 table-fixed" data-testid="upgrades-results-table">
			{RESULTS_COLGROUP}
			{children}
		</table>
	</div>
);

export interface ResultRowsProps {
	table: ResultsTableModel;
	rowContext: RowContext;
	notUpgradeKeys?: ReadonlySet<string>;
	upgradeRowCap?: number;
}

export interface ProvisionalResultsTableProps {
	landedRows: readonly RankedItem[];
	rowContext: RowContext;
}

export const ProvisionalResultsTable = ({ landedRows, rowContext }: ProvisionalResultsTableProps) => {
	const [expanded, setExpanded] = useState(false);
	const rows = useMemo(() => simmedBestFirst(landedRows), [landedRows]);
	const table = useResultsTable(rows, rowContext, { sortable: false });
	return (
		<>
			<ResultsTable data-provisional="true">
				<SortableResultsHead table={table} />
				<ResultRows table={table} rowContext={rowContext} upgradeRowCap={expanded ? Infinity : ALL_SLOTS_ROW_CAP} />
			</ResultsTable>
			<ShowAllRowsButton rowCount={rows.length} rowCap={ALL_SLOTS_ROW_CAP} expanded={expanded} onExpandedChange={setExpanded} />
		</>
	);
};

const RowSpacer = ({ height }: { height: number }) => (
	<tr data-testid="upgrades-row-spacer" aria-hidden="true">
		<td colSpan={RESULTS_COLUMN_COUNT} style={{ height }} />
	</tr>
);

const NO_KEYS: ReadonlySet<string> = new Set();

const withFirstUpgrades = (sorted: readonly Row<ResultsTableFeatures, RankedItem>[], upgradeRowCap: number, notUpgradeKeys: ReadonlySet<string>) => {
	let upgradesKept = 0;
	return sorted.filter(row => {
		if (notUpgradeKeys.has(row.id)) return true;
		upgradesKept += 1;
		return upgradesKept <= upgradeRowCap;
	});
};

export const ResultRows = ({ table, rowContext, notUpgradeKeys = NO_KEYS, upgradeRowCap = Infinity }: ResultRowsProps) => {
	const sorted = table.getRowModel().rows;
	const rows = useMemo(() => withFirstUpgrades(sorted, upgradeRowCap, notUpgradeKeys), [sorted, upgradeRowCap, notUpgradeKeys]);
	const tbodyRef = useRef<HTMLTableSectionElement>(null);
	const keys = useMemo(() => rows.map(row => row.id), [rows]);
	const { indexes, paddingTop, paddingBottom, measureRow } = useVirtualRows(keys, tbodyRef);
	return (
		<tbody ref={tbodyRef} data-testid="upgrades-result-rows" data-row-count={rows.length}>
			{paddingTop > 0 && <RowSpacer height={paddingTop} />}
			{indexes.map(index => {
				const row = rows[index];
				if (!row) return null;
				return (
					<ResultRow
						key={row.id}
						ref={measureRow}
						row={row.original}
						position={index + 1}
						context={rowContext}
						notUpgrade={notUpgradeKeys.has(row.id)}
					/>
				);
			})}
			{paddingBottom > 0 && <RowSpacer height={paddingBottom} />}
		</tbody>
	);
};
