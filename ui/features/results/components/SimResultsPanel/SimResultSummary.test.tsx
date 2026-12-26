import { Raid as RaidProto } from '@generated/proto/api';
import { Encounter as EncounterProto } from '@generated/proto/common';
import { createSimStore } from '@sim/state/sim_store';
import { renderWithHost } from '@testing/react';
import { mockSubscriptions } from '@testing/sim/subscriptions';
import { act, fireEvent } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { SimResultsManager } from '../../model/results_manager';
import { SimResultSummary } from './SimResultSummary';

vi.mock('@sim/state/subscriptions', async () => mockSubscriptions());

const dist = (avg: number, stdev = 0) => ({ avg, stdev });

// Both accessor sets the reference bar reads: the raid's for dps and hps, the first player's for the
// other five.
const result = (dps: number) =>
	({
		iterations: 1000,
		raidMetrics: { dps: dist(dps, 10), hps: dist(20, 2) },
		getFirstPlayer: () => player,
		getRaidIndexedPlayers: () => [player],
		getRaidIndexedActionMetrics: () => [],
		getTargets: () => [],
		request: {},
		result: { avgIterationDuration: 300, errorPct: 0, iterationsDone: 1000 },
		encounterMetrics: { durationSeconds: 300 },
		toProto: () => ({}),
	}) as never;

const player = {
	spec: { specID: -1 } as never,
	unitIndex: 0,
	getTargetIndex: () => null,
	dps: dist(1000, 10),
	tps: dist(500, 5),
	dtps: dist(50, 1),
	tmi: dist(2, 0.5),
	hps: dist(20, 2),
	tto: dist(30, 3),
	chanceOfDeath: dist(1, 0.1),
	secondsOomAvg: 0,
	actionsPerMinute: () => 42,
};

let store: ReturnType<typeof createSimStore>;

const sim = () =>
	({
		store,
		raid: { toProto: () => RaidProto.create(), fromProto: vi.fn() },
		encounter: { toProto: () => EncounterProto.create(), fromProto: vi.fn() },
	}) as never;

const mount = (results: SimResultsManager) =>
	renderWithHost(<SimResultSummary results={results} />, {
		config: { cssScheme: 'test' },
		sim: { store, getShowDamageMetrics: () => true, getShowThreatMetrics: () => true, getShowHealingMetrics: () => true },
	});

const diffs = (container: HTMLElement) => [...container.querySelectorAll('[data-testid="results-reference"] > [data-testid="results-reference-diff"]')];

let results: SimResultsManager;

const strip = (container: HTMLElement) => container.querySelector('[data-testid="results-sim-reference"]')!;
describe('SimResultSummary', () => {
	beforeEach(() => {
		store = createSimStore();
		results = new SimResultsManager(sim());
	});

	it('fills the deltas in and flags the bar the moment the reference is set', () => {
		act(() => results.setSimResult(result(1000)));
		const { container } = mount(results);

		act(() => fireEvent.click(container.querySelector('[data-testid="results-sim-set-reference"]')!));
		expect(strip(container).hasAttribute('data-has-reference')).toBe(true);

		// Same run on both sides: every rendered metric gets a delta, all of them zero and none coloured.
		expect(diffs(container)).toHaveLength(7);
		expect(new Set(diffs(container).map(diff => diff.textContent))).toEqual(new Set(['+0.00 (0.00%)']));
		expect(new Set(diffs(container).map(diff => diff.getAttribute('data-sign')))).toEqual(new Set([null]));
	});

	it('colours a significant gain positive and carries the significance on the anchor', () => {
		act(() => results.setSimResult(result(1000)));
		const { container } = mount(results);
		act(() => fireEvent.click(container.querySelector('[data-testid="results-sim-set-reference"]')!));
		act(() => results.setSimResult(result(1100)));

		const dps = container.querySelector('[data-metric="dps"] [data-testid="results-reference-diff"]')!;
		expect(dps.textContent).toBe('+100.00 (10.00%)');
		expect(dps.getAttribute('data-sign')).toBe('positive');
		expect(dps.getAttribute('data-tooltip-content')).toMatch(/^Difference is significantly different \(Z = \d+\.\d{3}\)\.$/);
	});

	it('drops the reference again on delete', () => {
		act(() => results.setSimResult(result(1000)));
		const { container } = mount(results);
		act(() => fireEvent.click(container.querySelector('[data-testid="results-sim-set-reference"]')!));
		act(() => fireEvent.click(container.querySelector('[data-testid="results-sim-reference-delete"]')!));

		expect(strip(container).hasAttribute('data-has-reference')).toBe(false);
		expect(diffs(container)).toEqual([]);
	});

	it('takes the buttons that do not apply off the page', () => {
		act(() => results.setSimResult(result(1000)));
		const { container } = mount(results);
		const buttons = () => [...strip(container).querySelectorAll('button')].map(button => button.dataset.testid);
		expect(buttons()).toEqual(['results-sim-set-reference']);

		act(() => fireEvent.click(container.querySelector('[data-testid="results-sim-set-reference"]')!));
		expect(buttons()).toEqual(['results-sim-reference-swap', 'results-sim-reference-delete']);

		act(() => fireEvent.click(container.querySelector('[data-testid="results-sim-reference-delete"]')!));
		expect(buttons()).toEqual(['results-sim-set-reference']);
	});

	it('swaps the two runs, so the delta changes sign', () => {
		act(() => results.setSimResult(result(1000)));
		const { container } = mount(results);
		act(() => fireEvent.click(container.querySelector('[data-testid="results-sim-set-reference"]')!));
		act(() => results.setSimResult(result(1100)));

		act(() => fireEvent.click(container.querySelector('[data-testid="results-sim-reference-swap"]')!));

		// In percent of the reference, now the 1100 run.
		const dps = container.querySelector('[data-metric="dps"] [data-testid="results-reference-diff"]')!;
		expect(dps.textContent).toBe('-100.00 (9.09%)');
		expect(dps.getAttribute('data-sign')).toBe('negative');
	});

	it('titles a swapped-in run as the reference run, and the last run again after swapping back or a new run', () => {
		const title = (container: HTMLElement) => container.querySelector('[data-testid="results-run-title"]')!.textContent;
		act(() => results.setSimResult(result(1000)));
		const { container } = mount(results);
		act(() => fireEvent.click(container.querySelector('[data-testid="results-sim-set-reference"]')!));
		act(() => results.setSimResult(result(1100)));
		expect(title(container)).toBe('sidebar.results.last_run');

		act(() => fireEvent.click(container.querySelector('[data-testid="results-sim-reference-swap"]')!));
		expect(title(container)).toBe('sidebar.results.reference_run');

		act(() => fireEvent.click(container.querySelector('[data-testid="results-sim-reference-swap"]')!));
		expect(title(container)).toBe('sidebar.results.last_run');

		act(() => fireEvent.click(container.querySelector('[data-testid="results-sim-reference-swap"]')!));
		act(() => results.setSimResult(result(1200)));
		expect(title(container)).toBe('sidebar.results.last_run');
	});
});
