import type { BulkSettingsDock } from '@features/bulk/components/BulkSettings';
import { RESULTS_TAB_ID, TabActivationContext } from '@features/hooks/useActivateTab';
import { fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { SimHostObject } from './individual_sim_ui';
import { SimDock } from './SimDock';
import { UpgradesRunPanel, UpgradesRunSlotProvider, useUpgradesRunSlot } from './UpgradesRunSlot';

// The Upgrades tab body, which portals the run panel into the dock's bar.
const TabBody = () => {
	const element = useUpgradesRunSlot();
	return element && createPortal(<UpgradesRunPanel />, element);
};
const UpgradesPanelSlot = ({ children }: { children: ReactNode }) => (
	<UpgradesRunSlotProvider>
		<TabBody />
		{children}
	</UpgradesRunSlotProvider>
);

// The run panel's parts: the run button, a button that opens a popup, the count and the panel.
vi.mock('./SimPresetsDialog', () => ({ SimPresetsDialog: ({ open }: { open: boolean }) => (open ? <div data-testid="presets-dialog" /> : null) }));
vi.mock('@features/bulk/components/BulkSettings', () => ({
	BulkSettings: ({ dock }: { dock: BulkSettingsDock | null }) =>
		dock?.layout({
			action: (
				<>
					<button data-testid="slot-run" onClick={dock.onRunStart} />
					<button data-testid="slot-popup-trigger" />
				</>
			),
			summary: <span data-testid="slot-summary" />,
			panel: <div data-testid="slot-panel" />,
		}),
}));

vi.mock('@features/encounter/components/SimEncounterPicker', () => ({ SimEncounterPicker: () => <div data-testid="sim-encounter" /> }));
vi.mock('@features/results/components/SimPrecisionCog', () => ({ SimPrecisionCog: () => <button data-testid="precision-cog" /> }));
vi.mock('@features/results/components/SimulateAction', () => ({ SimulateAction: () => <button data-testid="dps-action" /> }));
vi.mock('@features/stat-weights/components/StatWeightsAction', () => ({ StatWeightsAction: () => <button data-testid="ep-weights-action" /> }));
vi.mock('./SidebarActions', () => ({
	SidebarActions: ({ powerTools }: { powerTools?: boolean }) => <div data-testid={powerTools ? 'registry-power-tools' : 'registry-actions'} />,
}));
vi.mock('@sim/hooks/useUiStore', () => ({ useUiStore: () => true }));
vi.mock('./NoticeNativeSim', () => ({ NoticeNativeSim: () => null }));
vi.mock('./ReleaseInfo', () => ({ SpecReleaseInfo: () => <div data-testid="release-info" /> }));
const side = vi.hoisted(() => ({ current: 'single' as 'single' | 'upgrades' }));
vi.mock('./SimTabs', () => ({ SimTabsStrip: () => <div data-testid="sim-tabs" /> }));
vi.mock('./SimSide', () => ({ useSideHidden: (shown: 'single' | 'upgrades') => side.current !== shown }));
vi.mock('@features/character-stats', () => ({ CharacterStats: () => <div data-testid="character-stats" /> }));
vi.mock('@sim/hooks/useSimStatus', () => ({ useSimStatus: () => ({ status: 'ready', error: null }) }));
vi.mock('@features/results/components/SimResultsPanel', () => ({
	SimResultsPanel: ({ onOpenBreakdown }: { onOpenBreakdown?: () => void }) => (
		<div data-testid="results-viewer">{onOpenBreakdown && <button data-testid="results-open-breakdown" onClick={onOpenBreakdown} />}</div>
	),
	SimResultReadout: () => <span data-testid="sim-result-readout" />,
	SimWarnings: () => <div data-testid="warning-zone" />,
}));

const host = { disabled: false, simDisabled: false, warnings: {} } as SimHostObject<any>;

beforeEach(() => {
	side.current = 'single';
});

const isHidden = (testId: string) => screen.getByTestId(testId).classList.contains('hidden');

const dock = (activateTab = vi.fn()) => (
	<TabActivationContext value={activateTab}>
		<UpgradesPanelSlot>
			<SimDock host={host} sim={{} as never} spec={{} as never} simReady />
		</UpgradesPanelSlot>
	</TabActivationContext>
);

const renderDock = () => render(dock());

const press = (element: Element) => {
	fireEvent.pointerDown(element);
	fireEvent.mouseDown(element);
	fireEvent.pointerUp(element);
	fireEvent.mouseUp(element);
	fireEvent.click(element);
};

describe('SimDock', () => {
	it('opens the presets dialog from the single sim bar', () => {
		renderDock();
		expect(screen.queryByTestId('presets-dialog')).toBeNull();

		fireEvent.click(screen.getByTestId('sim-presets-action'));

		expect(screen.getByTestId('presets-dialog')).toBeTruthy();
		expect(screen.getByTestId('sim-dock-single-bar').contains(screen.getByTestId('sim-presets-action'))).toBe(true);
	});

	it('keeps the run actions and the tabs on the bar, and the rest of the sidebar in the sheet', () => {
		renderDock();
		expect(screen.getByTestId('sim-dock').contains(screen.getByTestId('dps-action'))).toBe(true);
		expect(screen.getByTestId('sim-dock').contains(screen.getByTestId('sim-tabs'))).toBe(true);
		expect(screen.queryByTestId('sim-dock-sheet')).toBeNull();

		fireEvent.click(screen.getByTestId('sim-dock-toggle'));

		const sheet = screen.getByTestId('sim-dock-sheet');
		for (const part of ['registry-power-tools', 'precision-cog', 'sim-encounter', 'results-viewer', 'warning-zone', 'character-stats', 'release-info']) {
			expect(sheet.contains(screen.getByTestId(part))).toBe(true);
		}
		expect(screen.getAllByTestId('dps-action')).toHaveLength(1);
	});

	it('keeps the sheet open through a press on the bar, and closes it on a press elsewhere', () => {
		renderDock();
		fireEvent.click(screen.getByTestId('sim-dock-toggle'));

		const toggle = screen.getByTestId('sim-dock-toggle');
		press(screen.getByTestId('dps-action'));
		expect(toggle.getAttribute('aria-expanded')).toBe('true');

		press(screen.getByTestId('sim-tabs'));
		expect(toggle.getAttribute('aria-expanded')).toBe('false');
	});

	it('keeps the sheet open through a press inside a dialog, a dropdown list or a menu opened over it', () => {
		render(
			<>
				{dock()}
				<div role="dialog" data-testid="over-dialog" />
				<div role="listbox">
					<div role="option" data-testid="over-option" />
				</div>
				<div role="menu">
					<div role="menuitem" data-testid="over-menu-item" />
				</div>
			</>,
		);
		fireEvent.click(screen.getByTestId('sim-dock-toggle'));

		for (const over of ['over-dialog', 'over-option', 'over-menu-item']) press(screen.getByTestId(over));

		expect(screen.getByTestId('sim-dock-toggle').getAttribute('aria-expanded')).toBe('true');
	});

	it('shows the single sim bar on the single side and hides the Upgrades bar', () => {
		renderDock();
		expect(isHidden('sim-dock-single-bar')).toBe(false);
		expect(isHidden('sim-dock-upgrades-bar')).toBe(true);
	});

	it('shows the Upgrades bar on the Upgrades side and hides the single sim bar', () => {
		side.current = 'upgrades';
		renderDock();
		expect(isHidden('sim-dock-single-bar')).toBe(true);
		expect(isHidden('sim-dock-upgrades-bar')).toBe(false);
	});

	it('closes the single sheet when the Upgrades side opens', () => {
		const { rerender } = renderDock();
		fireEvent.click(screen.getByTestId('sim-dock-toggle'));
		expect(screen.getByTestId('sim-dock-toggle').getAttribute('aria-expanded')).toBe('true');

		side.current = 'upgrades';
		rerender(dock());

		expect(screen.getByTestId('sim-dock-toggle').getAttribute('aria-expanded')).toBe('false');
	});

	it('closes the sheet when a link in it opens a tab', () => {
		const activateTab = vi.fn();
		render(dock(activateTab));
		fireEvent.click(screen.getByTestId('sim-dock-toggle'));

		fireEvent.click(screen.getByTestId('results-open-breakdown'));

		expect(activateTab).toHaveBeenCalledWith(RESULTS_TAB_ID);
		expect(screen.getByTestId('sim-dock-toggle').getAttribute('aria-expanded')).toBe('false');
	});

	it('keeps the Upgrades sheet open through a button on the bar that opens a popup, and closes it when the run starts', () => {
		side.current = 'upgrades';
		renderDock();
		const expanded = () => screen.getByTestId('sim-dock-upgrades-toggle').getAttribute('aria-expanded');
		press(screen.getByTestId('slot-summary'));
		expect(expanded()).toBe('true');

		press(screen.getByTestId('slot-popup-trigger'));
		expect(expanded()).toBe('true');

		press(screen.getByTestId('slot-run'));
		expect(expanded()).toBe('false');
	});

	it('keeps the Upgrades sheet and its panel mounted while closed', () => {
		side.current = 'upgrades';
		renderDock();
		expect(screen.getByTestId('sim-dock-upgrades-toggle').getAttribute('aria-expanded')).toBe('false');
		expect(screen.getByTestId('sim-dock-upgrades-sheet').contains(screen.getByTestId('slot-panel'))).toBe(true);
		expect(screen.getByTestId('sim-dock-upgrades-bar').contains(screen.getByTestId('slot-run'))).toBe(true);
	});
});
