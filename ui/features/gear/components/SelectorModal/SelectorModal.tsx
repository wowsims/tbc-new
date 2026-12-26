import { Dialog as BaseDialog } from '@base-ui/react/dialog';
import { Tabs } from '@base-ui/react/tabs';
import type { ItemSlot } from '@generated/proto/common';
import i18n from '@i18n/config';
import { translateSlotName } from '@i18n/localization';
import { useSimHost } from '@sim/context/SimHostContext';
import { usePlayerStore } from '@sim/hooks/usePlayerStore';
import { sanitizeId } from '@sim/utils/format';
import { Dialog } from '@ui-kit/Dialog';
import { HelpText } from '@ui-kit/FormControl';
import { Notice } from '@ui-kit/Notice';
import { TabNav } from '@ui-kit/TabNav';
import clsx from 'clsx';
import { type KeyboardEvent, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { SelectorModalState } from '../../hooks/useSelectorModal';
import { ALL_ITEM_SLOTS, createGearData } from '../../model/gear_data';
import { railStep } from '../../model/rail';
import { resolveSelectedTab } from '../../model/tab_eligibility';
import { getTranslatedTabLabel, SelectorModalTabs } from '../../types';
import { ItemList } from './ItemList';
import { SlotRail } from './SlotRail';
import { TabGemIcon } from './TabGemIcon';
import { buildSelectorTabs, eligibilityFor } from './utils';

const DEFAULT_MODAL_ID = 'gear-picker-selector-modal';

export interface SelectorModalViewTab {
	label: SelectorModalTabs;
	/** Drawn in place of the tab's name, which a gem tab does with its socket. */
	icon?: ReactNode;
	pane: ReactNode;
}

export interface SelectorModalViewProps {
	/** Prefixes the pane and tab ids. */
	id: string;
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onKeyDown?: (event: KeyboardEvent<HTMLDivElement>) => void;
	rail?: ReactNode;
	title: string;
	tabs: ReadonlyArray<SelectorModalViewTab>;
	activeTab: SelectorModalTabs | null;
	onSelectTab: (tab: SelectorModalTabs) => void;
	/** Keys the panes, so each request mounts fresh ones. No panes render without one. */
	sequence?: number;
}

export const SelectorModalView = ({ id, open, onOpenChange, onKeyDown, rail, title, tabs, activeTab, onSelectTab, sequence }: SelectorModalViewProps) => {
	const paneId = (label: SelectorModalTabs) => sanitizeId(`${id}-${label}`);
	const tabId = (label: SelectorModalTabs) => `${paneId(label)}-tab`;
	// The dialog would focus the rail's first slot, whose tooltip then opens over the title.
	const titleRef = useRef<HTMLHeadingElement>(null);

	return (
		// `Tabs.Root` has to be a React ancestor of both the strip and the panes, and the dialog takes
		// them as two separate props. `display: contents` keeps the element it renders out of the layout.
		<Tabs.Root className="contents" data-testid="selector-modal-tabs-root" value={activeTab} onValueChange={next => onSelectTab(next as SelectorModalTabs)}>
			<Dialog
				open={open}
				onOpenChange={onOpenChange}
				testId="selector-modal"
				size="xl"
				maxWidthClassName="max-w-selector-modal-w"
				headerFlush
				initialFocus={titleRef}
				onKeyDown={onKeyDown}
				headerChildren={
					<>
						{rail}
						<div className="flex flex-col">
							<BaseDialog.Title ref={titleRef} render={<h6 />} tabIndex={-1} className="mb-0 outline-none" data-testid="selector-modal-title">
								{title}
							</BaseDialog.Title>
							<TabNav
								bordered={false}
								testId="selector-modal-tabs"
								tabs={tabs.map(tab => ({
									id: tab.label,
									label: tab.icon ? (
										<>
											{tab.icon}
											<span className="sr-only">{getTranslatedTabLabel(tab.label)}</span>
										</>
									) : (
										getTranslatedTabLabel(tab.label)
									),
									tabId: tabId(tab.label),
									ariaControls: paneId(tab.label),
									dataLabel: tab.label,
									buttonClassName:
										tab.icon === undefined
											? undefined
											: '-mr-2 ml-2 flex items-center p-0 px-2 py-2 opacity-70 transition-opacity duration-150 ease-in-out hover:opacity-100 data-active:opacity-100',
								}))}
							/>
						</div>
					</>
				}>
				<div className="flex flex-col">
					{sequence !== undefined &&
						tabs.map(tab => (
							// `active` comes from the selection, not from the panel's transition status: a panel reopened
							// while it is still fading out reports `ending` for one frame after it is open again.
							<Tabs.Panel
								key={`${sequence}-${tab.label}`}
								value={tab.label}
								id={paneId(tab.label)}
								keepMounted
								className={clsx('p-0 fade-in-out', tab.label !== activeTab && 'opacity-0')}
								data-testid="selector-modal-tab-pane"
								data-active={tab.label === activeTab ? '' : undefined}>
								{tab.pane}
							</Tabs.Panel>
						))}
				</div>
				<HelpText as="div">
					<Notice level="warning" testId="selector-modal-missing-gear">
						{i18n.t('gear_tab.gear_picker.missing_gear_message.title')}
						<br />
						{i18n.t('gear_tab.gear_picker.missing_gear_message.description')}
					</Notice>
				</HelpText>
			</Dialog>
		</Tabs.Root>
	);
};

export interface SelectorModalProps {
	state: SelectorModalState;
	/** Prefixes the pane and tab ids, so two instances on one page can be told apart. */
	id?: string;
	/** The rail opens each slot with the *equipped* item, so an instance editing anything else omits it. */
	rail?: boolean;
}

export const SelectorModal = ({ state, id = DEFAULT_MODAL_ID, rail = true }: SelectorModalProps) => {
	const host = useSimHost();
	const player = host.player;

	const { open, request } = state;
	const [selected, setSelected] = useState<{ sequence: number; tab: SelectorModalTabs } | null>(null);

	const gear = usePlayerStore('gear');

	const slot = request?.slot ?? null;
	const gearData = request?.gearData ?? null;
	// Keyed on the slot's stored item, not on the whole gear: `Gear` copies the untouched slots' refs
	// forward, so a change anywhere else leaves this one alone and the tab data is not rebuilt.
	const storedItem = slot !== null ? gear.getEquippedItem(slot) : null;
	// A gear source that is not the player's own (the batch's item pickers) has nothing in `gear`
	// to key on, so its own notification is what says the item moved. An effect rather than
	// `useStoreSubscribe`, which marks its snapshot stale as it subscribes and would rebuild every
	// tab's data a second time on each open.
	const [externalRevision, setExternalRevision] = useState(0);
	useEffect(() => {
		if (!open || !gearData) return;
		return gearData.subscribe(() => setExternalRevision(revision => revision + 1));
	}, [open, gearData]);
	// eslint-disable-next-line react-hooks/exhaustive-deps
	const equippedItem = useMemo(() => gearData?.getEquippedItem() ?? null, [gearData, storedItem, externalRevision]);

	const tabs = useMemo(
		() => (gearData && slot !== null ? buildSelectorTabs({ player, slot, gearData, equippedItem }) : []),
		[player, slot, gearData, equippedItem],
	);
	const eligibility = useMemo(() => (slot !== null ? eligibilityFor({ player, slot, equippedItem }) : null), [player, slot, equippedItem]);

	// The requested tab is resolved once per request. A tab the user picks afterwards is taken as-is.
	// Falling back to the first tab avoids showing an empty body when the tab you were on no longer exists.
	const requestedTab = request && eligibility ? resolveSelectedTab(request.tab, eligibility) : SelectorModalTabs.Items;
	const currentTab = selected && request && selected.sequence === request.sequence ? selected.tab : requestedTab;
	const activeTab = tabs.find(tab => tab.label === currentTab) ?? tabs[0] ?? null;

	const openSlot = useCallback(
		(next: ItemSlot) => {
			if (next === slot) return;
			state.openTab(next, activeTab?.label ?? currentTab, createGearData(player, next));
		},
		[state, player, slot, activeTab, currentTab],
	);

	// Up and down step the rail's own indices rather than the ItemSlot enum, so a rail with gaps in
	// it would still move. On the popup, through `Dialog`'s own prop: Base UI stops keydown
	// propagation there, so a listener anywhere above it never sees the arrow keys.
	const onRailKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
		// `open` too: Base UI keeps the popup mounted through its closing transition.
		if (!rail || !open || slot === null) return;
		const next = railStep(ALL_ITEM_SLOTS, slot, event.key);
		if (next === null) return;
		event.preventDefault();
		openSlot(next);
	};

	return (
		<SelectorModalView
			id={id}
			open={open}
			onOpenChange={state.setOpen}
			onKeyDown={onRailKeyDown}
			rail={rail && <SlotRail gear={gear} currentSlot={slot} onOpen={openSlot} />}
			title={slot !== null ? (gearData?.itemSlots ?? [slot]).map(translateSlotName).join(' / ') : ''}
			tabs={tabs.map(tab => ({
				label: tab.label,
				icon: tab.socketIdx === undefined ? undefined : <TabGemIcon socketColor={tab.socketColor} gem={equippedItem?.gems[tab.socketIdx] ?? null} />,
				pane: slot !== null && <ItemList tab={tab} slot={slot} itemSlots={gearData?.itemSlots} equippedItem={equippedItem} />,
			}))}
			activeTab={activeTab?.label ?? null}
			onSelectTab={next => request && setSelected({ sequence: request.sequence, tab: next })}
			sequence={request?.sequence}
		/>
	);
};
