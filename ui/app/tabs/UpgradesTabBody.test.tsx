import type { PoolEntry } from '@features/upgrades/model/engine/pool';
import type { RunDeps } from '@features/upgrades/model/run';
import type { RunOutcome, RunSettings } from '@features/upgrades/model/run_state';
import { SAVED_VERSION } from '@features/upgrades/model/saved_entry';
import { fakeTabHost, flushPromises, memoryStorage } from '@features/upgrades/testing/fake_tab_host';
import { loadEnglishBundles } from '@features/upgrades/testing/locales';
import { fixtureRow, RANKING_FIXTURE } from '@features/upgrades/testing/ranking_fixture';
import { headEntry, phasePoolData } from '@features/upgrades/testing/ui_phase_pools';
import { Raid as RaidProto } from '@generated/proto/api';
import { Encounter as EncounterProto, EquipmentSpec, Spec } from '@generated/proto/common';
import { SimHostProvider } from '@sim/context/SimHostContext';
import { Stats } from '@sim/proto/stats';
import { createSimStore, patchSlice } from '@sim/state/sim_store';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { type ReactNode, StrictMode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const runs: Array<{ settings: RunSettings; deps: RunDeps; settle: (outcome: RunOutcome) => void }> = [];
const contexts: Array<object> = [];
vi.mock('@features/upgrades/model/run', () => ({
	rankForPlayer: (_host: unknown, settings: RunSettings, deps: RunDeps) => new Promise<RunOutcome>(settle => runs.push({ settings, deps, settle })),
	createRunContext: () => {
		const context = {};
		contexts.push(context);
		return context;
	},
}));

const POOLS: Record<number, PoolEntry[]> = {
	3: [headEntry(1, 'Black Temple', 3, true), headEntry(2, 'Hyjal Summit', 3), headEntry(3, 'Black Temple', 3)],
	4: [headEntry(1, 'Black Temple', 3), headEntry(4, 'Zul’Aman', 4, true)],
};
vi.mock('@features/upgrades/model/data/data', async importOriginal => ({
	...(await importOriginal<typeof import('@features/upgrades/model/data/data')>()),
	...phasePoolData(POOLS),
	twinIdsFor: () => new Map(),
}));

const listeners = new Set<() => void>();
const pageChanged = () => listeners.forEach(listener => listener());
vi.mock('@sim/state/subscriptions', async () =>
	(await import('@sim/testing')).mockSubscriptions(listener => {
		listeners.add(listener);
		return () => listeners.delete(listener);
	}),
);

vi.mock('@sim/hooks/useSimReady', () => ({ useSimReady: () => true }));
vi.mock('@features/upgrades/components/RowToggles', () => ({ FavoriteToggle: () => null, BatchToggle: () => null }));
vi.mock('@ui-kit/hooks/useActionId', () => ({ useActionId: () => ({ iconUrl: '', name: '', href: '', ready: true }) }));

const { UpgradesTabBody } = await import('./UpgradesTabBody');
const { UpgradesTabBodyInner } = await import('@features/upgrades/components/UpgradesTab');
const { useUpgradesSettings } = await import('@features/upgrades/hooks/useUpgradesSettings');
const { selectRun, selectRunStatus, useUpgradesStore } = await import('@features/upgrades/hooks/useUpgradesStore');
const { measuredOnOf } = await import('@features/upgrades/model/run_state');

loadEnglishBundles({ character: true });

let worn = 'P2 preset';
const PRESETS = [
	{ name: 'P3', phase: 3, gear: EquipmentSpec.create({ items: [{ id: 1 }] }) },
	{ name: 'P4', phase: 4, gear: EquipmentSpec.create({ items: [{ id: 4 }] }) },
];

const makeHost = (storage = memoryStorage()) => {
	const store = createSimStore();
	patchSlice(store, 'sim', { phase: 3 });
	const host = fakeTabHost({
		player: {
			getGear: () => ({ getEquippedItems: () => [] }),
			getSpec: () => Spec.SpecRetributionPaladin,
			getEpWeights: () => new Stats(),
		},
		sim: {
			store,
			env: { storage },
			db: { getItemById: () => undefined },
			raid: { toProto: () => RaidProto.create({ parties: [{ players: [{ name: worn }] }] }) },
			encounter: { toProto: () => EncounterProto.create({ duration: 180 }) },
			getPhase: () => store.getState().sim.phase,
			setPhase: (phase: number) => patchSlice(store, 'sim', { phase }),
		},
		individualConfig: { presets: { gear: PRESETS } },
		getSavedGearStorageKey: () => 'upgrades-tab-body-test-gear',
	});
	return { host, store, storage };
};
let current = makeHost();

const rowA = fixtureRow(0);
const rowB = fixtureRow(1);

beforeEach(() => {
	runs.length = 0;
	contexts.length = 0;
	worn = 'P2 preset';
	current = makeHost();
});

const mount = (outside?: ReactNode) =>
	render(
		<SimHostProvider host={current.host}>
			{outside}
			<UpgradesTabBodyInner />
		</SimHostProvider>,
	);

const clickRun = () => {
	fireEvent.click(screen.getByRole('button', { name: 'Simulate' }));
	const run = runs.at(-1);
	if (!run) throw new Error('Run did not start a run');
	return run;
};

const tableRows = () => {
	const openPane = document.querySelector<HTMLElement>('[data-testid="tab-pane"]:not([inert]):not([hidden])');
	return within(within(openPane ?? document.body).getByTestId('upgrades-results-table')).getAllByTestId('upgrades-result-row');
};

const tabRoot = () => screen.getByTestId('upgrades-tab-root');

const Probe = () => {
	const status = useUpgradesStore(selectRunStatus);
	const { selectedKeys, runSettings } = useUpgradesSettings();
	return (
		<>
			<span data-testid="probe-run-status">{status}</span>
			<span data-testid="probe-set-keys">{[...selectedKeys].sort().join(',')}</span>
			<span data-testid="probe-iterations">{runSettings.iterations}</span>
		</>
	);
};
const probe = (field: string) => screen.getByTestId(`probe-${field}`).textContent;

const RankedSetsProbe = () => {
	const run = useUpgradesStore(selectRun);
	const keys = (measuredOnOf(run)?.selectedGearSets ?? []).map(set => set.key);
	return <span data-testid="probe-ranked-sets">{keys.sort().join(',')}</span>;
};

const tabSetKeys = () =>
	screen
		.getAllByTestId('upgrades-gear-set-chip')
		.filter(chip => chip.querySelector('[aria-pressed="true"]'))
		.map(chip => chip.dataset.gearSetKey)
		.sort()
		.join(',');
const tabIterations = () => (screen.getByRole('textbox', { name: 'Iterations' }) as HTMLInputElement).value;

describe('UpgradesTabBody', () => {
	it('shows rows as they land, and keeps them when Cancel ends the run', async () => {
		mount();
		const run = clickRun();
		expect(screen.getByRole('dialog', { name: 'Ranking upgrades' })).not.toBeNull();

		act(() => {
			run.deps.onLanded(rowA);
			run.deps.onLanded(rowB);
		});
		expect(tableRows()).toHaveLength(2);

		fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
		expect(run.deps.signal.aborted).toBe(true);
		expect(screen.getByTestId('progress-tracker-modal-message').textContent).toBe('Cancelling the ranking.');
		await act(async () => run.settle({ ...RANKING_FIXTURE, items: [rowA, rowB], complete: false, durationMs: 800 }));

		expect(screen.getByTestId('upgrades-baseline-summary').textContent).toMatch(/^Cancelled: the rows below come from the sims that finished\./);
		expect(tableRows()).toHaveLength(2);
		expect(screen.queryByRole('dialog', { name: 'Ranking upgrades' })).toBeNull();
	});

	it('shows the whole ranking and how long it took when the run finishes', async () => {
		mount();
		const run = clickRun();
		await act(async () => run.settle({ ...RANKING_FIXTURE, durationMs: 4200 }));

		expect(screen.getByTestId('upgrades-baseline-summary').textContent).toMatch(/Took 4\.2s\.$/);
		expect(tableRows()).toHaveLength(10);
		expect(screen.getAllByRole('button', { name: '1 item that gains less than 3 DPS' })).not.toHaveLength(0);
		expect((screen.getByRole('button', { name: 'Simulate' }) as HTMLButtonElement).disabled).toBe(false);
	});

	it('runs with the excluded sources, the selected sets and the iterations the column holds', () => {
		mount();
		expect(screen.getByTestId('upgrades-eligible-count').dataset.count).toBe('3');

		fireEvent.click(screen.getByRole('button', { name: 'Select item sources' }));
		const hyjal = screen.getAllByTestId('upgrades-source-row').find(row => row.dataset.source === 'Hyjal Summit');
		if (!hyjal) throw new Error('no Hyjal row');
		fireEvent.click(within(hyjal).getByRole('checkbox'));
		expect(screen.getByTestId('upgrades-eligible-count').dataset.count).toBe('2');
		fireEvent.click(screen.getByRole('button', { name: 'Close' }));

		const iterations = screen.getByRole('textbox', { name: 'Iterations' });
		act(() => {
			fireEvent.change(iterations, { target: { value: '750' } });
		});
		expect((iterations as HTMLInputElement).value).toBe('750');

		expect(clickRun().settings).toEqual({
			iterations: 750,
			excludedSources: ['Hyjal Summit'],
			selectedGearSetKeys: ['preset:3:P3'],
			selectedGearSetItemIds: [1],
			prune: false,
		});
	});

	it('records the sets picked at each Run as the sets the result was ranked with', async () => {
		mount(<RankedSetsProbe />);
		expect(probe('ranked-sets')).toBe('');
		const run = clickRun();
		expect(probe('ranked-sets')).toBe('preset:3:P3');
		await act(async () => run.settle({ ...RANKING_FIXTURE, durationMs: 1 }));
		expect(probe('ranked-sets')).toBe('preset:3:P3');

		act(() => patchSlice(current.store, 'sim', { phase: 4 }));
		expect(probe('ranked-sets')).toBe('preset:3:P3');
		clickRun();
		expect(probe('ranked-sets')).toBe('preset:4:P4');
	});

	it('marks a live run with its runner, and shows it current until the gear changes', async () => {
		mount();
		expect(tabRoot().dataset.runner).toBeUndefined();
		const run = clickRun();
		await act(async () => run.settle({ ...RANKING_FIXTURE, durationMs: 4200, runner: 'WorkerPoolSimRunner' }));

		expect(tabRoot().dataset.runner).toBe('WorkerPoolSimRunner');
		expect(screen.queryByTestId('upgrades-stale')).toBeNull();

		act(() => {
			worn = 'P3 preset';
			pageChanged();
		});
		expect(screen.getByTestId('upgrades-stale')).not.toBeNull();
	});

	it('lets code outside the tab, mounted before it, read the tab’s run state and effective settings', async () => {
		const error = vi.spyOn(console, 'error');
		mount(<Probe />);
		expect(probe('run-status')).toBe('idle');
		expect(probe('set-keys')).toBe('preset:3:P3');
		expect(probe('set-keys')).toBe(tabSetKeys());
		expect(probe('iterations')).toBe('3000');
		expect(probe('iterations')).toBe(tabIterations());

		act(() => patchSlice(current.store, 'sim', { phase: 4 }));
		expect(probe('set-keys')).toBe('preset:4:P4');
		expect(probe('set-keys')).toBe(tabSetKeys());
		expect(error).not.toHaveBeenCalled();
		error.mockRestore();

		const run = clickRun();
		expect(probe('run-status')).toBe('running');
		await act(async () => run.settle({ ...RANKING_FIXTURE, durationMs: 1 }));
		expect(probe('run-status')).toBe('done');
	});

	it('runs under StrictMode after the development remount', async () => {
		render(
			<StrictMode>
				<SimHostProvider host={current.host}>
					<UpgradesTabBodyInner />
				</SimHostProvider>
			</StrictMode>,
		);
		const run = clickRun();
		const context = run.deps.getRunContext();
		expect(contexts).toHaveLength(1);
		expect(contexts[0]).toBe(context);

		act(() => run.deps.onLanded(rowA));
		expect(tableRows()).toHaveLength(1);
		await act(async () => run.settle({ ...RANKING_FIXTURE, durationMs: 1 }));
		expect(screen.getByTestId('upgrades-baseline-summary').textContent).toMatch(/Took/);
	});
});

describe('UpgradesTabBody before its tab is first opened', () => {
	const renderClosed = () =>
		render(
			<SimHostProvider host={current.host}>
				<div role="tabpanel" hidden data-testid="closed-panel">
					<UpgradesTabBody />
				</div>
			</SimHostProvider>,
		);

	it('renders the tab body only once its panel stops being hidden', async () => {
		renderClosed();
		await act(() => new Promise(resolve => setTimeout(resolve, 50)));
		expect(screen.queryByTestId('upgrades-tab-root')).toBeNull();

		act(() => screen.getByTestId('closed-panel').removeAttribute('hidden'));
		expect(await screen.findByTestId('upgrades-tab-root')).not.toBeNull();
	});

	const SAVED_KEY = '__upgrades_test__upgradesSettings__';
	const clearedAt3 = () =>
		memoryStorage({ [SAVED_KEY]: JSON.stringify({ version: SAVED_VERSION, settings: { selectedSetKeys: [], defaultsFor: 'ret:3' } }) });
	const roundTripThroughPhase4 = async () => {
		await act(flushPromises);
		act(() => {
			patchSlice(current.store, 'sim', { phase: 4 });
			pageChanged();
			patchSlice(current.store, 'sim', { phase: 3 });
			pageChanged();
		});
		await act(flushPromises);
	};

	it('selects the phase’s default sets for a phase change made before the tab opens, even one back to the saved phase', async () => {
		current = makeHost(clearedAt3());
		renderClosed();
		await roundTripThroughPhase4();

		act(() => screen.getByTestId('closed-panel').removeAttribute('hidden'));
		await screen.findByTestId('upgrades-tab-root');
		expect(tabSetKeys()).toBe('preset:3:P3');
	});

	it('saves that reset for the next page load when the tab is never opened', async () => {
		current = makeHost(clearedAt3());
		renderClosed();
		await roundTripThroughPhase4();
		cleanup();

		current = makeHost(current.storage);
		mount();
		expect(tabSetKeys()).toBe('preset:3:P3');
	});
});
