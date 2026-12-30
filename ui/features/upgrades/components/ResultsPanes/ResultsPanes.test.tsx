import { loadEnglishBundles } from '@features/upgrades/testing/locales';
import { SimHostProvider } from '@sim/context/SimHostContext';
import type { IndividualSimHost } from '@sim/sim_host';
import { fireEvent, render, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RankedItem } from '../../model/engine/rank';
import { applyView } from '../../model/engine/view';
import { resultsViewFor, type ResultsViewResult, stoppedView } from '../../model/results_view';
import { fakeTabHost } from '../../testing/fake_tab_host';
import { numberedUpgradeRows, RANKING_FIXTURE, STOPPED_FIXTURE } from '../../testing/ranking_fixture';
import { activePane, clickTab, exportedIds, namesIn, tabLabels, tabStrip, upgradeIdsShown } from '../../testing/ui_results_dom';

vi.mock('../RowToggles', () => ({ FavoriteToggle: () => <span data-testid="favorite-stub" />, BatchToggle: () => <span data-testid="batch-stub" /> }));
vi.mock('@ui-kit/hooks/useActionId', () => ({ useActionId: () => ({ iconUrl: '', name: '', href: '', ready: true }) }));

vi.mock('../../hooks/useVirtualRows', () => ({
	useVirtualRows: (keys: readonly string[]) => ({ indexes: keys.map((_key, index) => index), paddingTop: 0, paddingBottom: 0, measureRow: () => {} }),
}));

const { ResultsPanes } = await import('./ResultsPanes');
const { upgradesStoreFor } = await import('../../hooks/useUpgradesStore');

loadEnglishBundles({ character: true });

const CONTEXT = { itemOf: () => undefined, sim: fakeTabHost().sim, rankingContext: {}, gearSetBadgesOf: () => [], bisHeadingsOf: () => [] };
const VIEW = applyView(RANKING_FIXTURE);

let host: IndividualSimHost<any>;
beforeEach(() => {
	host = fakeTabHost({ player: { getSpec: () => undefined } });
});
const panes = (view: ResultsViewResult) => (
	<SimHostProvider host={host}>
		<ResultsPanes view={view} rowContext={CONTEXT} />
	</SimHostProvider>
);

const BELOW_CUTOFF = /^\d+ (more )?items?\b/;
describe('ResultsPanes', () => {
	it('offers the Upgrades list and one tab per slot with a row, in slot order, counting each slot’s shortlist', () => {
		const { container } = render(panes(VIEW));
		expect(tabLabels(container)).toEqual(['Upgrades', 'Head (2)', 'Chest (2)', 'Legs (1)', 'Trinket 1 (1)', 'Main Hand (4)']);
	});

	it('links the shown tab to its pane and the other tabs to none', async () => {
		const { container } = render(panes(VIEW));
		const controls = () =>
			tabStrip(container)
				.getAllByRole('tab')
				.map(tab => tab.getAttribute('aria-controls'));
		expect(controls()).toEqual(['upgrades-pane-all-slots', '', '', '', '', '']);
		expect(container.querySelector('#upgrades-pane-all-slots')?.getAttribute('data-testid')).toBe('tab-pane');

		clickTab(container, 'Head');
		expect(controls()).toEqual(['', 'upgrades-pane-head', '', '', '', '']);
		await waitFor(() => expect(container.querySelector('#upgrades-pane-head')?.getAttribute('data-testid')).toBe('tab-pane'));
	});

	it('keeps no hidden pane in the document', async () => {
		const { container } = render(panes(VIEW));
		expect(container.querySelectorAll('[data-testid="tab-pane"]')).toHaveLength(1);

		clickTab(container, 'Head');
		await waitFor(() => expect(container.querySelectorAll('[data-testid="tab-pane"]')).toHaveLength(1));
		expect(container.querySelector('#upgrades-pane-all-slots')).toBeNull();
		expect(namesIn(activePane(container))).toEqual(['Cursed Vision of Sargeras', 'Lightbringer Faceguard']);
	});

	it('keeps a below-cutoff group open across a switch to another pane and back', async () => {
		const { container } = render(panes(VIEW));
		fireEvent.click(within(activePane(container)).getByRole('button', { name: BELOW_CUTOFF }));
		const groupRows = () => within(within(activePane(container)).getByTestId('upgrades-below-cutoff')).queryAllByTestId('upgrades-result-row');
		const opened = groupRows().length;
		expect(opened).toBeGreaterThan(0);

		clickTab(container, 'Head');
		await waitFor(() => expect(container.querySelector('#upgrades-pane-all-slots')).toBeNull());
		clickTab(container, 'Upgrades');
		await waitFor(() => expect(container.querySelector('#upgrades-pane-head')).toBeNull());
		expect(groupRows()).toHaveLength(opened);
	});

	it('exports the Upgrades list in the order the shared sort shows it, whichever pane is open', () => {
		const { container } = render(panes(VIEW));
		const shownIds = () =>
			within(activePane(container))
				.getAllByTestId('upgrades-result-row')
				.filter(row => row.dataset.worn !== 'true')
				.map(row => Number(row.dataset.itemId));

		fireEvent.click(within(activePane(container)).getByRole('button', { name: /^Item/ }));
		fireEvent.click(within(activePane(container)).getByRole('button', { name: /^Item/ }));
		clickTab(container, 'Head');
		clickTab(container, 'Upgrades');
		expect(exportedIds(container)).toEqual(shownIds().map(id => (id === 30993 ? 31098 : id)));
		expect(exportedIds(container)).toContain(31098);
	});

	it('exports the upgrades in the order the table shows them when no column is sorted, without the BiS-list row that is not an upgrade', () => {
		const items = RANKING_FIXTURE.items.map((row): RankedItem => (row.itemId === 32373 ? { ...row, bisTags: ['BiS'] } : row));
		const { container } = render(panes(applyView({ ...RANKING_FIXTURE, items })));
		const notUpgrade = within(activePane(container))
			.getAllByTestId('upgrades-result-row')
			.filter(row => row.dataset.notUpgrade === 'true')
			.map(row => Number(row.dataset.itemId));
		expect(notUpgrade).toEqual([32373]);
		expect(exportedIds(container)).toEqual(upgradeIdsShown(activePane(container)).map(id => (id === 30993 ? 31098 : id)));
	});

	it('leaves a BiS-list row below the cutoff out of the export', () => {
		const items = RANKING_FIXTURE.items.map((row): RankedItem => (row.itemId === 32373 ? { ...row, bisTags: ['BiS'] } : row));
		const { container } = render(panes(applyView({ ...RANKING_FIXTURE, items })));
		const shownIds = within(activePane(container))
			.getAllByTestId('upgrades-result-row')
			.map(row => Number(row.dataset.itemId));
		expect(shownIds).toContain(32373);
		expect(exportedIds(container)).not.toContain(32373);
	});

	it('closes a below-cutoff group that a new result took away, and shows it closed when it comes back', () => {
		const { container, rerender } = render(panes(VIEW));
		const trigger = () => within(activePane(container)).queryByRole('button', { name: BELOW_CUTOFF });
		fireEvent.click(trigger()!);
		expect(trigger()?.getAttribute('aria-expanded')).toBe('true');

		rerender(panes({ ...VIEW, rows: VIEW.rows.filter(row => !row.belowCutoffInView) }));
		expect(trigger()).toBeNull();
		rerender(panes(VIEW));
		expect(trigger()?.getAttribute('aria-expanded')).toBe('false');
	});

	it('under BiS only counts no rows for a slot with no BiS-list row, over an empty pane', () => {
		const bisOnly = resultsViewFor({ status: 'done', runId: 1, result: RANKING_FIXTURE }, { withSetPotential: false, onlyBis: true })!;
		const { container } = render(panes(bisOnly));
		expect(tabStrip(container).getByRole('tab', { name: /^Chest/ }).textContent).toBe('Chest (0)');

		clickTab(container, 'Chest');
		expect(namesIn(activePane(container))).toEqual([]);
	});

	it('falls back to the Upgrades list when the open slot has no rows in a new result', () => {
		const { container, rerender } = render(panes(VIEW));
		clickTab(container, 'Legs');
		expect(namesIn(activePane(container))).toEqual(['Lightbringer Greaves']);

		const withoutLegs = stoppedView({ ...STOPPED_FIXTURE, items: STOPPED_FIXTURE.items.filter(row => row.slot !== 'legs') });
		rerender(panes(withoutLegs));
		expect(tabLabels(container)).not.toContain('Legs (1)');
		expect(namesIn(activePane(container))).toEqual([
			'Torch of the Damned',
			"Cataclysm's Edge",
			'Cursed Vision of Sargeras',
			"Vengeful Gladiator's Greatsword",
			'Dragonspine Trophy',
			'Lightbringer Faceguard',
			'Twinblade of the Phoenix',
			'Lightbringer Breastplate',
			'Midnight Chestguard',
		]);
	});

	describe('with more upgrade rows than a pane shows at first', () => {
		const LONG_VIEW = applyView({ ...RANKING_FIXTURE, items: [...numberedUpgradeRows(30, 'head'), ...numberedUpgradeRows(20, 'chest', 800_000)] });
		const shownCount = (container: HTMLElement) => namesIn(activePane(container)).length;
		const showAll = (container: HTMLElement, total: number) =>
			fireEvent.click(within(activePane(container)).getByRole('button', { name: `Show all ${total}` }));

		it('shows 25 rows under Upgrades and 15 in a slot, while each slot tab counts every upgrade row in it', async () => {
			const { container } = render(panes(LONG_VIEW));
			expect(tabLabels(container)).toEqual(['Upgrades', 'Head (30)', 'Chest (20)']);
			expect(shownCount(container)).toBe(25);

			clickTab(container, 'Head');
			await waitFor(() => expect(container.querySelector('#upgrades-pane-all-slots')).toBeNull());
			expect(shownCount(container)).toBe(15);
			expect(within(activePane(container)).getByRole('button', { name: 'Show all 30' })).not.toBeNull();
		});

		it('exports every upgrade row, shown or not', () => {
			const { container } = render(panes(LONG_VIEW));
			expect(shownCount(container)).toBe(25);
			expect(exportedIds(container)).toHaveLength(50);
		});

		it('keeps each pane’s Show all to that pane, across a switch to another pane and back', async () => {
			const { container } = render(panes(LONG_VIEW));
			showAll(container, 50);
			expect(shownCount(container)).toBe(50);

			clickTab(container, 'Head');
			await waitFor(() => expect(container.querySelector('#upgrades-pane-all-slots')).toBeNull());
			expect(shownCount(container)).toBe(15);

			clickTab(container, 'Upgrades');
			await waitFor(() => expect(container.querySelector('#upgrades-pane-head')).toBeNull());
			expect(shownCount(container)).toBe(50);
		});

		it('shows the first rows again after a new result left the pane nothing to hide, like the below-cutoff group', () => {
			const { container, rerender } = render(panes(LONG_VIEW));
			showAll(container, 50);
			expect(shownCount(container)).toBe(50);

			rerender(panes(applyView({ ...RANKING_FIXTURE, items: numberedUpgradeRows(20, 'head') })));
			expect(shownCount(container)).toBe(20);
			rerender(panes(LONG_VIEW));
			expect(shownCount(container)).toBe(25);
		});

		it('keeps showing every row after a new result that still has more rows than the pane shows at first', () => {
			const { container, rerender } = render(panes(LONG_VIEW));
			showAll(container, 50);

			rerender(panes(applyView({ ...RANKING_FIXTURE, items: numberedUpgradeRows(40, 'head') })));
			expect(shownCount(container)).toBe(40);
		});
	});

	it('counts only upgrade rows in the slot badges, the export and the Upgrades list’s Show all, while BiS-list rows below the cutoff still show', () => {
		const bisBack = numberedUpgradeRows(2, 'back', 600_000).map((row): RankedItem => ({ ...row, deltaDps: 1, belowCutoff: true, bisTags: ['BiS'] }));
		const view = applyView({ ...RANKING_FIXTURE, items: [...numberedUpgradeRows(20, 'head'), ...numberedUpgradeRows(10, 'chest', 800_000), ...bisBack] });
		const { container } = render(panes(view));
		const badgeTotal = tabLabels(container).reduce((total, label) => total + Number(/\((\d+)\)$/.exec(label ?? '')?.[1] ?? 0), 0);

		expect(badgeTotal).toBe(30);
		expect(within(container).getByTestId('upgrades-export-count').textContent).toBe('30 items');
		fireEvent.click(within(activePane(container)).getByRole('button', { name: 'Show all 30' }));
		expect(namesIn(activePane(container))).toHaveLength(32);
	});

	describe('with a BiS-list row below the cutoff', () => {
		const BIS_NAME = 'BiS head below the cutoff';
		const bisNotUpgrade: RankedItem = {
			...numberedUpgradeRows(1, 'head', 700_000)[0]!,
			name: BIS_NAME,
			deltaDps: 1,
			belowCutoff: true,
			bisTags: ['BiS'],
		};
		const headView = (upgrades: number) => applyView({ ...RANKING_FIXTURE, items: [...numberedUpgradeRows(upgrades, 'head'), bisNotUpgrade] });
		const openHead = async (container: HTMLElement) => {
			clickTab(container, 'Head');
			await waitFor(() => expect(container.querySelector('#upgrades-pane-all-slots')).toBeNull());
		};
		const showAllButton = (container: HTMLElement) => within(activePane(container)).queryByRole('button', { name: /^Show all/ });

		it.each([
			['the engine’s order', undefined],
			['DPS gain, lowest first', [{ id: 'delta_dps', desc: false }]],
		])('shows all 15 upgrades and the BiS row in a slot, with no Show all, sorted by %s', async (_order, sort) => {
			if (sort) upgradesStoreFor(host).getState().setSort(sort);
			const { container } = render(panes(headView(15)));
			await openHead(container);

			expect(tabLabels(container)).toContain('Head (15)');
			expect(namesIn(activePane(container))).toHaveLength(16);
			expect(namesIn(activePane(container))).toContain(BIS_NAME);
			expect(showAllButton(container)).toBeNull();
		});

		it.each([
			['the engine’s order', undefined],
			['DPS gain, lowest first', [{ id: 'delta_dps', desc: false }]],
		])('caps the upgrades at 15 but still shows the BiS row, and Show all counts what the tab counts, sorted by %s', async (_order, sort) => {
			if (sort) upgradesStoreFor(host).getState().setSort(sort);
			const { container } = render(panes(headView(20)));
			await openHead(container);

			expect(tabLabels(container)).toContain('Head (20)');
			expect(namesIn(activePane(container))).toHaveLength(16);
			expect(namesIn(activePane(container))).toContain(BIS_NAME);
			expect(showAllButton(container)?.textContent).toBe('Show all 20');
		});

		it('shows the first upgrades again after a new result left 15 upgrades and the BiS row', async () => {
			const { container, rerender } = render(panes(headView(20)));
			await openHead(container);
			fireEvent.click(showAllButton(container)!);
			expect(namesIn(activePane(container))).toHaveLength(21);

			rerender(panes(headView(15)));
			rerender(panes(headView(20)));
			expect(namesIn(activePane(container))).toHaveLength(16);
		});
	});
});
