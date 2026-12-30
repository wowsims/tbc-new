import { loadEnglishBundles } from '@features/upgrades/testing/locales';
import { SimHostProvider } from '@sim/context/SimHostContext';
import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { fakeTabHost } from '../../testing/fake_tab_host';
import { fixtureRow, RANKING_FIXTURE } from '../../testing/ranking_fixture';

vi.mock('../RowToggles', () => ({ FavoriteToggle: () => <span data-testid="favorite-stub" />, BatchToggle: () => <span data-testid="batch-stub" /> }));
vi.mock('@ui-kit/hooks/useActionId', () => ({ useActionId: () => ({ iconUrl: '', name: '', href: '', ready: true }) }));

const { ResultRows, ResultsTable } = await import('./ResultsTable');
const { useResultsTable } = await import('../../hooks/useResultsTable');
type RankedItem = import('../../model/engine/rank').RankedItem;
type RowContext = import('./ResultRow').RowContext;

loadEnglishBundles({ character: true });

const RANKED = 200;
const VIEWPORT = 900;
const ROW_HEIGHT = 43;
const TABLE_TOP = 300;

const CONTEXT: RowContext = { itemOf: () => undefined, sim: fakeTabHost().sim, rankingContext: {}, gearSetBadgesOf: () => [], bisHeadingsOf: () => [] };
const ROWS: RankedItem[] = Array.from({ length: RANKED }, (_unused, index) => ({
	...fixtureRow(index % RANKING_FIXTURE.items.length),
	itemId: 100_000 + index,
	rank: index + 1,
}));

const Bare = ({ rows }: { rows: readonly RankedItem[] }) => {
	const table = useResultsTable(rows, CONTEXT);
	return (
		<ResultsTable>
			<ResultRows table={table} rowContext={CONTEXT} />
		</ResultsTable>
	);
};

let scrollBox: HTMLElement;
const rowRect = HTMLTableRowElement.prototype.getBoundingClientRect;
const sectionRect = HTMLTableSectionElement.prototype.getBoundingClientRect;
beforeEach(() => {
	scrollBox = document.createElement('div');
	scrollBox.dataset.testid = 'sim-ui';
	Object.defineProperty(scrollBox, 'offsetHeight', { value: VIEWPORT, configurable: true });
	Object.defineProperty(scrollBox, 'offsetWidth', { value: 1280, configurable: true });
	document.body.append(scrollBox);
	HTMLTableRowElement.prototype.getBoundingClientRect = () => DOMRect.fromRect({ width: 1280, height: ROW_HEIGHT });
	HTMLTableSectionElement.prototype.getBoundingClientRect = () => DOMRect.fromRect({ y: TABLE_TOP - scrollBox.scrollTop, width: 1280 });
});
afterEach(() => {
	HTMLTableRowElement.prototype.getBoundingClientRect = rowRect;
	HTMLTableSectionElement.prototype.getBoundingClientRect = sectionRect;
	document.body.replaceChildren();
});

const renderTable = () => {
	const container = scrollBox.appendChild(document.createElement('div'));
	return render(
		<SimHostProvider host={fakeTabHost({ player: { getSpec: () => undefined } })}>
			<Bare rows={ROWS} />
		</SimHostProvider>,
		{ container },
	);
};

const tbodyOf = (container: HTMLElement) => container.querySelector<HTMLElement>('[data-testid="upgrades-result-rows"]')!;
const renderedIndexes = (container: HTMLElement) =>
	[...container.querySelectorAll<HTMLElement>('[data-testid="upgrades-result-row"]')].map(row => row.dataset.index);
const renderedPairs = (container: HTMLElement) =>
	[...container.querySelectorAll<HTMLElement>('[data-testid="upgrades-result-row"]')].map(row => [row.dataset.index, row.dataset.itemId]);
const ownRows = (indexes: readonly (string | undefined)[]) => indexes.map(index => [index, String(ROWS[Number(index)].itemId)]);
const spacers = (container: HTMLElement) => container.querySelectorAll('[data-testid="upgrades-row-spacer"]');

const consecutiveIndexes = (first: number, count: number) => Array.from({ length: count }, (_unused, offset) => String(first + offset));

describe('ResultRows windowed by useVirtualRows', () => {
	it('counts every ranked row on the tbody while it renders only the first screen of them', () => {
		const { container } = renderTable();
		const indexes = renderedIndexes(container);

		expect(tbodyOf(container).dataset.rowCount).toBe(String(RANKED));
		expect(indexes.length).toBeGreaterThan(0);
		expect(indexes.length).toBeLessThan(RANKED);
		expect(indexes).toEqual(consecutiveIndexes(0, indexes.length));
		expect(renderedPairs(container)).toEqual(ownRows(indexes));
		expect(spacers(container)).toHaveLength(1);
	});

	it('keeps the full count and renders a spacer row above and below the rendered rows once the page is scrolled into the table', async () => {
		const { container } = renderTable();

		Object.defineProperty(scrollBox, 'scrollTop', { value: TABLE_TOP + (RANKED / 2) * ROW_HEIGHT, configurable: true });
		await act(async () => {
			scrollBox.dispatchEvent(new Event('scroll'));
		});
		const indexes = renderedIndexes(container);

		expect(tbodyOf(container).dataset.rowCount).toBe(String(RANKED));
		expect(Number(indexes[0])).toBeGreaterThan(0);
		expect(Number(indexes.at(-1))).toBeLessThan(RANKED - 1);
		expect(indexes).toEqual(consecutiveIndexes(Number(indexes[0]), indexes.length));
		expect(renderedPairs(container)).toEqual(ownRows(indexes));
		expect(spacers(container)).toHaveLength(2);
	});
});
