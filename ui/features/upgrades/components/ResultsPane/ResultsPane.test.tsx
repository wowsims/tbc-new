import { loadEnglishBundles } from '@features/upgrades/testing/locales';
import { SimHostProvider } from '@sim/context/SimHostContext';
import type { IndividualSimHost } from '@sim/sim_host';
import { fireEvent, render, within } from '@testing-library/react';
import { type ComponentProps, useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RankedItem } from '../../model/engine/rank';
import type { PaneRows } from '../../model/results_view';
import { fakeTabHost } from '../../testing/fake_tab_host';
import { fixtureRow, numberedUpgradeRows, RANKING_FIXTURE } from '../../testing/ranking_fixture';

vi.mock('../RowToggles', () => ({ FavoriteToggle: () => <span data-testid="favorite-stub" />, BatchToggle: () => <span data-testid="batch-stub" /> }));
vi.mock('@ui-kit/hooks/useActionId', () => ({ useActionId: () => ({ iconUrl: '', name: '', href: '', ready: true }) }));

vi.mock('../../hooks/useVirtualRows', () => ({
	useVirtualRows: (keys: readonly string[]) => ({ indexes: keys.map((_key, index) => index), paddingTop: 0, paddingBottom: 0, measureRow: () => {} }),
}));

const { ResultsPane } = await import('./ResultsPane');
const { upgradesStoreFor } = await import('../../hooks/useUpgradesStore');

loadEnglishBundles({ character: true });

const CONTEXT = { itemOf: () => undefined, sim: fakeTabHost().sim, rankingContext: {}, gearSetBadgesOf: () => [], bisHeadingsOf: () => [] };

let host: IndividualSimHost<any>;
beforeEach(() => {
	host = fakeTabHost({ player: { getSpec: () => undefined } });
});
type PaneProps = Omit<ComponentProps<typeof ResultsPane>, 'groupOpen' | 'onGroupOpenChange' | 'rowCap' | 'expanded' | 'onExpandedChange'>;
const Pane = (props: PaneProps) => {
	const [groupOpen, setGroupOpen] = useState(false);
	const [expanded, setExpanded] = useState(false);
	return <ResultsPane {...props} rowCap={25} groupOpen={groupOpen} onGroupOpenChange={setGroupOpen} expanded={expanded} onExpandedChange={setExpanded} />;
};
const paneRowsOf = (main: readonly RankedItem[], belowCutoff: readonly RankedItem[]): PaneRows => ({
	main: main.map(row => ({ ...row, belowCutoffInView: false })),
	notUpgradeKeys: new Set(),
	belowCutoff: belowCutoff.map(row => ({ ...row, belowCutoffInView: true })),
	emptyReason: 'no-upgrades',
});
const DPS_DESCENDING = [{ id: 'delta_dps', desc: true }];
const storeDpsSort = () => upgradesStoreFor(host).getState().setSort(DPS_DESCENDING);
const onPage = (props: PaneProps) =>
	render(
		<SimHostProvider host={host}>
			<Pane {...props} />
		</SimHostProvider>,
	);

describe('ResultsPane', () => {
	it('shows the main table as a sortable table and the rest in a collapsed group', () => {
		const { getAllByTestId, getByRole, getByTestId } = onPage({ rows: paneRowsOf([fixtureRow(0), fixtureRow(1)], [fixtureRow(5)]), rowContext: CONTEXT });

		expect(getAllByTestId('upgrades-results-table')).toHaveLength(1);
		expect(within(getByTestId('upgrades-results-table')).getAllByTestId('upgrades-result-row')).toHaveLength(2);
		expect(getByRole('button', { name: /^Item/ })).not.toBeNull();
		expect(getByRole('button', { name: '1 more item' })).not.toBeNull();
	});

	it('names the group columns for screen readers only, with the shared sort, under the main table head', () => {
		storeDpsSort();
		const { getByTestId } = onPage({ rows: paneRowsOf([fixtureRow(0)], [fixtureRow(5)]), rowContext: CONTEXT });
		const group = getByTestId('upgrades-below-cutoff');
		fireEvent.click(within(group).getByRole('button', { name: '1 more item' }));

		const headers = within(within(group).getByTestId('upgrades-results-table')).getAllByRole('columnheader');
		expect(headers.map(header => header.textContent)).toEqual(['Rank', 'Item', 'DPS', 'Slot', 'Source', 'Favorite', 'Batch sim']);
		expect(headers.map(header => header.getAttribute('aria-sort'))).toEqual([null, 'none', 'descending', 'none', 'none', null, null]);
		expect(within(group).queryByRole('button', { name: /^Item/ })).toBeNull();
	});

	it('gives the group its own sortable head when no main table sits above it', () => {
		const { getByTestId } = onPage({ rows: paneRowsOf([], [fixtureRow(5)]), rowContext: CONTEXT });
		const group = getByTestId('upgrades-below-cutoff');
		fireEvent.click(within(group).getByRole('button', { name: '1 more item' }));

		expect(within(group).getByRole('button', { name: /^Item/ })).not.toBeNull();
	});

	it('has no group when every row cleared the cutoff', () => {
		const { queryByTestId } = onPage({ rows: paneRowsOf([fixtureRow(0)], []), rowContext: CONTEXT });
		expect(queryByTestId('upgrades-below-cutoff')).toBeNull();
	});

	it('shows only the closed group, with no empty-state message, when the only row gained DPS below the cutoff', () => {
		const gainedBelowCutoff = fixtureRow(5);
		expect(gainedBelowCutoff.deltaDps).toBeGreaterThan(0);
		expect(gainedBelowCutoff.deltaDps).toBeLessThan(RANKING_FIXTURE.cutoff.absDps);
		const rowContext = { ...CONTEXT, rankingContext: { ranking: RANKING_FIXTURE } };
		const { getByRole, queryByTestId } = onPage({ rows: paneRowsOf([], [gainedBelowCutoff]), rowContext });

		expect(queryByTestId('upgrades-empty-state')).toBeNull();
		expect(queryByTestId('upgrades-results-table')).toBeNull();
		expect(getByRole('button', { name: '1 item that gains less than 3 DPS' })).not.toBeNull();
	});

	it('says it has no items to show, and suggests wider filters, when the pane has no row at all', () => {
		const { getByTestId } = onPage({ rows: paneRowsOf([], []), rowContext: CONTEXT });
		expect(getByTestId('upgrades-empty-state').textContent).toBe('No items to showTry widening your filters.');
	});

	it('shows no empty-state message beside the group when Filter by source emptied the main table', () => {
		const { getByTestId, queryByTestId } = onPage({ rows: { ...paneRowsOf([], [fixtureRow(5)]), emptyReason: 'no-source-row' }, rowContext: CONTEXT });
		expect(queryByTestId('upgrades-empty-state')).toBeNull();
		expect(getByTestId('upgrades-below-cutoff')).not.toBeNull();
	});

	it('says no row comes from the shown sources when Filter by source emptied the pane', () => {
		const { getByTestId } = onPage({ rows: { ...paneRowsOf([], []), emptyReason: 'no-source-row' }, rowContext: CONTEXT });
		expect(getByTestId('upgrades-empty-state').textContent).toBe('No rows from the shown sources.');
	});

	describe('with more upgrade rows than its cap', () => {
		const mainRowsIn = (container: HTMLElement) =>
			within(container.querySelector<HTMLElement>('[data-testid="upgrades-results-table"]')!).getAllByTestId('upgrades-result-row');
		const mainNamesIn = (container: HTMLElement) => mainRowsIn(container).map(row => within(row).getByTestId('upgrades-item-name').textContent);
		const thirty = numberedUpgradeRows(30, 'head');
		const bestFirstNames = thirty.map(row => row.name);

		it('shows the first 25 rows in the shared sort order, sorting every row before it cuts the list', () => {
			storeDpsSort();
			const { container } = onPage({ rows: paneRowsOf([...thirty].reverse(), []), rowContext: CONTEXT });

			expect(mainNamesIn(container)).toEqual(bestFirstNames.slice(0, 25));
		});

		it('shows every row after Show all, and the first rows again after Show fewer', () => {
			storeDpsSort();
			const { container, getByRole, queryByRole } = onPage({ rows: paneRowsOf(thirty, []), rowContext: CONTEXT });

			fireEvent.click(getByRole('button', { name: 'Show all 30' }));
			expect(mainNamesIn(container)).toEqual(bestFirstNames);
			expect(queryByRole('button', { name: 'Show all 30' })).toBeNull();

			fireEvent.click(getByRole('button', { name: 'Show fewer' }));
			expect(mainNamesIn(container)).toEqual(bestFirstNames.slice(0, 25));
			expect(queryByRole('button', { name: 'Show fewer' })).toBeNull();
		});

		it('offers no Show all when every row fits under the cap', () => {
			const { container, queryByRole } = onPage({ rows: paneRowsOf(thirty.slice(0, 25), []), rowContext: CONTEXT });

			expect(mainRowsIn(container)).toHaveLength(25);
			expect(queryByRole('button', { name: /^Show / })).toBeNull();
		});

		it('keeps every row in the below-cutoff group', () => {
			const below = numberedUpgradeRows(40, 'chest', 800_000);
			const { getByTestId } = onPage({ rows: paneRowsOf(thirty, below), rowContext: CONTEXT });
			const group = getByTestId('upgrades-below-cutoff');
			fireEvent.click(within(group).getByRole('button', { name: '40 more items' }));

			expect(within(group).getAllByTestId('upgrades-result-row')).toHaveLength(40);
		});
	});
});
