import { Tabs } from '@base-ui/react/tabs';
import { BulkModeTabs } from '@features/bulk/components/BulkModeTabs';
import { BULK_TAB_ID, SETTINGS_TAB_ID, TabActivationContext } from '@features/hooks/useActivateTab';
import { childProps } from '@ui-kit/child_props';
import { TabNav, type TabNavProps } from '@ui-kit/TabNav';
import clsx from 'clsx';
import { createContext, type ReactNode, use, useCallback, useMemo, useState } from 'react';

import { trackPageView } from '../tracking/utils';
import { SimSideProvider, SimSideSwitch, useSimSide, useSimSideState } from './SimSide';
import type { SimTabDefProps } from './SimTabDef';

export interface SimTabsProps {
	defs: ReactNode;
	children: ReactNode;
}

interface SimTabsListContextValue {
	tabs: ReadonlyArray<SimTabDefProps>;
	/** Every tab but the batch tab, which the side switch opens. */
	singleTabs: ReadonlyArray<SimTabDefProps>;
	openUpgradesSettings: () => void;
}

const SimTabsListContext = createContext<SimTabsListContextValue | null>(null);
const SimActiveTabContext = createContext<string | null>(null);

/** The open tab's id, apart from the list so that a tab change re-renders only what follows it. */
export const useActiveSimTab = () => use(SimActiveTabContext);

// `Tabs.Root` mounts with no `defs` at all (before a host exists) and keeps mounting through every later
// render: swapping it out for a plain fragment on the render `defs` first arrives would remount the sidebar,
// the header and `main`.
export const SimTabs = ({ defs, children }: SimTabsProps) => {
	const [activeId, setActiveId] = useState<string | null>(null);
	const { lastSingleId, sideOf, onActivate, onOpenUpgradesSettings } = useSimSideState();
	const tabs = useMemo(() => childProps<SimTabDefProps>(defs), [defs]);
	// With no tabs yet the value falls back to `null`, not `undefined`, so `Tabs.Root` is controlled from its first render.
	const value = tabs.find(tab => tab.id === activeId)?.id ?? tabs[0]?.id ?? null;

	// Base UI fires `onValueChange` for a user interaction only, so a pane opening a sibling tab
	// reports the page view through here instead. Stable, so a shell re-render unrelated to the tabs
	// does not re-render every mounted pane through `TabActivationContext`.
	const track = useCallback((id: string) => trackPageView(tabs.find(tab => tab.id === id)?.title ?? id, id), [tabs]);
	const activate = useCallback(
		(id: string) => {
			setActiveId(id);
			onActivate(id);
			track(id);
		},
		[onActivate, track],
	);
	const openUpgradesSettings = useCallback(() => {
		setActiveId(SETTINGS_TAB_ID);
		onOpenUpgradesSettings();
		track(SETTINGS_TAB_ID);
	}, [onOpenUpgradesSettings, track]);

	const listContextValue = useMemo(
		() => ({ tabs, singleTabs: tabs.filter(tab => tab.id !== BULK_TAB_ID), openUpgradesSettings }),
		[tabs, openUpgradesSettings],
	);
	const { singleTabs } = listContextValue;
	const singleTabId = singleTabs.length && singleTabs.length !== tabs.length ? (lastSingleId ?? singleTabs[0].id) : null;

	return (
		<TabActivationContext value={activate}>
			<Tabs.Root className="contents" value={value} onValueChange={next => activate(String(next))}>
				<SimTabsListContext value={listContextValue}>
					<SimActiveTabContext value={value}>
						<SimSideProvider side={sideOf(value)} singleTabId={singleTabId}>
							{children}
						</SimSideProvider>
					</SimActiveTabContext>
				</SimTabsListContext>
			</Tabs.Root>
		</TabActivationContext>
	);
};

/** Opens the tab, on the side, that was open when the caller mounted. */
export const useReturnToSimTab = () => {
	const activate = use(TabActivationContext);
	const list = use(SimTabsListContext);
	const activeId = useActiveSimTab();
	const side = useSimSide();
	const [start] = useState({ activeId, side });
	return useCallback(() => {
		if (!start.activeId || (start.activeId === activeId && start.side === side)) return;
		if (start.activeId === SETTINGS_TAB_ID && start.side === 'upgrades') list?.openUpgradesSettings();
		else activate(start.activeId);
	}, [activate, activeId, list, side, start]);
};

export interface SimTabsStripProps {
	placement?: TabNavProps['placement'];
	className?: string;
}

export const SimTabsStrip = ({ placement, className }: SimTabsStripProps) => {
	const list = use(SimTabsListContext);
	const side = useSimSide();
	const activeId = use(SimActiveTabContext);
	if (!list?.tabs.length) return null;
	const dock = placement === 'bottom';
	const strip = (
		<>
			{dock && <SimSideSwitch dock />}
			{side === 'upgrades' && (
				<BulkModeTabs
					settingsOpen={activeId === SETTINGS_TAB_ID}
					onOpenSettings={list.openUpgradesSettings}
					placement={placement}
					className={dock ? 'min-w-0 flex-1' : undefined}
				/>
			)}
			{side === 'single' && (
				<TabNav
					variant="sim"
					placement={placement}
					className={dock ? 'min-w-0 flex-1' : className}
					testId="sim-tabs"
					tabs={list.singleTabs.map(tab => ({ id: tab.id, label: tab.title, badge: tab.badge }))}
				/>
			)}
		</>
	);
	// The dock has a fixed height for one tab row, so the switch and the tabs share it.
	return dock ? <div className={clsx('flex items-stretch', className)}>{strip}</div> : strip;
};

export const SimTabsPanels = () => {
	const list = use(SimTabsListContext);
	if (!list?.tabs.length) return null;
	return (
		<>
			{list.tabs.map(tab => (
				// `keepMounted`: every pane is built once and three of them read the live document, so none may be unmounted.
				<Tabs.Panel
					key={tab.id}
					value={tab.id}
					keepMounted
					className="max-w-full grow pt-6 opacity-100 transition-opacity duration-150 ease-linear data-starting-style:opacity-0 max-lg:pt-4"
					data-testid="sim-tab-panel">
					{tab.children}
				</Tabs.Panel>
			))}
		</>
	);
};
