import {
	actionMetric as metric,
	metricRows as rows,
	metricsTooltipRowNames,
	metricsTooltipTable as tooltipTable,
	playerMetricsResult,
} from '@testing/results-metrics';
import { fireEvent, render, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { SimResultData } from '../../model/result_data';
import { ThreatMetricsTable } from './ThreatMetricsTable';

let result: SimResultData | null = null;

vi.mock('../../hooks/useSimResult', () => ({ useSimResult: () => result }));
vi.mock('../MetricsTable/MetricsActionCell', () => ({ MetricsActionCell: ({ name }: { name: string }) => <span>{name}</span> }));

const playerResult = playerMetricsResult('getThreatActions');

describe('ThreatMetricsTable', () => {
	beforeEach(() => {
		result = null;
	});

	it('breaks the hits cell down by outcome, resisted hits included', async () => {
		result = playerResult([metric('Shield Slam', { hits: 8, resistedHits: 2, crits: 2, blockedCrits: 1 })]);
		const { container } = render(<ThreatMetricsTable />);

		fireEvent.mouseEnter(rows(container)[0].cells[4]);
		await waitFor(() => expect(tooltipTable()).toBeTruthy());
		expect(metricsTooltipRowNames()).toEqual([
			'results_tab.details.attack_types.hit',
			'results_tab.details.attack_types.resisted_hit',
			'results_tab.details.attack_types.critical_hit',
			'results_tab.details.attack_types.blocked_critical_hit',
		]);
	});

	it('breaks the miss cell into miss, parry and dodge', async () => {
		result = playerResult([
			metric('Shield Slam', {
				misses: 5,
				missPercent: 5,
				parries: 3,
				parryPercent: 3,
				dodges: 1,
				dodgePercent: 1,
				totalMisses: 9,
				totalMissesPercent: 9,
			}),
		]);
		const { container } = render(<ThreatMetricsTable />);

		fireEvent.mouseEnter(rows(container)[0].cells[7]);
		await waitFor(() => expect(tooltipTable()).toBeTruthy());
		expect(metricsTooltipRowNames()).toEqual([
			'results_tab.details.attack_types.miss',
			'results_tab.details.attack_types.parry',
			'results_tab.details.attack_types.dodge',
		]);
	});
});
