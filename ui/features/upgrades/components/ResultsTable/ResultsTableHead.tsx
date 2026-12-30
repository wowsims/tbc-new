import i18n from '@i18n/config';
import type { SortDirection as SortDir } from '@tanstack/react-table';
import { Button } from '@ui-kit/Button';
import clsx from 'clsx';
import type { ReactNode } from 'react';

import type { ResultsTableModel } from '../../hooks/useResultsTable';
import { SORT_COLUMN_IDS, type SortColumnId } from '../../model/results_columns';

type Column = 'rank' | SortColumnId | 'favorite' | 'batch';

const COLUMNS: readonly Column[] = ['rank', ...SORT_COLUMN_IDS, 'favorite', 'batch'];

export const RESULTS_COLUMN_COUNT = COLUMNS.length;

const COLUMN_WIDTH: Record<Column, string | undefined> = {
	rank: 'w-15',
	item: undefined,
	slot: 'w-28',
	delta_dps: 'w-24',
	source: 'w-36',
	favorite: 'w-9',
	batch: 'w-9',
};

export const RESULTS_COLGROUP = (
	<colgroup>
		{COLUMNS.map(column => (
			<col key={column} className={COLUMN_WIDTH[column]} />
		))}
	</colgroup>
);

const columnName = (column: Column) => i18n.t(`upgrades_tab.results.${column}`, { ns: 'upgrades' });

const columnClass = (column: SortColumnId) => clsx('py-1 pr-3', column === 'delta_dps' && 'text-right');

const sortDirOf = (table: ResultsTableModel, column: SortColumnId): SortDir | false => table.getColumn(column)?.getIsSorted() ?? false;

const ariaSort = (dir: SortDir | false) => {
	if (!dir) return 'none';
	return dir === 'asc' ? 'ascending' : 'descending';
};

const SortIndicator = ({ dir }: { dir: SortDir }) => (
	<>
		<span aria-hidden="true">{dir === 'asc' ? '▲' : '▼'}</span>
		<span className="sr-only">
			{i18n.t(dir === 'asc' ? 'upgrades_tab.results.sort_ascending' : 'upgrades_tab.results.sort_descending', { ns: 'upgrades' })}
		</span>
	</>
);

const HeadRow = ({ children }: { children: ReactNode }) => (
	<thead>
		<tr className="border-b border-b-border text-left">
			<th className="py-1 pr-3">{columnName('rank')}</th>
			{children}
			<th className="py-1">
				<span className="sr-only">{columnName('favorite')}</span>
			</th>
			<th className="py-1">
				<span className="sr-only">{columnName('batch')}</span>
			</th>
		</tr>
	</thead>
);

const isSortColumn = (column: Column): column is SortColumnId => (SORT_COLUMN_IDS as readonly Column[]).includes(column);

export const ScreenReaderResultsHead = ({ table }: { table: ResultsTableModel }) => (
	<thead>
		<tr>
			{COLUMNS.map(column => (
				<th key={column} className="p-0" aria-sort={isSortColumn(column) ? ariaSort(sortDirOf(table, column)) : undefined}>
					<span className="sr-only">{columnName(column)}</span>
				</th>
			))}
		</tr>
	</thead>
);

export interface SortableResultsHeadProps {
	table: ResultsTableModel;
}

export const SortableResultsHead = ({ table }: SortableResultsHeadProps) => (
	<HeadRow>
		{SORT_COLUMN_IDS.map(column => {
			if (!table.getColumn(column)?.getCanSort()) {
				return (
					<th key={column} className={columnClass(column)}>
						{columnName(column)}
					</th>
				);
			}
			const dir = sortDirOf(table, column);
			return (
				<th key={column} className={columnClass(column)} aria-sort={ariaSort(dir)}>
					<Button
						variant="unstyled"
						className="text-inherit [font:inherit] focus-visible:focus-ring"
						onClick={() => table.getColumn(column)?.toggleSorting()}>
						{columnName(column)}
						{dir && <SortIndicator dir={dir} />}
					</Button>
				</th>
			);
		})}
	</HeadRow>
);
