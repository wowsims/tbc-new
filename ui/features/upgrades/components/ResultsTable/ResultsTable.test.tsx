import { loadEnglishBundles } from '@features/upgrades/testing/locales';
import { SimHostProvider } from '@sim/context/SimHostContext';
import type { IndividualSimHost } from '@sim/sim_host';
import type { SortingState } from '@tanstack/react-table';
import { fireEvent, render, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { fakeTabHost } from '../../testing/fake_tab_host';
import { fixtureRow, numberedUpgradeRows } from '../../testing/ranking_fixture';

vi.mock('../RowToggles', () => ({ FavoriteToggle: () => <span data-testid="favorite-stub" />, BatchToggle: () => <span data-testid="batch-stub" /> }));
vi.mock('@ui-kit/hooks/useActionId', () => ({ useActionId: () => ({ iconUrl: '', name: '', href: '', ready: true }) }));

vi.mock('../../hooks/useVirtualRows', () => {
	const measureRow = () => {};
	return { useVirtualRows: (keys: readonly string[]) => ({ indexes: keys.map((_key, index) => index), paddingTop: 0, paddingBottom: 0, measureRow }) };
});

const { ProvisionalResultsTable, ResultRows, ResultsTable } = await import('./ResultsTable');
const { ScreenReaderResultsHead, SortableResultsHead } = await import('./ResultsTableHead');
const { useResultsTable } = await import('../../hooks/useResultsTable');
const { selectSort, upgradesStoreFor } = await import('../../hooks/useUpgradesStore');
type RowContext = import('./ResultRow').RowContext;
type RankedItem = import('../../model/engine/rank').RankedItem;

loadEnglishBundles({ character: true });

const CONTEXT: RowContext = { itemOf: () => undefined, sim: fakeTabHost().sim, rankingContext: {}, gearSetBadgesOf: () => [], bisHeadingsOf: () => [] };
const FOUR = [fixtureRow(0), fixtureRow(3), fixtureRow(1), fixtureRow(2)];

const cellsOf = (row: HTMLElement | undefined) =>
	row
		? within(row)
				.getAllByRole('cell')
				.map(cell => cell.textContent)
		: [];

const rowsOf = (table: HTMLElement) => within(table).getAllByTestId('upgrades-result-row');
const namesOf = (table: HTMLElement) => rowsOf(table).map(row => within(row).getByTestId('upgrades-item-name').textContent);
const placesOf = (table: HTMLElement) => rowsOf(table).map(row => [row.dataset.index, row.dataset.itemId, cellsOf(row)[0]]);
const ID_BY_NAME = new Map(FOUR.map(row => [row.name, String(row.itemId)]));
const placesFor = (names: readonly string[]) => names.map((name, index) => [String(index), ID_BY_NAME.get(name), String(index + 1)]);

let host: IndividualSimHost<any>;
beforeEach(() => {
	host = fakeTabHost({ player: { getSpec: () => undefined } });
});
const onPage = (node: ReactNode) => <SimHostProvider host={host}>{node}</SimHostProvider>;
const storeSort = (sorting: SortingState) => upgradesStoreFor(host).getState().setSort(sorting);
const storedSort = () => selectSort(upgradesStoreFor(host).getState());

const Bare = ({ rows }: { rows: readonly RankedItem[] }) => {
	const table = useResultsTable(rows, CONTEXT);
	return (
		<ResultsTable>
			<ResultRows table={table} rowContext={CONTEXT} />
		</ResultsTable>
	);
};

const Sortable = ({ rows }: { rows: readonly RankedItem[] }) => {
	const table = useResultsTable(rows, CONTEXT);
	return (
		<ResultsTable>
			<SortableResultsHead table={table} />
			<ResultRows table={table} rowContext={CONTEXT} />
		</ResultsTable>
	);
};

const UnderAnotherHead = ({ rows }: { rows: readonly RankedItem[] }) => {
	const table = useResultsTable(rows, CONTEXT);
	return (
		<ResultsTable>
			<ScreenReaderResultsHead table={table} />
			<ResultRows table={table} rowContext={CONTEXT} />
		</ResultsTable>
	);
};

const bare = (rows: readonly RankedItem[]) => onPage(<Bare rows={rows} />);

describe('ResultsTable', () => {
	it('keeps each row’s element when rows arrive ahead of it, because rows are keyed by item', () => {
		const [first, second] = [fixtureRow(0), fixtureRow(1)];
		const { getByTestId, rerender } = render(bare([second]));
		const before = getByTestId('upgrades-results-table').querySelector(`[data-item-id="${second.itemId}"]`);

		rerender(bare([first, second]));
		expect(getByTestId('upgrades-results-table').querySelector(`[data-item-id="${second.itemId}"]`)).toBe(before);
		expect(placesOf(getByTestId('upgrades-results-table'))).toEqual(placesFor([first.name, second.name]));
	});

	it('marks the sorted column for assistive tech, and stores the sort of the header clicked', () => {
		storeSort([{ id: 'delta_dps', desc: true }]);
		const { getByRole, getAllByRole } = render(onPage(<Sortable rows={FOUR} />));

		const ariaSorts = getAllByRole('columnheader').map(th => th.getAttribute('aria-sort'));
		expect(ariaSorts).toEqual([null, 'none', 'descending', 'none', 'none', null, null]);
		expect(getByRole('button', { name: /^DPS/ }).textContent).toBe('DPS▼sorted descending');

		fireEvent.click(getByRole('button', { name: /^Source/ }));
		expect(storedSort()).toEqual([{ id: 'source', desc: true }]);
		fireEvent.click(getByRole('button', { name: /^Item/ }));
		expect(storedSort()).toEqual([{ id: 'item', desc: true }]);
		fireEvent.click(getByRole('button', { name: /^Item/ }));
		expect(storedSort()).toEqual([{ id: 'item', desc: false }]);
		expect(getByRole('button', { name: /^Item/ }).textContent).toBe('Item▲sorted ascending');
	});

	it('renumbers the rows it moves when a header is clicked on a table already shown', () => {
		const { getByRole, getByTestId } = render(onPage(<Sortable rows={FOUR} />));
		const table = getByTestId('upgrades-results-table');
		const elementsBefore = new Map(rowsOf(table).map(row => [row.dataset.itemId, row]));
		expect(placesOf(table)).toEqual(placesFor(FOUR.map(row => row.name)));

		const ascending = ["Cataclysm's Edge", 'Cursed Vision of Sargeras', 'Torch of the Damned', "Vengeful Gladiator's Greatsword"];
		fireEvent.click(getByRole('button', { name: /^Item/ }));
		expect(storedSort()).toEqual([{ id: 'item', desc: true }]);
		expect(placesOf(table)).toEqual(placesFor([...ascending].reverse()));
		expect(rowsOf(table).every(row => elementsBefore.get(row.dataset.itemId) === row)).toBe(true);

		fireEvent.click(getByRole('button', { name: /^Item/ }));
		expect(storedSort()).toEqual([{ id: 'item', desc: false }]);
		expect(placesOf(table)).toEqual(placesFor(ascending));
		expect(rowsOf(table).every(row => elementsBefore.get(row.dataset.itemId) === row)).toBe(true);
	});

	it('replaces the sort on a shift-click rather than adding a second column', () => {
		const { getByRole } = render(onPage(<Sortable rows={FOUR} />));

		fireEvent.click(getByRole('button', { name: /^Source/ }));
		fireEvent.click(getByRole('button', { name: /^Item/ }), { shiftKey: true });
		expect(storedSort()).toEqual([{ id: 'item', desc: true }]);
	});

	it('has a plain head with no sort buttons while a run is in flight, and shows the rows landed so far best first whatever the stored sort', () => {
		storeSort([{ id: 'item', desc: false }]);
		const { getByTestId, queryByRole } = render(onPage(<ProvisionalResultsTable landedRows={FOUR} rowContext={CONTEXT} />));

		expect(getByTestId('upgrades-results-table').dataset.provisional).toBe('true');
		expect(queryByRole('button', { name: /^Item/ })).toBeNull();
		expect(within(getByTestId('upgrades-results-table')).getAllByRole('columnheader')).toHaveLength(7);
		expect(namesOf(getByTestId('upgrades-results-table'))).toEqual([
			'Torch of the Damned',
			"Cataclysm's Edge",
			'Cursed Vision of Sargeras',
			"Vengeful Gladiator's Greatsword",
		]);
	});

	it('shows the 25 best rows landed so far, all of them after Show all, and the 25 again after Show fewer', () => {
		const thirty = numberedUpgradeRows(30, 'head');
		const bestFirst = thirty.map(row => row.name);
		const { getByRole, getByTestId } = render(onPage(<ProvisionalResultsTable landedRows={[...thirty].reverse()} rowContext={CONTEXT} />));
		const table = getByTestId('upgrades-results-table');
		expect(namesOf(table)).toEqual(bestFirst.slice(0, 25));

		fireEvent.click(getByRole('button', { name: 'Show all 30' }));
		expect(namesOf(table)).toEqual(bestFirst);

		fireEvent.click(getByRole('button', { name: 'Show fewer' }));
		expect(namesOf(table)).toEqual(bestFirst.slice(0, 25));
	});

	it('gives a table with a visible head and one with a screen-reader head the same column widths, one per head cell', () => {
		const widths = (table: HTMLElement) => [...table.querySelectorAll('col')].map(col => col.className);
		const { getAllByTestId } = render(
			onPage(
				<>
					<ProvisionalResultsTable landedRows={FOUR} rowContext={CONTEXT} />
					<UnderAnotherHead rows={FOUR} />
				</>,
			),
		);
		const [visible, screenReader] = getAllByTestId('upgrades-results-table') as [HTMLElement, HTMLElement];

		expect(widths(visible)).toHaveLength(visible.querySelectorAll('thead th').length);
		expect(widths(screenReader)).toHaveLength(screenReader.querySelectorAll('thead th').length);
		expect(widths(screenReader)).toEqual(widths(visible));
	});
});
