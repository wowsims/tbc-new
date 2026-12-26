import { PlayerSpecs } from '@sim/player/specs/index';
import type { ActionMetrics, SimResultFilter } from '@sim/proto/sim_result';
import {
	actionMetric as metric,
	metricRows as rows,
	metricsTooltipRowNames,
	metricsTooltipTable as tooltipTable,
	mockActionMetricsMerge,
	playerMetricsResult,
} from '@testing/results-metrics';
import { fireEvent, render, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { SimResultData } from '../../model/result_data';
import { HealingMetricsTable } from './HealingMetricsTable';

let result: SimResultData | null = null;
let showThreatMetrics = true;

vi.mock('../../hooks/useSimResult', () => ({ useSimResult: () => result }));
vi.mock('../MetricsTable/MetricsActionCell', () => ({ MetricsActionCell: ({ name }: { name: string }) => <span>{name}</span> }));
vi.mock('@sim/context/SimHostContext', async importOriginal => ({
	...(await importOriginal<typeof import('@sim/context/SimHostContext')>()),
	// `useDisplayMetrics` reads all three flags through one subscription.
	useSim: () => ({ getShowThreatMetrics: () => showThreatMetrics, getShowDamageMetrics: () => true, getShowHealingMetrics: () => true }),
}));
vi.mock('@sim/state/subscriptions', async () => (await import('@testing/sim/subscriptions')).mockSubscriptions());

const playerResult = playerMetricsResult('getHealingActions');

describe('HealingMetricsTable', () => {
	beforeEach(() => {
		result = null;
		showThreatMetrics = true;
		mockActionMetricsMerge('healing', 'hps');
	});

	it('drops an action with no healing and opens sorted by HPS descending', () => {
		result = playerResult([metric('Healing Touch', { hps: 4 }), metric('Rejuvenation', { hps: 12 }), metric('Melee', { hps: 0 })]);
		const { container } = render(<HealingMetricsTable />);

		expect(rows(container).map(row => row.cells[0].textContent)).toEqual(['Rejuvenation', 'Healing Touch']);
	});

	// Only a healer's targets include the units it heals. Anyone else heals itself, whichever enemy is picked.
	it.each([
		{ spec: PlayerSpecs.HolyPaladin, names: ['Healing Touch'] },
		{ spec: PlayerSpecs.DpsWarrior, names: ['Rejuvenation', 'Healing Touch'] },
	])('filters by the selected target for a healer only ($spec.friendlyName)', ({ spec, names }) => {
		const onTarget = (action: ActionMetrics, hps: number) =>
			Object.assign(action, { forTarget: (filter?: SimResultFilter) => (filter ? { ...action, hps } : action) });
		result = playerResult([onTarget(metric('Healing Touch', { hps: 4 }), 4), onTarget(metric('Rejuvenation', { hps: 12 }), 0)]);
		const [player] = result.result.getRaidIndexedPlayers();
		result.result.getRaidIndexedPlayers = () => [Object.assign(player, { spec })];
		const { container } = render(<HealingMetricsTable />);

		expect(rows(container).map(row => row.cells[0].textContent)).toEqual(names);
	});

	it('draws the shielding overlay as a second bar fill', () => {
		result = playerResult([metric('Healing Touch')]);
		const { container } = render(<HealingMetricsTable />);

		expect(container.querySelectorAll('td[data-primary-metric] [data-testid="metrics-total-bar-fill"]')).toHaveLength(2);
	});

	it('drops the overlay bar when nothing is shielded', () => {
		result = playerResult([metric('Healing Touch', { shielding: 0 })]);
		const { container } = render(<HealingMetricsTable />);

		expect(container.querySelectorAll('td[data-primary-metric] [data-testid="metrics-total-bar-fill"]')).toHaveLength(1);
	});

	it('adds a spec metrics group to the healing breakdown, with the share the action gives each value', async () => {
		result = playerResult([
			metric('Prayer of Healing', { customMetrics: [{ key: 'spec_metric', value: 30, percentage: 30, average: 410, min: 300, max: 520 }] }),
		]);
		const { container } = render(<HealingMetricsTable />);

		fireEvent.mouseEnter(container.querySelector('td[data-primary-metric]')!);
		await waitFor(() => expect(tooltipTable()).toBeTruthy());
		expect(metricsTooltipRowNames()).toEqual([
			'results_tab.details.attack_types.hit',
			'results_tab.details.attack_types.critical_hit',
			'results_tab.details.custom_metrics_group',
			'spec_metric',
		]);
		const specMetric = [...tooltipTable()!.querySelectorAll<HTMLTableRowElement>('tbody tr')].at(-1)!;
		expect(specMetric.cells[1].firstElementChild?.firstElementChild?.textContent).toMatch(/^30(\.0+)?\s?%$/);
	});

	it('keeps a threat tooltip shut while threat metrics are hidden, and opens it once they are shown', async () => {
		result = playerResult([metric('Healing Touch')]);
		showThreatMetrics = false;
		const hidden = render(<HealingMetricsTable />);

		fireEvent.mouseEnter(hidden.container.querySelector('td.text-success')!);
		await waitFor(() => expect(hidden.container.querySelector('td.text-success')?.getAttribute('data-tooltip-id')).toBeTruthy());
		expect(tooltipTable()).toBeNull();
		hidden.unmount();

		showThreatMetrics = true;
		const shown = render(<HealingMetricsTable />);
		fireEvent.mouseEnter(shown.container.querySelector('td.text-success')!);
		await waitFor(() => expect(tooltipTable()).toBeTruthy());
		expect(tooltipTable()!.textContent).toContain('results_tab.details.attack_types.threat');
	});

	it('names the two groups of the hits breakdown', async () => {
		result = playerResult([metric('Healing Touch', { landedTicks: 4, ticks: 4 })]);
		const { container } = render(<HealingMetricsTable />);

		fireEvent.mouseEnter(rows(container)[0].cells[6]);
		await waitFor(() => expect(tooltipTable()).toBeTruthy());
		expect([...tooltipTable()!.querySelectorAll('tbody th')].map(th => th.textContent)).toEqual([
			'results_tab.details.columns.hits',
			'results_tab.details.tooltip_table.ticks',
		]);
	});

	it('leaves no tooltip behind when the table unmounts while one is open', async () => {
		result = playerResult([metric('Healing Touch')]);
		const { container, unmount } = render(<HealingMetricsTable />);

		fireEvent.mouseEnter(container.querySelector('td[data-primary-metric]')!);
		await waitFor(() => expect(tooltipTable()).toBeTruthy());

		unmount();
		expect(document.querySelectorAll('.sim-tooltip')).toHaveLength(0);
	});

	it('renders no bar denominator at all before a result, rather than -Infinity', () => {
		const { container } = render(<HealingMetricsTable />);
		expect(container.querySelectorAll('[data-testid="metrics-total-bar-fill"]')).toHaveLength(0);
	});
});
