import { SimRuns } from '@sim/sim_runs';
import { patchSlice, SimRunKind } from '@sim/state/sim_store';
import { renderWithHost } from '@testing/react';
import { makePrecisionSim } from '@testing/sim/precision_sim';
import { act, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { SimulateAction } from './SimulateAction';

vi.mock('../../../tracking/utils', () => ({ trackEvent: vi.fn(), trackSimOutcome: vi.fn() }));

const setup = ({ powerTools = true } = {}) => {
	let finishRun = () => {};
	const abort = vi.fn(async () => {});
	const sim = makePrecisionSim({ precisionMode: 'target' });
	patchSlice(sim.store, 'ui', { showPowerTools: powerTools });
	const runs = new SimRuns(sim.store, { abortType: async () => {} });
	const runIndividualSim = vi.fn(() => runs.start(SimRunKind.IndividualSim, () => new Promise<void>(resolve => (finishRun = resolve))));
	// The key stands in for the dock and the aside, which mount a button each.
	const view = renderWithHost(<SimulateAction key="aside" />, {
		sim: Object.assign(sim, { runs: Object.assign(runs, { abort }) }),
		resultsViewer: { addAbortButton: () => {}, removeAbortButton: () => {}, setProgress: () => {}, hideAll: () => {} },
		runIndividualSim,
	});
	return { view, runIndividualSim, abort, finishRun: () => act(async () => finishRun()) };
};

const cog = (view: ReturnType<typeof renderWithHost>) => view.getByRole('button', { name: 'sidebar.precision.settings' }) as HTMLButtonElement;

describe('SimulateAction', () => {
	it('has no cog without power tools, and still simulates', () => {
		const { view, runIndividualSim } = setup({ powerTools: false });

		expect(view.queryByRole('button', { name: 'sidebar.precision.settings' })).toBeNull();

		fireEvent.click(view.getByTestId('dps-action'));

		expect(runIndividualSim).toHaveBeenCalledTimes(1);
	});

	it('turns into Stop while its run is in flight, with the cog off, and back once the run settles', async () => {
		const { view, runIndividualSim, finishRun } = setup();

		await act(async () => fireEvent.click(view.getByTestId('dps-action')));

		expect(runIndividualSim).toHaveBeenCalledTimes(1);
		expect(view.queryByTestId('dps-action')).toBeNull();
		expect(view.getByTestId('sim-stop-action').textContent).toContain('sidebar.results.stop');
		expect(view.getByTestId('sim-stop-action').classList.contains('ui-button-cancel')).toBe(true);
		expect(view.getByTestId('sim-simulate-group').contains(view.getByTestId('sim-stop-action'))).toBe(true);
		expect(cog(view).disabled).toBe(true);

		await finishRun();
		expect(view.getByTestId('dps-action')).not.toBeNull();
		expect(cog(view).disabled).toBe(false);
	});

	it('disables and relabels Stop before it asks the run to abort', async () => {
		const { view, abort } = setup();
		fireEvent.click(view.getByTestId('dps-action'));
		const seen: Array<{ label: string; disabled: boolean }> = [];
		abort.mockImplementation(async () => {
			const button = view.getByTestId('sim-stop-action') as HTMLButtonElement;
			seen.push({ label: button.textContent!.trim(), disabled: button.disabled });
		});

		await act(async () => fireEvent.click(view.getByTestId('sim-stop-action')));

		expect(seen).toEqual([{ label: 'sidebar.results.stopping', disabled: true }]);
	});

	it('is Stop on a button that mounts during the run, and Simulate again once the run ends', async () => {
		const { view, abort, finishRun } = setup();
		await act(async () => fireEvent.click(view.getByTestId('dps-action')));

		view.rerender(<SimulateAction key="dock" />);
		await act(async () => fireEvent.click(view.getByTestId('sim-stop-action')));

		expect(abort).toHaveBeenCalledWith(SimRunKind.IndividualSim);
		expect(view.queryByTestId('dps-action')).toBeNull();

		await finishRun();
		expect(view.getByTestId('dps-action')).not.toBeNull();
	});
});
