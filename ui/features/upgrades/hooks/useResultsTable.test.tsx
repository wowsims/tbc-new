import { loadEnglishBundles } from '@features/upgrades/testing/locales';
import { SimHostProvider } from '@sim/context/SimHostContext';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it } from 'vitest';

import type { RowContext } from '../components/ResultsTable/ResultRow';
import type { RankedItem } from '../model/engine/rank';
import type { DpsSortKey } from '../model/results_columns';
import { type ResultsSort, selectSort } from '../model/upgrades_store';
import { fakeTabHost } from '../testing/fake_tab_host';
import { fixtureRow } from '../testing/ranking_fixture';
import { useResultsTable } from './useResultsTable';
import { upgradesStoreFor } from './useUpgradesStore';

loadEnglishBundles({ character: true });

const ROWS = [fixtureRow(0), fixtureRow(2), fixtureRow(6), fixtureRow(3)];

let host: ReturnType<typeof fakeTabHost>;
beforeEach(() => {
	host = fakeTabHost({ player: { getSpec: () => undefined } });
});

const storedSort = () => selectSort(upgradesStoreFor(host).getState());

interface TableSetup {
	dpsKey?: DpsSortKey;
	sortable?: boolean;
	hiddenSources?: readonly string[];
}

const renderTable = (rows: readonly RankedItem[], stored: ResultsSort, { dpsKey, sortable, hiddenSources }: TableSetup = {}) => {
	upgradesStoreFor(host).getState().setSort(stored);
	const context: RowContext = {
		itemOf: () => undefined,
		sim: host.sim,
		rankingContext: {},
		gearSetBadgesOf: () => [],
		bisHeadingsOf: () => [],
		dpsKey,
		hiddenSources,
	};
	const hook = renderHook(
		() => {
			return useResultsTable(rows, context, { sortable });
		},
		{ wrapper: ({ children }: { children: ReactNode }) => <SimHostProvider host={host}>{children}</SimHostProvider> },
	);
	return {
		ids: () => hook.result.current.getRowModel().rows.map(row => row.original.itemId),
		click: (columnId: string) => act(() => hook.result.current.getColumn(columnId)!.toggleSorting()),
	};
};

const ids = (rows: readonly RankedItem[], sorting: ResultsSort, dpsKey?: DpsSortKey) => renderTable(rows, sorting, { dpsKey }).ids();

describe('a results column click', () => {
	it('flips the direction on a second click of the same column, and never clears it', () => {
		const table = renderTable(ROWS, []);
		table.click('item');
		table.click('item');
		expect(storedSort()).toEqual([{ id: 'item', desc: false }]);
		table.click('item');
		expect(storedSort()).toEqual([{ id: 'item', desc: true }]);
	});

	it('starts a different column fresh at descending', () => {
		const table = renderTable(ROWS, [{ id: 'item', desc: false }]);
		table.click('source');
		expect(storedSort()).toEqual([{ id: 'source', desc: true }]);
	});

	it('reorders every other sortable table on the page', () => {
		const clicked = renderTable(ROWS, []);
		const other = renderTable(ROWS, []);
		clicked.click('item');
		expect(other.ids()).toEqual([33688, 32332, 30905, 32235]);
	});
});

describe('a table of a run in flight', () => {
	it('keeps the order it is given whatever the stored sort, and after a sort click elsewhere', () => {
		const inFlight = renderTable(ROWS, [{ id: 'item', desc: false }], { sortable: false });
		const sortable = renderTable(ROWS, []);
		expect(inFlight.ids()).toEqual([32332, 32235, 30905, 33688]);

		sortable.click('slot');
		expect(inFlight.ids()).toEqual([32332, 32235, 30905, 33688]);
	});
});

describe('the results table sort', () => {
	it('keeps the engine order with no sort', () => {
		expect(ids(ROWS, [])).toEqual([32332, 32235, 30905, 33688]);
	});

	it.each([
		{ by: 'item name, ignoring case', id: 'item', asc: [32235, 30905, 32332, 33688], desc: [33688, 32332, 30905, 32235] },
		{ by: 'ΔDPS', id: 'delta_dps', asc: [30905, 33688, 32235, 32332], desc: [32332, 32235, 33688, 30905] },
		{ by: 'the slot label', id: 'slot', asc: [30905, 32235, 32332, 33688], desc: [32332, 33688, 32235, 30905] },
		{ by: 'the source its cell names, boss included', id: 'source', asc: [32235, 32332, 30905, 33688], desc: [33688, 30905, 32332, 32235] },
	])('sorts by $by', ({ id, asc, desc }) => {
		expect(ids(ROWS, [{ id, desc: false }])).toEqual(asc);
		expect(ids(ROWS, [{ id, desc: true }])).toEqual(desc);
	});

	it('keeps the engine order between rows with the same source, in both directions', () => {
		const sameBoss = [fixtureRow(0), { ...fixtureRow(2), source: fixtureRow(0).source }];
		expect(ids(sameBoss, [{ id: 'source', desc: true }])).toEqual([32332, 32235]);
		expect(ids(sameBoss, [{ id: 'source', desc: false }])).toEqual([32332, 32235]);
	});

	it('sorts a row whose first source is hidden on the source its cell names', () => {
		const hyjalOrBlackTemple: RankedItem = {
			...fixtureRow(1),
			sources: [fixtureRow(1).source, { kind: 'raid', zone: 'Black Temple', boss: 'Illidan Stormrage' }],
		};
		const rows = [fixtureRow(7), hyjalOrBlackTemple];
		expect(renderTable(rows, [{ id: 'source', desc: false }]).ids()).toEqual([28830, 30902]);
		expect(renderTable(rows, [{ id: 'source', desc: false }], { hiddenSources: ['Hyjal Summit'] }).ids()).toEqual([30902, 28830]);
	});
});

describe('the results table sort with a ΔDPS key', () => {
	it('sorts the ΔDPS column on the key it is given', () => {
		const boosted = (row: { itemId: number; deltaDps: number }) => row.deltaDps + (row.itemId === 30905 ? 100 : 0);
		expect(ids(ROWS, [{ id: 'delta_dps', desc: true }], boosted)).toEqual([30905, 32332, 32235, 33688]);
	});

	it('leaves the other columns alone', () => {
		const constant = () => 0;
		expect(ids(ROWS, [{ id: 'item', desc: false }], constant)).toEqual(ids(ROWS, [{ id: 'item', desc: false }]));
	});
});
