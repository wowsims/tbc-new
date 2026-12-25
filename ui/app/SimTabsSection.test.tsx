import { BULK_TAB_ID, SETTINGS_TAB_ID } from '@features/hooks/useActivateTab';
import { APLRotation } from '@generated/proto/apl';
import { SavedTalents } from '@generated/proto/ui';
import { SimHostProvider } from '@sim/context/SimHostContext';
import type { Player } from '@sim/player/player';
import { PlayerSpecs } from '@sim/player/specs';
import { Gear } from '@sim/proto/gear';
import { Stats } from '@sim/proto/stats';
import { bulkState, loadStoredBulkMode, patchBulkState, seedBulkSettings } from '@sim/settings/bulk_settings';
import { createSimStore, patchSlice, PLAYER_FIELDS, seedKeyed, zeroVersions } from '@sim/state/sim_store';
import { makeIndividualSim, serveDatabase } from '@testing/sim/individual_sim';
import { memoryEnv } from '@testing/sim/memory_env';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { SimHostObject } from './individual_sim_ui';
import { SimDock } from './SimDock';
import { SimSideSwitch } from './SimSide';
import { SimTabsPanels, SimTabsStrip } from './SimTabs';
import { SimTabsSection } from './SimTabsSection';
import { UpgradesRunSlotProvider, useUpgradesRunSlotRef } from './UpgradesRunSlot';

vi.mock('@sim/workers/worker_pool', async () => (await import('@testing/sim/worker_pool')).idleWorkerPool());
vi.mock('../tracking/utils', () => ({ trackPageView: () => {}, trackEvent: () => {} }));
vi.mock('@sim/bulk/utils', async () => {
	const actual = await vi.importActual<typeof import('@sim/bulk/utils')>('@sim/bulk/utils');
	return { ...actual, getBulkPlayerCanDualWield: () => false, getBulkPlayerHands: () => ({ canDualWield: false, splitsOffHand: false }) };
});
vi.mock('@features/bulk/model/run/run', async importOriginal => ({ ...(await importOriginal<object>()), runBulkBatch: vi.fn() }));
// The stub host has none of the raid and player getters the live settings are read from.
vi.mock('@features/settings/hooks/useCurrentSettings', () => ({ useCurrentSettings: () => null, useCurrentGroup: () => null }));
vi.mock('@features/results/components/DetailedResults', () => ({ DetailedResults: () => null }));
vi.mock('./tabs/GearTabBody', () => ({ GearTabBody: () => null }));
// The stub host has nothing for the pane to show, so only a test that mounts a real sim renders it.
const settingsPane = vi.hoisted(() => ({ rendered: false }));
vi.mock('./tabs/SettingsTabBody', async importOriginal => {
	const { SettingsTabBody } = await importOriginal<typeof import('./tabs/SettingsTabBody')>();
	return { SettingsTabBody: () => settingsPane.rendered && <SettingsTabBody /> };
});
vi.mock('./tabs/TalentsTabBody', () => ({ TalentsTabBody: () => null }));
vi.mock('./tabs/RotationTabPane', () => ({ RotationTabPane: () => null }));
// The batch pane is its Builds columns and its run panel, under the Builds plan the pane provides.
vi.mock('./tabs/BulkTabBody', async () => {
	const { createPortal } = await import('react-dom');
	const { BulkBuildsProvider } = await import('@features/bulk/context/BulkBuildsContext');
	const { BulkBuildsColumns } = await import('@features/bulk/components/BulkBuildsColumns');
	const { useBulkMode } = await import('@features/bulk/hooks/useBulkMode');
	const { UpgradesRunPanel, useUpgradesRunSlot } = await import('./UpgradesRunSlot');
	const BulkTabBody = () => {
		const element = useUpgradesRunSlot();
		const { builds } = useBulkMode();
		return (
			<BulkBuildsProvider>
				{builds && <BulkBuildsColumns />}
				{element && createPortal(<UpgradesRunPanel />, element)}
			</BulkBuildsProvider>
		);
	};
	return { BulkTabBody };
});
const STORE_KEY = 3;

const SidebarRunSlot = () => <div ref={useUpgradesRunSlotRef(null)} />;

// The dock's single sim bar, which reads host parts the stub host has none of.
vi.mock('./SimSidebarBody', () => ({ SimSidebarBody: () => null }));
vi.mock('./SimRunCard', () => ({ SimRunActions: () => null, SimPowerTools: () => null }));
vi.mock('./ReleaseInfo', () => ({ SpecReleaseInfo: () => null }));
vi.mock('@features/results/components/SimResultsPanel', () => ({ SimResultReadout: () => null }));

const STORAGE_KEYS = {
	getStorageKey: (key: string) => `test-${key}`,
	getSavedGearStorageKey: () => 'test-saved-gear',
	getSavedEncounterStorageKey: () => 'test-saved-encounters',
	getSavedTalentsStorageKey: () => 'test-saved-talents',
	getSavedRotationStorageKey: () => 'test-saved-rotations',
};

const mount = ({ powerTools, dock = false, simDisabled = false }: { powerTools: boolean; dock?: boolean; simDisabled?: boolean }) => {
	const store = createSimStore();
	patchSlice(store, 'ui', { showPowerTools: powerTools });
	const gear = new Gear({});
	seedKeyed(store, 'players', STORE_KEY, { gear, bonusStats: new Stats(), talentsString: '', v: zeroVersions(PLAYER_FIELDS) } as never);
	const player = {
		sim: {
			store,
			isNative: false,
			env: memoryEnv(),
			waitForInit: () => Promise.resolve(),
			getShowDamageMetrics: () => store.getState().ui.showDamageMetrics,
			getShowHealingMetrics: () => store.getState().ui.showHealingMetrics,
			getShowThreatMetrics: () => store.getState().ui.showThreatMetrics,
			raid: { getPlayer: () => ({ playerSpec: PlayerSpecs.DpsWarrior }) },
		},
		storeKey: STORE_KEY,
		getGear: () => gear,
		getBonusStats: () => new Stats(),
		getPlayerSpec: () => PlayerSpecs.DpsWarrior,
		getClass: () => PlayerSpecs.DpsWarrior.classID,
		aplRotation: APLRotation.create(),
		getResolvedAplRotationForBuild: ({ rotation }: { rotation: APLRotation }) => rotation,
	} as unknown as Player<any>;
	seedBulkSettings(player);
	const host = {
		player,
		sim: player.sim,
		simDisabled,
		reforger: null,
		reforgeOptions: null,
		individualConfig: {
			presets: { gear: [], encounters: [], talents: [{ name: 'Fury', data: SavedTalents.create({ talentsString: '-0505' }) }], rotations: [] },
		},
		...STORAGE_KEYS,
	} as unknown as SimHostObject<any>;
	renderSection(host, dock);
	return player;
};

const renderSection = (host: SimHostObject<any>, dock = false) =>
	render(
		<SimHostProvider host={host}>
			<UpgradesRunSlotProvider>
				<SimTabsSection host={host}>
					{dock ? (
						<>
							<main>
								<SimTabsPanels />
							</main>
							<SimDock host={host} sim={host.sim} spec={PlayerSpecs.DpsWarrior} simReady />
						</>
					) : (
						<>
							<header>
								<SimTabsStrip />
							</header>
							<aside>
								<SimSideSwitch />
								<SidebarRunSlot />
							</aside>
							<main>
								<SimTabsPanels />
							</main>
						</>
					)}
				</SimTabsSection>
			</UpgradesRunSlotProvider>
		</SimHostProvider>,
	);

const simulate = () => screen.getByTestId<HTMLButtonElement>('bulk-settings-btn');
const header = () => within(document.querySelector('header')!);
const click = (element: HTMLElement) => act(() => void fireEvent.click(element));
// A whole press, one frame long, since Base UI opens a pressed menu on the next frame.
const press = (element: HTMLElement, pointerType: 'mouse' | 'touch' = 'mouse') =>
	act(async () => {
		fireEvent.pointerDown(element, { pointerType, button: 0 });
		fireEvent.mouseDown(element, { button: 0 });
		fireEvent.pointerUp(element, { pointerType, button: 0 });
		fireEvent.mouseUp(element, { button: 0 });
		fireEvent.click(element, { button: 0 });
		await new Promise(resolve => requestAnimationFrame(resolve));
	});
const sideButton = (side: 'single' | 'upgrades') =>
	within(screen.getByTestId('sim-side-switch')).getByText(`sim_sides.${side}`).closest('button') as HTMLButtonElement;
const modeTabs = () => [...within(screen.getByTestId('bulk-mode-tabs')).getAllByRole('tab')].map(tab => tab.getAttribute('data-testid'));
const selectedMode = () =>
	[...within(screen.getByTestId('bulk-mode-tabs')).getAllByRole('tab')]
		.filter(tab => tab.getAttribute('aria-selected') === 'true')
		.map(tab => tab.getAttribute('data-testid'));
const openPanelId = () =>
	[...document.querySelectorAll<HTMLElement>('[role="tabpanel"]')].find(panel => !panel.hasAttribute('hidden'))?.firstElementChild?.id ?? null;
const groups = () =>
	[...document.querySelectorAll('[data-testid^="bulk-settings-group-"][data-testid$="-trigger"]')].map(trigger => trigger.getAttribute('data-testid'));

beforeEach(() => {
	localStorage.clear();
	settingsPane.rendered = false;
});

describe('SimTabsSection side switch', () => {
	it('shows the single sim tabs and no batch tab until Upgrades is picked', () => {
		mount({ powerTools: false });

		expect(screen.queryByTestId('bulk-mode-tabs')).toBeNull();
		expect(header().queryByTestId(BULK_TAB_ID)).toBeNull();
		expect(header().getByTestId('sim-tabs')).toBeTruthy();
		expect(sideButton('single').getAttribute('aria-pressed')).toBe('true');
		expect(sideButton('upgrades').getAttribute('aria-pressed')).toBe('false');
	});

	it('opens the Upgrades side with the mode tabs in place of the single sim tabs', async () => {
		const player = mount({ powerTools: false });
		act(() => patchBulkState(player, { mode: 'gear' }));

		await click(sideButton('upgrades'));

		expect(sideButton('upgrades').getAttribute('aria-pressed')).toBe('true');
		expect(openPanelId()).toBe(BULK_TAB_ID);
		expect(screen.queryByTestId('sim-tabs')).toBeNull();
		expect(modeTabs()).toEqual(['bulk-mode-drops', 'bulk-mode-gear', 'bulk-mode-settings']);
		expect(groups()).toEqual(['bulk-settings-group-enchants-trigger', 'bulk-settings-group-options-trigger', 'bulk-settings-group-freezes-trigger']);
	});

	it('returns to the single sim tab that was open before Upgrades', async () => {
		mount({ powerTools: false });
		await click(header().getByTestId('rotation-tab'));
		expect(header().getByTestId('rotation-tab').getAttribute('aria-selected')).toBe('true');

		await click(sideButton('upgrades'));
		await click(sideButton('single'));

		expect(header().getByTestId('rotation-tab').getAttribute('aria-selected')).toBe('true');
		expect(screen.queryByTestId('bulk-mode-tabs')).toBeNull();
	});

	it('returns to the first single tab when no other was opened', async () => {
		mount({ powerTools: false });

		await click(sideButton('upgrades'));
		await click(sideButton('single'));

		expect(header().getByTestId('gear-tab').getAttribute('aria-selected')).toBe('true');
	});
});

describe('SimTabsSection settings cards', () => {
	const mountRealSim = async () => {
		serveDatabase();
		settingsPane.rendered = true;
		const config = {
			autoRotation: () => APLRotation.create(),
			epStats: [],
			includeBuffDebuffInputs: [],
			excludeBuffDebuffInputs: [],
			displayStats: [],
			playerIconInputs: [],
			otherInputs: { inputs: [] },
			presets: { epWeights: [], gear: [], encounters: [], talents: [], rotations: [] },
		};
		const { host, player } = await makeIndividualSim({ config });
		seedBulkSettings(player);
		renderSection({ ...host, ...STORAGE_KEYS } as unknown as SimHostObject<any>);
		await userEvent.click(header().getByTestId(SETTINGS_TAB_ID));
	};
	const cards = () => within(within(screen.getByRole('main')).getByRole('tablist'));
	const openCard = () => cards().getByRole('tab', { selected: true }).dataset.card;
	const openMainTab = () => header().getByRole('tab', { selected: true }).dataset.testid;

	it('leaves the main tab alone when a card is pressed or the arrow keys move between cards', async () => {
		await mountRealSim();
		expect(openCard()).toBe('character');

		await userEvent.click(cards().getAllByRole('tab')[2]);
		expect(openCard()).toBe('consumables');
		expect(openMainTab()).toBe(SETTINGS_TAB_ID);

		await userEvent.keyboard('{ArrowRight}');
		expect(openCard()).toBe('buffs');
		expect(openMainTab()).toBe(SETTINGS_TAB_ID);
		expect(openPanelId()).toBe(SETTINGS_TAB_ID);
	});

	it('keeps the open card when another main tab was shown in between', async () => {
		await mountRealSim();
		await userEvent.click(cards().getAllByRole('tab')[2]);

		await userEvent.click(header().getByTestId('gear-tab'));
		expect(openPanelId()).toBe('gear-tab');
		await userEvent.click(header().getByTestId(SETTINGS_TAB_ID));

		expect(openCard()).toBe('consumables');
	});
});

describe('SimTabsSection gear planner', () => {
	it('has the gear, settings and talents tabs, and no side switch', () => {
		mount({ powerTools: true, simDisabled: true });

		expect(
			header()
				.getAllByRole('tab')
				.map(tab => tab.getAttribute('data-testid')),
		).toEqual(['gear-tab', 'settings-tab', 'talents-tab']);
		expect(screen.queryByTestId('sim-side-switch')).toBeNull();
	});
});

describe('SimTabsSection Upgrades modes', () => {
	it('opens on Drops when no mode is stored', async () => {
		mount({ powerTools: false });
		await click(sideButton('upgrades'));

		expect(selectedMode()).toEqual(['bulk-mode-drops']);
	});

	it('marks Gear as the mode in a stored Builds with power tools off', async () => {
		const player = mount({ powerTools: false });
		act(() => patchBulkState(player, { mode: 'builds' }));
		await click(sideButton('upgrades'));

		expect(selectedMode()).toEqual(['bulk-mode-gear']);
	});

	it('switches to Drops from its tab without power tools', async () => {
		const player = mount({ powerTools: false });
		act(() => patchBulkState(player, { mode: 'gear' }));
		await click(sideButton('upgrades'));

		await click(screen.getByTestId('bulk-mode-drops'));

		expect(bulkState(player).mode).toBe('drops');
		expect(loadStoredBulkMode(player)).toBe('drops');
		expect(selectedMode()).toEqual(['bulk-mode-drops']);
		expect(screen.getByTestId('bulk-settings-btn')).toBeTruthy();
		expect(groups()).toEqual(['bulk-settings-group-enchants-trigger', 'bulk-settings-group-options-trigger']);
	});

	it('offers Builds with power tools on and opens its run card from it', async () => {
		const player = mount({ powerTools: true });
		await click(sideButton('upgrades'));
		expect(modeTabs()).toEqual(['bulk-mode-drops', 'bulk-mode-gear', 'bulk-mode-builds', 'bulk-mode-settings']);

		await click(screen.getByTestId('bulk-mode-builds'));

		expect(bulkState(player).mode).toBe('builds');
		expect(loadStoredBulkMode(player)).toBe('builds');
		expect(selectedMode()).toEqual(['bulk-mode-builds']);
		expect(groups()).toEqual(['bulk-settings-group-options-trigger']);
		expect(screen.getByTestId('bulk-settings-btn')).toBeTruthy();
	});

	it('keeps the stored mode with power tools off, and runs Gear until they are back on', async () => {
		const player = mount({ powerTools: false });
		act(() => patchBulkState(player, { mode: 'builds' }));
		await click(sideButton('upgrades'));

		expect(modeTabs()).toEqual(['bulk-mode-drops', 'bulk-mode-gear', 'bulk-mode-settings']);
		expect(groups()).toEqual(['bulk-settings-group-enchants-trigger', 'bulk-settings-group-options-trigger', 'bulk-settings-group-freezes-trigger']);

		act(() => patchSlice(player.sim.store, 'ui', { showPowerTools: true }));

		expect(selectedMode()).toEqual(['bulk-mode-builds']);
		expect(groups()).toEqual(['bulk-settings-group-options-trigger']);
	});
});

describe('SimTabsSection Builds', () => {
	it('runs once a second build is ticked: a bundle made in the dialog', async () => {
		const player = mount({ powerTools: true });
		await click(sideButton('upgrades'));
		await click(screen.getByTestId('bulk-mode-builds'));
		expect(screen.getByTestId('bulk-builds-column-builds')).toBeTruthy();
		expect(screen.getByTestId('bulk-builds-column-encounters')).toBeTruthy();
		await act(() => new Promise(resolve => requestAnimationFrame(resolve)));
		expect(simulate().disabled).toBe(true);
		expect(screen.getByTestId('bulk-runs-hint').textContent).toBe('bulk_tab.settings.runs.second_build');

		await click(screen.getByTestId('bulk-bundle-new'));
		await press(screen.getByRole('combobox', { name: 'bulk_tab.builds.parts.talents' }));
		await press(screen.getByRole('option', { name: 'Fury' }));
		await click(screen.getByTestId('bulk-bundle-save'));

		expect(bulkState(player).bundles.map(bundle => bundle.talents?.name)).toEqual(['Fury']);
		expect(screen.getAllByTestId('bulk-bundle')).toHaveLength(1);
		expect(simulate().disabled).toBe(false);
	});
});

describe('SimTabsSection Upgrades settings', () => {
	it('opens the settings pane from the Upgrades strip and stays on the Upgrades side', async () => {
		mount({ powerTools: false });
		await click(sideButton('upgrades'));

		await click(screen.getByTestId('bulk-mode-settings'));

		expect(openPanelId()).toBe(SETTINGS_TAB_ID);
		expect(sideButton('upgrades').getAttribute('aria-pressed')).toBe('true');
		expect(selectedMode()).toEqual(['bulk-mode-settings']);
		expect(screen.queryByTestId('sim-tabs')).toBeNull();
	});

	it('returns to the batch pane from the mode that was already picked', async () => {
		mount({ powerTools: false });
		await click(sideButton('upgrades'));
		await click(screen.getByTestId('bulk-mode-settings'));

		await click(screen.getByTestId('bulk-mode-gear'));

		expect(openPanelId()).toBe(BULK_TAB_ID);
		expect(selectedMode()).toEqual(['bulk-mode-gear']);
	});

	it('returns to the batch pane in the mode picked from the settings pane', async () => {
		const player = mount({ powerTools: false });
		await click(sideButton('upgrades'));
		await click(screen.getByTestId('bulk-mode-settings'));

		await click(screen.getByTestId('bulk-mode-drops'));

		expect(openPanelId()).toBe(BULK_TAB_ID);
		expect(bulkState(player).mode).toBe('drops');
		expect(selectedMode()).toEqual(['bulk-mode-drops']);
	});

	it('switches to the last single sim tab, not Settings, and back to the batch pane', async () => {
		mount({ powerTools: false });
		await click(header().getByTestId('rotation-tab'));
		await click(sideButton('upgrades'));
		await click(screen.getByTestId('bulk-mode-settings'));

		await click(sideButton('single'));

		expect(header().getByTestId('rotation-tab').getAttribute('aria-selected')).toBe('true');
		expect(sideButton('single').getAttribute('aria-pressed')).toBe('true');

		await click(sideButton('upgrades'));

		expect(openPanelId()).toBe(BULK_TAB_ID);
	});
});

describe('SimTabsSection Upgrades dock', () => {
	// A tap: the pointer and mouse events a press sends before its click.
	const tap = (element: Element) =>
		act(async () => {
			fireEvent.pointerDown(element);
			fireEvent.mouseDown(element);
			fireEvent.pointerUp(element);
			fireEvent.mouseUp(element);
			fireEvent.click(element);
		});
	const sheetOpen = () => screen.getByTestId('sim-dock-upgrades-toggle').getAttribute('aria-expanded') === 'true';
	const openUpgrades = async () => {
		await click(within(screen.getByTestId('sim-side-switch')).getAllByRole('button')[1]);
		await click(screen.getByTestId('sim-dock-upgrades-toggle'));
		expect(sheetOpen()).toBe(true);
	};

	it('switches the mode from a tab in the dock row and closes the run sheet over the page', async () => {
		const player = mount({ powerTools: false, dock: true });
		await openUpgrades();

		await tap(screen.getByTestId('bulk-mode-gear'));

		expect(bulkState(player).mode).toBe('gear');
		expect(selectedMode()).toEqual(['bulk-mode-gear']);
		expect(sheetOpen()).toBe(false);
		expect(screen.getByTestId('sim-dock-upgrades-bar').contains(screen.getByTestId('bulk-settings-btn'))).toBe(true);
	});

	it('closes the run sheet when a run starts from the bar', async () => {
		const player = mount({ powerTools: false, dock: true });
		act(() => patchBulkState(player, { mode: 'gear', combinations: 4 }));
		await openUpgrades();
		expect((screen.getByTestId('bulk-settings-btn') as HTMLButtonElement).disabled).toBe(false);

		await tap(screen.getByTestId('bulk-settings-btn'));

		expect(sheetOpen()).toBe(false);
	});
});
