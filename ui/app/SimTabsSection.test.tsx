import { APLRotation } from '@generated/proto/apl';
import { SavedTalents } from '@generated/proto/ui';
import { SimHostProvider } from '@sim/context/SimHostContext';
import type { Player } from '@sim/player/player';
import { PlayerSpecs } from '@sim/player/specs';
import { Gear } from '@sim/proto/gear';
import { Stats } from '@sim/proto/stats';
import { bulkState, loadStoredBulkMode, patchBulkState, seedBulkSettings } from '@sim/settings/bulk_settings';
import { createSimStore, patchSlice, PLAYER_FIELDS, seedKeyed, zeroVersions } from '@sim/state/sim_store';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { memoryEnv } from '../testing/sim/memory_env';
import type { SimHostObject } from './individual_sim_ui';
import { SimTabsSection } from './SimTabsSection';

vi.mock('../tracking/utils', () => ({ trackPageView: () => {}, trackEvent: () => {} }));
vi.mock('@sim/bulk/utils', async () => {
	const actual = await vi.importActual<typeof import('@sim/bulk/utils')>('@sim/bulk/utils');
	return { ...actual, getBulkPlayerCanDualWield: () => false };
});
vi.mock('@features/bulk/model/run/run', async importOriginal => ({ ...(await importOriginal<object>()), runBulkBatch: vi.fn() }));
// The stub host has none of the raid and player getters the live settings are read from.
vi.mock('@features/settings/hooks/useCurrentSettings', () => ({ useCurrentSettings: () => null }));
vi.mock('@features/results/components/DetailedResults', () => ({ DetailedResults: () => null }));
vi.mock('./tabs/GearTabBody', () => ({ GearTabBody: () => null }));
vi.mock('./tabs/SettingsTabBody', () => ({ SettingsTabBody: () => null }));
vi.mock('./tabs/TalentsTabBody', () => ({ TalentsTabBody: () => null }));
vi.mock('./tabs/RotationTabPane', () => ({ RotationTabPane: () => null }));
// The batch pane is its Builds columns and its settings sidebar, under the Builds plan the pane provides.
vi.mock('./tabs/BulkTabBody', async () => {
	const { BulkSettings } = await import('@features/bulk/components/BulkSettings');
	const { BulkBuildsColumns } = await import('@features/bulk/components/BulkBuildsColumns');
	const { BulkBuildsProvider } = await import('@features/bulk/context/BulkBuildsContext');
	const { useBulkMode } = await import('@features/bulk/hooks/useBulkMode');
	const Body = () => {
		const { builds } = useBulkMode();
		return (
			<BulkBuildsProvider>
				{builds && <BulkBuildsColumns />}
				<BulkSettings />
			</BulkBuildsProvider>
		);
	};
	return { BulkTabBody: Body };
});

const STORE_KEY = 3;

const mount = ({ powerTools }: { powerTools: boolean }) => {
	const store = createSimStore();
	patchSlice(store, 'ui', { showPowerTools: powerTools });
	const gear = new Gear({});
	seedKeyed(store, 'players', STORE_KEY, { gear, bonusStats: new Stats(), talentsString: '', v: zeroVersions(PLAYER_FIELDS) } as never);
	const player = {
		sim: { store, isNative: false, env: memoryEnv(), waitForInit: () => Promise.resolve() },
		storeKey: STORE_KEY,
		getGear: () => gear,
		getPlayerSpec: () => PlayerSpecs.DpsWarrior,
		getClass: () => PlayerSpecs.DpsWarrior.classID,
		aplRotation: APLRotation.create(),
		getResolvedAplRotationForBuild: ({ rotation }: { rotation: APLRotation }) => rotation,
	} as unknown as Player<any>;
	seedBulkSettings(player);
	const panes = document.createElement('main');
	document.body.appendChild(panes);
	const host = {
		player,
		sim: player.sim,
		simDisabled: false,
		simTabContentsContainer: panes,
		reforger: null,
		reforgeOptions: null,
		individualConfig: {
			presets: { gear: [], encounters: [], talents: [{ name: 'Fury', data: SavedTalents.create({ talentsString: '-0505' }) }], rotations: [] },
		},
		getStorageKey: (key: string) => `test-${key}`,
		getSavedGearStorageKey: () => 'test-saved-gear',
		getSavedEncounterStorageKey: () => 'test-saved-encounters',
		getSavedSettingsStorageKey: () => 'test-saved-settings',
		getSavedTalentsStorageKey: () => 'test-saved-talents',
		getSavedRotationStorageKey: () => 'test-saved-rotations',
	} as unknown as SimHostObject<any>;
	render(
		<SimHostProvider host={host}>
			<SimTabsSection host={host} />
		</SimHostProvider>,
	);
	return player;
};

const batchTab = () => within(screen.getByTestId('sim-tabs')).getByTestId('bulk-tab');
const click = (element: HTMLElement) => act(async () => void fireEvent.click(element));
const nextFrame = () => new Promise(resolve => requestAnimationFrame(resolve));
// A whole press, one frame long, since Base UI opens a pressed menu on the next frame.
const press = (element: HTMLElement, pointerType: 'mouse' | 'touch') =>
	act(async () => {
		fireEvent.pointerDown(element, { pointerType, button: 0 });
		fireEvent.mouseDown(element, { button: 0 });
		fireEvent.pointerUp(element, { pointerType, button: 0 });
		fireEvent.mouseUp(element, { button: 0 });
		fireEvent.click(element, { button: 0 });
		await nextFrame();
	});
const hover = (element: HTMLElement) =>
	act(async () => {
		fireEvent.pointerEnter(element, { pointerType: 'mouse' });
		fireEvent.mouseEnter(element);
		fireEvent.mouseMove(element);
		await nextFrame();
	});
const modeItems = () => screen.queryAllByRole('menuitem').map(item => item.getAttribute('data-testid'));
const groups = () =>
	[...document.querySelectorAll('[data-testid^="bulk-settings-group-"][data-testid$="-trigger"]')].map(trigger => trigger.getAttribute('data-testid'));
const simulate = () => screen.getByTestId<HTMLButtonElement>('bulk-settings-btn');

beforeEach(() => {
	localStorage.clear();
	document.body.innerHTML = '';
});

describe('SimTabsSection batch tab', () => {
	it('is a plain Batch tab with no mode menu without power tools, in Gear mode whatever is stored', async () => {
		const player = mount({ powerTools: false });
		act(() => patchBulkState(player, { mode: 'builds' }));

		expect(batchTab().hasAttribute('aria-haspopup')).toBe(false);
		await press(batchTab(), 'mouse');

		expect(modeItems()).toEqual([]);
		expect(screen.queryByTestId('bulk-builds-column-builds')).toBeNull();
		expect(groups()).toEqual(['bulk-settings-group-options-trigger', 'bulk-settings-group-freezes-trigger']);
	});

	it('opens the batch tab and the menu on a tap with power tools on', async () => {
		mount({ powerTools: true });

		expect(batchTab().getAttribute('aria-haspopup')).toBe('menu');
		await press(batchTab(), 'touch');

		expect(modeItems()).toEqual(['bulk-mode-gear', 'bulk-mode-builds']);
		expect(batchTab().getAttribute('aria-selected')).toBe('true');
	});

	it('switches to Builds from the hover menu, which shows the Builds columns and only the gem and constraint group', async () => {
		const player = mount({ powerTools: true });
		await hover(batchTab());
		expect(modeItems()).toEqual(['bulk-mode-gear', 'bulk-mode-builds']);

		await click(screen.getByTestId('bulk-mode-builds'));

		expect(bulkState(player).mode).toBe('builds');
		expect(loadStoredBulkMode(player)).toBe('builds');
		expect(batchTab().getAttribute('aria-selected')).toBe('true');
		expect(groups()).toEqual(['bulk-settings-group-options-trigger']);
		expect(screen.getByTestId('bulk-builds-column-builds')).toBeTruthy();
		expect(screen.getByTestId('bulk-builds-column-encounters')).toBeTruthy();
	});

	it('runs once a second build is ticked: a bundle made in the dialog', async () => {
		const player = mount({ powerTools: true });
		act(() => patchBulkState(player, { mode: 'builds' }));
		await act(nextFrame);
		expect(simulate().disabled).toBe(true);
		expect(screen.getByTestId('bulk-runs-hint').textContent).toBe('bulk_tab.settings.runs.second_build');

		await click(screen.getByTestId('bulk-bundle-new'));
		await press(screen.getByRole('combobox', { name: 'bulk_tab.builds.parts.talents' }), 'mouse');
		await press(screen.getByRole('option', { name: 'Fury' }), 'mouse');
		await click(screen.getByTestId('bulk-bundle-save'));

		expect(bulkState(player).bundles.map(bundle => bundle.talents?.name)).toEqual(['Fury']);
		expect(screen.getAllByTestId('bulk-bundle')).toHaveLength(1);
		expect(simulate().disabled).toBe(false);
	});
});
