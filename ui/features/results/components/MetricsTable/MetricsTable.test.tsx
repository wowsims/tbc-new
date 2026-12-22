import { ActionId } from '@sim/proto/action_id';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { type ShowNames, ShowNamesContext } from '../../context/ShowNamesContext';
import { createMetricsColumnHelper } from '../../hooks/useMetricsTable';
import type { MetricRow } from '../../model/grouping';
import { MetricsActionCell } from './MetricsActionCell';
import { MetricsTable } from './MetricsTable';

vi.mock('@sim/hooks/useActionId', () => ({ useActionId: () => ({ iconUrl: '', name: '', href: 'https://wowhead/spell=1', ready: true }) }));

interface Metric {
	name: string;
	value: number;
}

const helper = createMetricsColumnHelper<Metric>();

// The Name cell's text is deliberately the reverse of its model name's order, so a sort that read
// the rendered cell orders these three the other way round.
const RENDERED_NAME: Record<string, string> = { Alpha: 'zzz', Beta: 'mmm', Charlie: 'aaa' };

const columns = helper.columns([
	helper.accessor(row => row.metric.name, {
		id: 'name',
		header: 'Name',
		cell: info => RENDERED_NAME[info.getValue()] ?? info.getValue(),
	}),
	helper.accessor(row => row.metric.value, {
		id: 'value',
		header: 'Value',
		cell: info => String(info.getValue()),
	}),
]);

const metric = (name: string, value: number): Metric => ({ name, value });

const buildRows = (): Array<MetricRow<Metric>> => [
	{ metric: metric('Charlie', 30) },
	{ metric: metric('Beta', 70), subRows: [{ metric: metric('Bite', 20) }, { metric: metric('Claw', 50) }] },
	{ metric: metric('Alpha', 10) },
];

const table = (container: HTMLElement) => ({
	headers: [...container.querySelectorAll('thead th')] as Array<HTMLElement>,
	rows: [...container.querySelectorAll('tbody tr')] as Array<HTMLTableRowElement>,
});

const column = (container: HTMLElement, index: number, filter?: (row: HTMLTableRowElement) => boolean) =>
	table(container)
		.rows.filter(row => filter?.(row) ?? true)
		.map(row => row.cells[index].getAttribute('data-text'));

const parents = (row: HTMLTableRowElement) => !row.hasAttribute('data-child');

const sortButton = (header: HTMLElement) => header.querySelector('button')!;

const clickRow = (row: HTMLTableRowElement) => fireEvent.click(row.cells[1].querySelector('[data-testid="fake-link"]')!);

describe('MetricsTable', () => {
	it('unmounts the root only once a result has produced no rows', () => {
		const { container, rerender } = render(
			<MetricsTable rootTestId="test-metrics-root" columns={columns} rows={[]} sortColumnId="value" hasResult={false} />,
		);
		expect(container.querySelector('[data-testid="test-metrics-root"]')).toBeTruthy();

		rerender(<MetricsTable rootTestId="test-metrics-root" columns={columns} rows={[]} sortColumnId="value" hasResult={true} />);
		expect(container.querySelector('[data-testid="test-metrics-root"]')).toBeNull();
	});

	it('keeps the name cell of every row where the sideways scroll styles look for it', () => {
		const { container } = render(
			<MetricsTable rootTestId="test-metrics-root" columns={columns} rows={buildRows()} sortColumnId="value" hasResult={true} />,
		);
		const { headers, rows } = table(container);
		const sticky = [...container.querySelectorAll('.ui-metrics-table-scroll > .ui-table > * > .ui-table-row > :first-child')];

		expect(sticky).toEqual([headers[0], ...rows.map(row => row.cells[0])]);
	});

	it('opens sorted descending on the configured column', () => {
		const { container } = render(
			<MetricsTable rootTestId="test-metrics-root" columns={columns} rows={buildRows()} sortColumnId="value" hasResult={true} />,
		);
		expect(column(container, 1, parents)).toEqual(['70', '30', '10']);
	});

	it('sorts ascending on a first click, descending on a second, and never clears on a third', () => {
		const { container } = render(
			<MetricsTable rootTestId="test-metrics-root" columns={columns} rows={buildRows()} sortColumnId="value" hasResult={true} />,
		);
		const value = sortButton(table(container).headers[1]);

		fireEvent.click(value);
		expect(column(container, 1, parents)).toEqual(['10', '30', '70']);
		fireEvent.click(value);
		expect(column(container, 1, parents)).toEqual(['70', '30', '10']);
		fireEvent.click(value);
		expect(column(container, 1, parents)).toEqual(['10', '30', '70']);
	});

	it('sorts the Name column by the metric name, not by the rendered cell', () => {
		const { container } = render(
			<MetricsTable rootTestId="test-metrics-root" columns={columns} rows={buildRows()} sortColumnId="value" hasResult={true} />,
		);

		fireEvent.click(sortButton(table(container).headers[0]));
		expect(column(container, 0, parents)).toEqual(['Alpha', 'Beta', 'Charlie']);
		expect(
			table(container)
				.rows.filter(parents)
				.map(row => row.cells[0].textContent),
		).toEqual(['zzz', 'mmm', 'aaa']);
	});

	it('replaces the sort on a shift-click rather than adding a second column', () => {
		const { container } = render(
			<MetricsTable rootTestId="test-metrics-root" columns={columns} rows={buildRows()} sortColumnId="value" hasResult={true} />,
		);

		fireEvent.click(sortButton(table(container).headers[0]));
		expect(column(container, 0, parents)).toEqual(['Alpha', 'Beta', 'Charlie']);

		// Names are unique, so a second sort column would leave that order untouched.
		fireEvent.click(sortButton(table(container).headers[1]), { shiftKey: true });
		expect(column(container, 1, parents)).toEqual(['10', '30', '70']);
	});

	it('keeps child rows with their parent and re-sorts them by the same column', () => {
		const { container } = render(
			<MetricsTable rootTestId="test-metrics-root" columns={columns} rows={buildRows()} sortColumnId="value" hasResult={true} />,
		);

		expect(
			table(container).rows.map(row => [row.cells[0].getAttribute('data-text'), row.hasAttribute('data-expanded'), row.hasAttribute('data-child')]),
		).toEqual([
			['Beta', true, false],
			['Claw', false, true],
			['Bite', false, true],
			['Charlie', false, false],
			['Alpha', false, false],
		]);

		fireEvent.click(sortButton(table(container).headers[1]));
		expect(table(container).rows.map(row => row.cells[0].getAttribute('data-text'))).toEqual(['Alpha', 'Charlie', 'Beta', 'Bite', 'Claw']);
	});

	it('starts every parent expanded and unmounts its children when it is collapsed', () => {
		const { container } = render(
			<MetricsTable rootTestId="test-metrics-root" columns={columns} rows={buildRows()} sortColumnId="value" hasResult={true} />,
		);
		const parent = table(container).rows[0];
		expect(parent.hasAttribute('data-expanded')).toBe(true);
		expect(table(container).rows.filter(row => row.hasAttribute('data-child'))).toHaveLength(2);

		clickRow(parent);
		expect(parent.hasAttribute('data-expanded')).toBe(false);
		expect(table(container).rows.filter(row => row.hasAttribute('data-child'))).toHaveLength(0);

		clickRow(parent);
		expect(parent.hasAttribute('data-expanded')).toBe(true);
		expect(table(container).rows.filter(row => row.hasAttribute('data-child'))).toHaveLength(2);
	});

	it('keeps its state across a re-render with the same rows and resets expansion when they change', async () => {
		const rows = buildRows();
		const { container, rerender } = render(
			<MetricsTable rootTestId="test-metrics-root" columns={columns} rows={rows} sortColumnId="value" hasResult={true} />,
		);

		fireEvent.click(sortButton(table(container).headers[1]));
		clickRow(table(container).rows[2]);
		expect(column(container, 1, parents)).toEqual(['10', '30', '70']);
		expect(table(container).rows.filter(row => row.hasAttribute('data-child'))).toHaveLength(0);

		rerender(<MetricsTable rootTestId="test-metrics-root" columns={columns} rows={rows} sortColumnId="value" hasResult={true} />);
		expect(column(container, 1, parents)).toEqual(['10', '30', '70']);
		expect(table(container).rows.filter(row => row.hasAttribute('data-child'))).toHaveLength(0);

		// A new result is a new array, and every parent comes back open.
		// `autoResetExpanded` runs in a microtask after the row model rebuilds, hence the flush.
		rerender(<MetricsTable rootTestId="test-metrics-root" columns={columns} rows={buildRows()} sortColumnId="value" hasResult={true} />);
		await act(async () => {});
		expect(table(container).rows.filter(row => row.hasAttribute('data-child'))).toHaveLength(2);
	});
});

describe('MetricsTable rows with an action cell', () => {
	const actionColumns = helper.columns([
		helper.accessor(row => row.metric.name, {
			id: 'name',
			header: 'Name',
			cell: info => (
				<MetricsActionCell
					name={info.getValue()}
					actionId={ActionId.empty(info.getValue())}
					expandable={info.row.getCanExpand()}
					expanded={info.row.getIsExpanded()}
					onToggle={info.row.getToggleExpandedHandler()}
				/>
			),
		}),
		helper.accessor(row => row.metric.value, { id: 'value', header: 'Value', cell: info => String(info.getValue()) }),
	]);

	const mount = async () => {
		const view = render(<MetricsTable rootTestId="test-metrics-root" columns={actionColumns} rows={buildRows()} sortColumnId="value" hasResult={true} />);
		await act(async () => {});
		const parent = () => table(view.container).rows.find(row => row.hasAttribute('data-parent'))!;
		return { parent, toggle: () => screen.getByRole('button', { name: 'Beta' }) };
	};

	it('toggles once from the expand button, which reports the state', async () => {
		const { parent, toggle } = await mount();

		fireEvent.click(toggle());

		expect(parent().hasAttribute('data-expanded')).toBe(false);
		expect(toggle().getAttribute('aria-expanded')).toBe('false');
	});
});

describe('MetricsTable names', () => {
	const actionColumns = helper.columns([
		helper.accessor(row => row.metric.name, {
			id: 'name',
			header: 'Name',
			cell: info => (
				<MetricsActionCell name={info.getValue()} actionId={ActionId.empty(info.getValue())} expandable={false} expanded={false} onToggle={() => {}} />
			),
		}),
		helper.accessor(row => row.metric.value, { id: 'value', header: 'Value', cell: info => String(info.getValue()) }),
	]);

	const renderNames = (names?: ShowNames) => {
		const metricsTable = (
			<MetricsTable
				rootTestId="test-metrics-root"
				columns={actionColumns}
				rows={[{ metric: metric('Alpha', 10) }]}
				sortColumnId="value"
				hasResult={true}
			/>
		);
		return render(names ? <ShowNamesContext.Provider value={names}>{metricsTable}</ShowNamesContext.Provider> : metricsTable);
	};

	it('names every action and sorts by Name, with no toggle, outside a results pane', () => {
		renderNames();
		expect(screen.getByTestId('metrics-action-name').textContent).toBe('Alpha');
		expect(screen.getAllByTestId('metrics-table-sort')).toHaveLength(2);
		expect(screen.queryByTestId('metrics-names-toggle')).toBeNull();
	});

	it('shows only the icons while the names are folded, and folds them out from the Name header', async () => {
		const toggle = vi.fn();
		renderNames({ shown: false, toggle });
		expect(screen.queryByTestId('metrics-action-name')).toBeNull();
		expect(screen.getAllByTestId('metrics-table-sort')).toHaveLength(1);
		expect(screen.getByTestId('metrics-names-toggle').getAttribute('aria-pressed')).toBe('false');

		await userEvent.click(screen.getByTestId('metrics-names-toggle'));
		expect(toggle).toHaveBeenCalledOnce();
	});
});
