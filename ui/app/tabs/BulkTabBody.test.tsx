import { PrecisionMetric } from '@generated/proto/api';
import type { BulkEncounterResults, BulkRankedResult, TopGearResult } from '@sim/bulk/types';
import { SimHostProvider } from '@sim/context/SimHostContext';
import type { Player } from '@sim/player/player';
import { PlayerSpecs } from '@sim/player/specs';
import { patchBulkState, seedBulkSettings } from '@sim/settings/bulk_settings';
import { createSimStore, patchSlice } from '@sim/state/sim_store';
import { CURRENT_ROTATION_SETUP, CURRENT_TALENT_SETUP } from '@testing/storybook/fixtures/bulk-compare';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { UpgradesRunSlotProvider, useUpgradesRunSlotRef } from '../UpgradesRunSlot';
import { BulkTabBody } from './BulkTabBody';

// The shell's Upgrades run panel slot, which the Upgrades tab body portals its settings into.
const SlotPanel = () => <div ref={useUpgradesRunSlotRef(null)} data-testid="upgrades-slot-panel" />;
const UpgradesPanelSlot = ({ children }: { children: ReactNode }) => (
	<UpgradesRunSlotProvider>
		<SlotPanel />
		{children}
	</UpgradesRunSlotProvider>
);

vi.mock('@i18n/config', () => ({ default: { t: (key: string) => key } }));
vi.mock('@sim/hooks/useSimReady', () => ({ useSimReady: () => false }));
vi.mock('@features/bulk/components/BulkBuildsColumns', () => ({ BulkBuildsColumns: () => null }));
vi.mock('@features/bulk/context/BulkBuildsContext', () => ({ BulkBuildsProvider: ({ children }: { children: ReactNode }) => children }));
vi.mock('@features/bulk/context/DropsSetupContext', () => ({ DropsSetupProvider: ({ children }: { children: ReactNode }) => children }));
vi.mock('@features/bulk/components/BulkPickerGroups', () => ({ BulkPickerGroups: () => null }));
vi.mock('@features/bulk/components/BulkProgress', () => ({ BulkProgressDialog: () => null }));
vi.mock('@features/bulk/components/DropsResults', () => ({ DropsResults: () => <div data-testid="drops-results-stub" /> }));
vi.mock('@features/bulk/components/DropsSetup', () => ({ DropsSetup: () => <div data-testid="drops-setup-stub" /> }));
vi.mock('@features/bulk/components/BulkSettings', () => ({ BulkSettings: () => <div data-testid="bulk-settings-stub" /> }));
vi.mock('@features/bulk/components/BulkResults/BulkResultRow', () => ({
	BulkResultRow: ({ result }: { result: TopGearResult }) => <div data-testid="row" data-avg={result.dpsMetrics.avg} />,
}));
vi.mock('@features/gear/components/SelectorModal', () => ({ SelectorModal: () => null }));
vi.mock('@features/import-export', () => ({ BulkGearImporterDialog: () => null }));
const downloadString = vi.hoisted(() => vi.fn());
vi.mock('@ui-kit/utils/dom', async importOriginal => ({ ...(await importOriginal<typeof import('@ui-kit/utils/dom')>()), downloadString }));

describe('BulkTabBody', () => {
	const STORE_KEY = 3;
	const BASELINE_DPS = 1000;

	// A gear set with no slots, equal only to itself: enough for the CSV export.
	const gear = () => {
		const set = { getItemSlots: () => [], getEquippedItem: () => null, equals: (other: unknown) => other === set };
		return set;
	};
	const result = (avg: number) =>
		({
			gear: gear(),
			dpsMetrics: { avg, stdev: 1 },
			talents: CURRENT_TALENT_SETUP,
			rotation: CURRENT_ROTATION_SETUP,
			gearSetup: null,
			settings: null,
		}) as unknown as BulkRankedResult;

	// Each encounter's best set beats the current gear by `best - BASELINE_DPS`.
	const entry = (name: string, length: [duration: number, variation: number], best: number, isCurrent = false): BulkEncounterResults => {
		const baseline = result(BASELINE_DPS);
		return {
			name,
			isCurrent,
			duration: length[0],
			durationVariation: length[1],
			results: {
				metric: PrecisionMetric.PrecisionMetricDps,
				chains: [[result(best)], [baseline]],
				originalGearResults: baseline,
				referenceIsCurrent: true,
				currentGear: baseline.gear,
				iterations: 100,
				skippedByConstraints: 0,
				checkedByConstraints: 0,
			},
		};
	};

	const mount = (entries: BulkEncounterResults[] | null) => {
		const store = createSimStore();
		const player = {
			sim: { store, isNative: false },
			storeKey: STORE_KEY,
			getPlayerSpec: () => PlayerSpecs.DpsWarrior,
		} as unknown as Player<any>;
		seedBulkSettings(player);
		patchBulkState(player, { mode: 'gear', gearResults: entries });
		const host = { player, sim: player.sim } as never;
		render(
			<SimHostProvider host={host}>
				<UpgradesPanelSlot>
					<BulkTabBody />
				</UpgradesPanelSlot>
			</SimHostProvider>,
		);
		return player;
	};

	const sidebar = () => screen.queryByTestId('bulk-encounter-results');
	const sidebarRows = () =>
		within(sidebar()!)
			.getAllByRole('button')
			.filter(button => button.hasAttribute('aria-pressed'));
	const exportButton = () => screen.getByTestId('bulk-results-export-csv');
	const fileNameInput = () => screen.getByRole('textbox', { name: 'bulk_tab.results.export_file_name' });
	const shownBest = () => screen.getAllByTestId('row')[0].getAttribute('data-avg');
	const settings = () => screen.getByTestId('bulk-settings-stub');
	const resultsTab = () => screen.getByRole('tab', { name: 'bulk_tab.tabs.results' });
	const setupTab = () => screen.getByRole('tab', { name: 'bulk_tab.tabs.setup' });
	// Both panes stay mounted. A pane that stops being active turns inert at once and gains `hidden` only when its fade-out
	// ends, which never happens here, so `inert` marks the pane that is going away.
	const paneOf = (element: Element) => element.closest('[data-testid="tab-pane"]')!;
	const isShown = (element: Element) => !element.closest('[hidden], [inert]');
	const THREE = [entry('', [180, 5], 1100, true), entry('Patchwerk', [300, 30], 1036.5), entry('Council', [90, 10], 1250)];

	it('shows the batch settings in the sidebar slot, outside both panes, and no encounter list', () => {
		mount(null);

		expect(screen.getByTestId('upgrades-slot-panel').contains(settings())).toBe(true);
		expect(settings().closest('[data-testid="tab-pane"]')).toBeNull();
		expect(sidebar()).toBeNull();
	});

	it('turns the Results tab off with the run hint as its tooltip while the shown mode has no result, and shows Setup', () => {
		const player = mount(null);

		expect(resultsTab().getAttribute('aria-disabled')).toBe('true');
		expect(resultsTab().getAttribute('data-tooltip-content')).toBe('bulk_tab.results.run_simulation');
		expect(setupTab().getAttribute('aria-selected')).toBe('true');
		expect(isShown(screen.getByTestId('bulk-gear-actions'))).toBe(true);

		act(() => patchBulkState(player, { mode: 'drops' }));

		expect(resultsTab().getAttribute('data-tooltip-content')).toBe('bulk_tab.drops.results.run_simulation');
		expect(setupTab().getAttribute('aria-selected')).toBe('true');

		switchMode(player, 'builds');

		expect(resultsTab().getAttribute('aria-disabled')).toBe('true');
		expect(resultsTab().getAttribute('data-tooltip-content')).toBe('bulk_tab.results.run_simulation');
	});

	it('leaves the Results tab on, with no tooltip, while the shown mode has results', () => {
		mount(THREE);

		expect(resultsTab().getAttribute('aria-disabled')).not.toBe('true');
		expect(resultsTab().hasAttribute('data-tooltip-content')).toBe(false);
	});

	it('keeps the batch settings in the sidebar slot on the Results pane', () => {
		mount(THREE);

		expect(paneOf(sidebar()!).id).toBe('bulkResultsTab');
		expect(screen.getByTestId('upgrades-slot-panel').contains(settings())).toBe(true);
	});

	it('lists one row per finished encounter inside the Results pane, current first, with the best DPS and its gain', () => {
		mount(THREE);

		expect(paneOf(sidebar()!).id).toBe('bulkResultsTab');
		expect(isShown(sidebar()!)).toBe(true);
		expect(sidebarRows().map(row => row.textContent)).toEqual([
			'bulk_tab.results.current 3:00 ±5s1,100.00 +100.00 (10.00%)',
			'Patchwerk 5:00 ±30s1,036.50 +36.50 (3.65%)',
			'Council 1:30 ±10s1,250.00 +250.00 (25.00%)',
		]);
		expect(sidebarRows().map(row => row.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false']);
		expect(shownBest()).toBe('1100');
	});

	it('shows only the DPS for an encounter where the current gear stays best', () => {
		mount([entry('', [180, 5], 1100, true), entry('Patchwerk', [300, 30], BASELINE_DPS)]);

		expect(sidebarRows()[1].textContent).toBe('Patchwerk 5:00 ±30s1,000.00');
	});

	it('shows each encounter’s best DPS with no gain, and says so, when the batch did not sim the current setup', () => {
		const againstBest = (shown: BulkEncounterResults): BulkEncounterResults => ({
			...shown,
			results: { ...shown.results, originalGearResults: shown.results.chains[0][0], referenceIsCurrent: false },
		});
		mount([againstBest(entry('', [180, 5], 1100, true)), againstBest(entry('Patchwerk', [300, 30], 1036.5))]);

		expect(sidebarRows().map(row => row.textContent)).toEqual(['bulk_tab.results.current 3:00 ±5s1,100.00', 'Patchwerk 5:00 ±30s1,036.50']);
		expect(within(sidebar()!).getByText('bulk_tab.results.encounters_caption_best')).toBeTruthy();
	});

	it('shows the ranking of the encounter picked in the list', () => {
		mount(THREE);

		fireEvent.click(sidebarRows()[2]);

		expect(sidebarRows().map(row => row.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'true']);
		expect(shownBest()).toBe('1250');
	});

	it('starts a new run on its first encounter again', () => {
		const player = mount(THREE);
		fireEvent.click(sidebarRows()[1]);

		act(() => patchBulkState(player, { gearResults: THREE.slice() }));

		expect(sidebarRows().map(row => row.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false']);
		expect(shownBest()).toBe('1100');
	});

	// Builds counts only with power tools on, so the cases turn them on before switching.
	const switchMode = (player: Player<any>, mode: 'gear' | 'builds') =>
		act(() => {
			patchSlice(player.sim.store, 'ui', { showPowerTools: true });
			patchBulkState(player, { mode });
		});

	it('shows the Results tab off and Setup in a mode with no results, and each mode’s own results again once they arrive', () => {
		const player = mount(THREE);
		fireEvent.click(sidebarRows()[2]);

		switchMode(player, 'builds');

		expect(resultsTab().getAttribute('aria-disabled')).toBe('true');
		expect(setupTab().getAttribute('aria-selected')).toBe('true');
		expect(sidebar()).toBeNull();

		act(() => patchBulkState(player, { buildsResults: [entry('', [180, 5], 1500, true)] }));

		expect(sidebarRows().map(row => row.getAttribute('aria-pressed'))).toEqual(['true']);
		expect(shownBest()).toBe('1500');

		switchMode(player, 'gear');

		expect(isShown(sidebar()!)).toBe(true);
		expect(sidebarRows().map(row => row.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'true']);
		expect(shownBest()).toBe('1250');
	});

	it('stays on the Setup pane when switching to a mode with results, and opens Results once that mode’s run finishes', () => {
		const player = mount(null);
		act(() => patchBulkState(player, { buildsResults: THREE }));

		switchMode(player, 'builds');

		expect(isShown(sidebar()!)).toBe(false);

		act(() => patchBulkState(player, { buildsResults: null }));
		act(() => patchBulkState(player, { buildsResults: THREE.slice() }));

		expect(isShown(sidebar()!)).toBe(true);
	});

	it('lists a run with one finished result too, with the export and without Compare encounters', () => {
		const player = mount([entry('', [180, 5], 1100, true)]);
		act(() => patchSlice(player.sim.store, 'ui', { showPowerTools: true }));

		expect(sidebarRows()).toHaveLength(1);
		expect(within(sidebar()!).getByTestId('bulk-results-export-csv')).toBeTruthy();
		expect(within(sidebar()!).queryByText('bulk_tab.compare.button')).toBeNull();
		expect(shownBest()).toBe('1100');
	});

	it('hides the encounter list when Setup is picked', () => {
		mount(THREE);

		fireEvent.click(screen.getByRole('tab', { name: 'bulk_tab.tabs.setup' }));

		expect(isShown(sidebar()!)).toBe(false);
	});

	it('exports every encounter as CSV from the bottom of the encounter list', () => {
		mount(THREE);

		expect(sidebar()!.contains(exportButton())).toBe(true);
		fireEvent.click(exportButton());

		expect(downloadString).toHaveBeenCalledOnce();
		const [csv, fileName, mimeType] = downloadString.mock.calls[0];
		expect([fileName, mimeType]).toEqual(['wowsims-upgrades-results.csv', 'text/csv']);
		expect(csv.trimEnd().split('\n')).toHaveLength(1 + 3 * 2);
	});

	it('uses the entered file name for the CSV export', () => {
		mount(THREE);

		fireEvent.change(fileNameInput(), { target: { value: 'my-batch-results' } });
		fireEvent.click(exportButton());

		expect(downloadString.mock.calls.at(-1)?.[1]).toBe('my-batch-results.csv');
	});

	it('offers Compare encounters under the encounter list only with power tools on', () => {
		const player = mount(THREE);
		const compareButton = () => within(sidebar()!).queryByText('bulk_tab.compare.button');

		expect(compareButton()).toBeNull();

		act(() => patchSlice(player.sim.store, 'ui', { showPowerTools: true }));

		expect(compareButton()).not.toBeNull();
	});

	it('shows the Drops setup in place of the item picker in Drops', () => {
		const player = mount(null);
		expect(screen.getByTestId('bulk-gear-actions')).toBeTruthy();
		expect(screen.queryByTestId('drops-setup-stub')).toBeNull();

		act(() => patchBulkState(player, { mode: 'drops' }));

		expect(isShown(screen.getByTestId('drops-setup-stub'))).toBe(true);
		expect(paneOf(screen.getByTestId('drops-setup-stub')).id).toBe('bulkSetupTab');
		expect(screen.queryByTestId('bulk-gear-actions')).toBeNull();
	});

	it('shows the Drops results without the encounters sidebar in Drops, Gear’s results untouched', () => {
		const player = mount(THREE);
		act(() => patchSlice(player.sim.store, 'ui', { showPowerTools: true }));
		expect(screen.queryByTestId('drops-results-stub')).toBeNull();
		expect(screen.getAllByTestId('row')).toHaveLength(2);

		act(() =>
			patchBulkState(player, {
				mode: 'drops',
				dropsResults: [entry('', [180, 5], 1300, true), entry('Patchwerk', [300, 30], 1200)],
			}),
		);

		expect(isShown(screen.getByTestId('drops-results-stub'))).toBe(true);
		expect(paneOf(screen.getByTestId('drops-results-stub')).id).toBe('bulkResultsTab');
		expect(screen.queryAllByTestId('row')).toHaveLength(0);
		expect(sidebar()).toBeNull();

		act(() => patchBulkState(player, { mode: 'gear' }));

		expect(screen.queryByTestId('drops-results-stub')).toBeNull();
		expect(shownBest()).toBe('1100');
	});
});
