import { TabActivationContext } from '@features/hooks/useActivateTab';
import { fireEvent, render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { SimHostObject } from './individual_sim_ui';
import { SimRunActions, SimRunCard } from './SimRunCard';

vi.mock('@features/encounter/components/SimEncounterPicker', () => ({ SimEncounterPicker: () => <div data-testid="sim-encounter" /> }));
vi.mock('@features/results/components/SimulateAction', () => ({ SimulateAction: () => <button data-testid="dps-action" /> }));
vi.mock('@features/stat-weights/components/StatWeightsAction', () => ({ StatWeightsAction: () => <button data-testid="ep-weights-action" /> }));
vi.mock('./SidebarActions', () => ({ SidebarActions: () => <div data-testid="registry-actions" /> }));
vi.mock('./NoticeNativeSim', () => ({ NoticeNativeSim: () => null }));
const simStatus = vi.hoisted(() => ({ current: 'ready' as 'loading' | 'ready' | 'error' }));
vi.mock('@sim/hooks/useSimStatus', () => ({ useSimStatus: () => ({ status: simStatus.current, error: null }) }));
vi.mock('@features/results/components/SimResultsPanel', () => ({
	SimResultsPanel: ({ onOpenBreakdown }: { onOpenBreakdown?: () => void }) => (
		<div data-testid="results-viewer">{onOpenBreakdown && <button data-testid="results-open-breakdown" onClick={onOpenBreakdown} />}</div>
	),
}));

const host = (parts: Partial<SimHostObject<any>> = {}) => ({ disabled: false, simDisabled: false, ...parts }) as SimHostObject<any>;

const renderCard = (value: SimHostObject<any> | null, activate = vi.fn()) => ({
	activate,
	...render(
		<TabActivationContext value={activate}>
			<SimRunCard host={value} sim={{} as never} actions={value && <SimRunActions host={value} sim={{} as never} />} />
		</TabActivationContext>,
	),
});

const ids = (element: Element) => [...element.children].map(child => child.getAttribute('data-testid'));

describe('SimRunCard', () => {
	beforeEach(() => {
		simStatus.current = 'ready';
	});

	it('covers the whole card while the sim initialises, and uncovers it once ready', () => {
		simStatus.current = 'loading';
		const { getByTestId, queryByTestId, rerender } = renderCard(host());
		expect(getByTestId('sim-run-card').getAttribute('aria-busy')).toBe('true');
		expect(queryByTestId('run-card-loading')).not.toBeNull();

		simStatus.current = 'ready';
		rerender(
			<TabActivationContext value={vi.fn()}>
				<SimRunCard host={host()} sim={{} as never} />
			</TabActivationContext>,
		);
		expect(queryByTestId('run-card-loading')).toBeNull();
	});

	it('puts the encounter over stat weights, the spec actions and Simulate on one row, and the last run under them', () => {
		const { getByTestId } = renderCard(host());

		expect(ids(getByTestId('run-card-controls'))).toEqual(['sim-encounter', 'sim-run-card-run-row']);
		const row = getByTestId('sim-run-card-run-row');
		expect(ids(row).slice(0, 2)).toEqual(['ep-weights-action', 'registry-actions']);
		expect(row.lastElementChild!.contains(getByTestId('dps-action'))).toBe(true);
		expect(ids(getByTestId('run-card-body'))).toEqual(['results-viewer']);
	});

	it('shows nothing before the host is constructed', () => {
		const { getByTestId } = renderCard(null);

		expect(ids(getByTestId('sim-run-card'))).toEqual([]);
	});

	it('keeps stat weights without Simulate, and no breakdown link, for a sim that never runs', () => {
		const { getByTestId, queryByTestId } = renderCard(host({ simDisabled: true }));

		expect(ids(getByTestId('sim-run-card-run-row'))).toEqual(['ep-weights-action', 'registry-actions']);
		expect(queryByTestId('results-open-breakdown')).toBeNull();
	});

	it('opens the Results tab from the full breakdown link', () => {
		const { getByTestId, activate } = renderCard(host());

		fireEvent.click(getByTestId('results-open-breakdown'));

		expect(activate).toHaveBeenCalledWith('detailed-results-tab-tab');
	});
});
