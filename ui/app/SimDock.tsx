import type { BulkSettingsDock } from '@features/bulk/components/BulkSettings';
import { TabActivationContext, useActivateTab } from '@features/hooks/useActivateTab';
import { SimResultReadout } from '@features/results/components/SimResultsPanel';
import i18n from '@i18n/config';
import type { PlayerSpec } from '@sim/player/player_spec';
import type { Sim } from '@sim/sim';
import { Button } from '@ui-kit/Button';
import { Drawer } from '@ui-kit/Drawer';
import { Icon } from '@ui-kit/Icon';
import { SidebarIconAction } from '@ui-kit/SidebarIconAction';
import clsx from 'clsx';
import { type ComponentPropsWithRef, useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { SimHostObject } from './individual_sim_ui';
import { SpecReleaseInfo } from './ReleaseInfo';
import { SimPresetsDialog } from './SimPresetsDialog';
import { SimPowerTools, SimRunActions } from './SimRunCard';
import { type SimSide, useSideHidden } from './SimSide';
import { SimSidebarBody } from './SimSidebarBody';
import { SimTabsStrip } from './SimTabs';
import { useUpgradesRunSlotRef } from './UpgradesRunSlot';

export interface SimDockProps {
	/** Null on the render that builds the containers it is constructed from. */
	host: SimHostObject<any> | null;
	sim: Sim;
	spec: PlayerSpec<any>;
	simReady: boolean;
}

const SHEET_CLASS = 'bottom-sim-dock z-sidebar max-h-4/5 shadow-popup';
// What the sheet's content opens is portalled out of the sheet, so a press inside one of these counts as a press outside it.
const SHEET_OVERLAYS = '[role="dialog"], [role="listbox"], [role="menu"]';

// A side's bar, hidden while the other side is open. Its sheet closes with it.
const useDockSheet = (side: SimSide) => {
	const hidden = useSideHidden(side);
	const bar = useRef<HTMLDivElement>(null);
	const [open, setOpen] = useState(false);
	useEffect(() => {
		if (hidden) setOpen(false);
	}, [hidden]);
	const barProps = { ref: bar, className: clsx('flex h-sim-dock-bar items-center gap-2 px-sidebar', hidden && 'hidden') };
	const sheetProps = useMemo(
		() => ({
			side: 'bottom' as const,
			open,
			onOpenChange: setOpen,
			modal: false,
			ignoreOutsidePress: ({ target }: Event) => !!bar.current?.contains(target as Node) || !!(target as Element).closest(SHEET_OVERLAYS),
			className: SHEET_CLASS,
		}),
		[open],
	);
	return { open, setOpen, barProps, sheetProps };
};

// Base UI's trigger props pass through to the button.
const SheetToggle = ({ open, testId, children, ...trigger }: ComponentPropsWithRef<'button'> & { open: boolean; testId: string }) => (
	<Button {...trigger} variant="unstyled" className="flex h-full min-w-0 flex-1 items-center gap-2" data-testid={testId}>
		<Icon name={open ? 'chevron-down' : 'chevron-up'} size="xs" className="shrink-0 text-link" />
		{children}
	</Button>
);

// The single sim's result and actions. The bar's sheet holds the rest of the sidebar, and closes when a link in it
// opens a tab, since it covers the tab.
const SingleDockBar = ({ host, sim, spec, simReady }: SimDockProps & { host: SimHostObject<any> }) => {
	const { open, setOpen, barProps, sheetProps } = useDockSheet('single');
	const [presetsOpen, setPresetsOpen] = useState(false);
	const activateTab = useActivateTab();
	return (
		<div {...barProps} data-testid="sim-dock-single-bar">
			<Drawer
				{...sheetProps}
				testId="sim-dock-sheet"
				trigger={
					<SheetToggle open={open} testId="sim-dock-toggle">
						<SimResultReadout panel={host.resultsPanel} results={host.raidSimResultsManager} />
					</SheetToggle>
				}>
				<div className="@container flex flex-col gap-4">
					<TabActivationContext
						value={id => {
							activateTab(id);
							setOpen(false);
						}}>
						<SimSidebarBody host={host} sim={sim} simReady={simReady} actions={<SimPowerTools host={host} sim={sim} />} />
					</TabActivationContext>
					<SpecReleaseInfo spec={spec} className="border-t border-border pt-2 text-xs text-muted" />
				</div>
			</Drawer>
			<SidebarIconAction
				icon="bookmark"
				label={i18n.t('sidebar.buttons.presets.title')}
				testId="sim-presets-action"
				onClick={() => setPresetsOpen(true)}
			/>
			<SimPresetsDialog open={presetsOpen} onOpenChange={setPresetsOpen} />
			<SimRunActions host={host} sim={sim} dock className="shrink-0" />
		</div>
	);
};

// The Upgrades run's count and button, with the run panel in the bar's sheet. The Upgrades tab body portals the panel
// into the bar, and the panel places its parts through `dock`. The sheet stays mounted while closed, so the panel in it
// lives on between openings.
const UpgradesDockBar = () => {
	const { open, setOpen, barProps, sheetProps } = useDockSheet('upgrades');
	const dock = useMemo(
		(): BulkSettingsDock => ({
			// A run's results fill the page behind the sheet, so starting one closes it.
			onRunStart: () => setOpen(false),
			layout: ({ action, summary, panel }) => (
				<>
					<Drawer
						{...sheetProps}
						keepMounted
						testId="sim-dock-upgrades-sheet"
						trigger={
							<SheetToggle open={open} testId="sim-dock-upgrades-toggle">
								<span className="min-w-0 truncate">{summary}</span>
							</SheetToggle>
						}>
						<div className="@container flex flex-col">{panel}</div>
					</Drawer>
					<div className="shrink-0">{action}</div>
				</>
			),
		}),
		[open, setOpen, sheetProps],
	);
	const slot = useUpgradesRunSlotRef(dock);
	const { ref: bar, className } = barProps;
	const ref = useCallback(
		(element: HTMLDivElement | null) => {
			bar.current = element;
			slot(element);
		},
		[bar, slot],
	);
	return <div ref={ref} className={className} data-testid="sim-dock-upgrades-bar" />;
};

/**
 * The sidebar below `lg`: a bar pinned to the bottom of the screen with the open side's run and the tabs, and a sheet
 * over the page with the rest of that side's sidebar. Both sides' bars stay mounted and the other one hides, as in the
 * aside. A sheet stays open through a press on its bar. The single sim's sheet shows the result a run from its bar
 * fills, and the Upgrades sheet closes as its run starts.
 */
export const SimDock = ({ host, sim, spec, simReady }: SimDockProps) => (
	<div className="fixed inset-x-0 bottom-0 z-sim-dock flex h-sim-dock flex-col border-t border-border bg-background" data-testid="sim-dock">
		{host ? (
			<>
				<SingleDockBar host={host} sim={sim} spec={spec} simReady={simReady} />
				<UpgradesDockBar />
			</>
		) : (
			<div className="h-sim-dock-bar" />
		)}
		<SimTabsStrip placement="bottom" className="h-sim-dock-nav border-t border-border" />
	</div>
);
