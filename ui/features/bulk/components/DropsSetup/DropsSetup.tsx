import { useFiltersMenu } from '@features/gear/hooks/useFiltersMenu';
import { Profession } from '@generated/proto/common';
import i18n from '@i18n/config';
import { LOCAL_STORAGE_PREFIX } from '@sim/constants/other';
import { usePlayer } from '@sim/context/SimHostContext';
import { usePlayerStore } from '@sim/hooks/usePlayerStore';
import { bulkState } from '@sim/settings/bulk_settings';
import { useTypedLocalStorage } from '@ui-kit/hooks/useTypedLocalStorage';
import { InlineToast } from '@ui-kit/Toast';
import { type ReactNode, type RefObject, useEffect, useMemo, useRef, useState } from 'react';

import { trackPageView } from '../../../../tracking/utils';
import { useDropsSetup } from '../../context/DropsSetupContext';
import { useBulkState } from '../../hooks/useBulkState';
import { dropsDefaultFilters, dropsHiddenIds } from '../../model/drops/filters';
import { dropsSelectableIds, dropsSelectedCount } from '../../model/drops/items';
import { DROPS_RAIL_ALL, type DropsGrouping, dropsSlotRailKey } from '../../model/drops/rail';
import { setDropsFilters, setDropsItemsSelected, setDropsSources } from '../../model/drops/settings';
import { dropsQuickPicks, dropsSelectionAfter, type DropsSourceNode } from '../../model/drops/sources';
import { DropsItemsCardView } from '../DropsItemsCard';
import { DropsItemsDialogView } from '../DropsItemsDialog';
import { DropsSourcesView } from '../DropsSources';
import { DropsSourcesDialogView } from '../DropsSourcesDialog';

const t = (key: string) => i18n.t(`bulk_tab.drops.setup.${key}`);

const MISSING_ITEMS_NOTE_KEY = `${LOCAL_STORAGE_PREFIX}_notice-drops-missing-items.v1`;
const parseSeen = (value: unknown): boolean | undefined => (value === true ? true : undefined);

export interface DropsSetupViewProps {
	sources: ReactNode;
	items: ReactNode;
	// Absent once the note is closed.
	onMissingItemsNoteClose?: () => void;
}

export const DropsSetupView = ({ sources, items, onMissingItemsNoteClose }: DropsSetupViewProps) => (
	<div className="grid gap-6">
		{onMissingItemsNoteClose && (
			<InlineToast
				variant="warning"
				testId="drops-missing-items-note"
				title={t('missing_items_title')}
				body={t('missing_items_note')}
				onClose={onMissingItemsNoteClose}
			/>
		)}
		<div className="grid grid-cols-1 gap-8 md:grid-cols-2 md:items-start">
			<div className="grid content-start gap-4">{sources}</div>
			<div className="grid content-start gap-4">{items}</div>
		</div>
	</div>
);

// Which dialog is open, the source the sources dialog opens on, the entry the items dialog opens on and its grouping
// are the pane's own state. The items dialog keeps its search and its rail's open entry. The settings keep the sources,
// the excluded ids and the filters.
export const DropsSetup = () => {
	const player = usePlayer();
	const playerClass = player.getPlayerClass();
	const { tree, selectedKeys, list, names } = useDropsSetup();
	const stored = useBulkState(slice => slice.dropsFilters);
	const filters = useMemo(() => stored ?? dropsDefaultFilters(playerClass), [stored, playerClass]);
	const items = useMemo(() => list.items.map(entry => entry.item), [list]);
	// One list holds both hands' weapons, so the menu shows one speed pair, which bounds every weapon but an off-hand-only one.
	// The dialog shows no raids row, so it lists no raid zones.
	const filtersMenu = { ...useFiltersMenu({ filters, setFilters: next => setDropsFilters(player, next), items }), canDualWield: false, raidZones: [] };
	const profession1 = usePlayerStore('profession1');
	const profession2 = usePlayerStore('profession2');
	const professions = useMemo(() => [profession1, profession2].filter(profession => profession !== Profession.ProfessionUnknown), [profession1, profession2]);
	const quickPicks = useMemo(() => dropsQuickPicks(tree, professions), [tree, professions]);
	const [grouping, setGrouping] = useState<DropsGrouping>('slot');
	const hidden = useMemo(() => dropsHiddenIds(list, filters), [list, filters]);
	const wornItemIds = useMemo(() => new Set(list.items.filter(entry => entry.worn).map(entry => entry.item.id)), [list]);
	const [choose, setChoose] = useState<{ open: boolean; target: string | null; showHidden?: boolean }>({ open: false, target: null });
	const [browse, setBrowse] = useState<{ open: boolean; target: string | null }>({ open: false, target: null });
	useEffect(() => {
		if (browse.open) trackPageView(t('sources_title'), 'bulk-tab/drops/sources');
	}, [browse.open]);
	useEffect(() => {
		if (choose.open) trackPageView(t('items_title'), 'bulk-tab/drops/items');
	}, [choose.open]);
	const searchRef = useRef<HTMLInputElement>(null);
	const browseOpener = useRef<Element | null>(null);
	// A chip that opened the source list leaves the page when the dialog deselects its zone or fills its category. Focus
	// then goes to the search at the close.
	const browseReturn = useMemo<RefObject<HTMLElement | null>>(
		() => ({
			get current() {
				return browseOpener.current?.isConnected === false ? searchRef.current : null;
			},
		}),
		[],
	);
	const onNodeSelectedChange = (node: DropsSourceNode, selected: boolean) =>
		setDropsSources(player, dropsSelectionAfter(bulkState(player).dropsSources, node, selected));
	const [noteSeen, setNoteSeen] = useTypedLocalStorage<boolean>(MISSING_ITEMS_NOTE_KEY, parseSeen);

	return (
		<DropsSetupView
			onMissingItemsNoteClose={noteSeen ? undefined : () => setNoteSeen(true)}
			sources={
				<>
					<DropsSourcesView
						tree={tree}
						selectedKeys={selectedKeys}
						onNodeSelectedChange={onNodeSelectedChange}
						quickPicks={quickPicks}
						onQuickPick={pick =>
							setDropsSources(player, pick === 'clear' ? [] : dropsSelectionAfter(bulkState(player).dropsSources, { leafKeys: pick.keys }, true))
						}
						onBrowse={node => {
							browseOpener.current = document.activeElement;
							setBrowse({ open: true, target: node?.key ?? null });
						}}
						items={dropsSelectedCount(list.items).total}
						searchRef={searchRef}
					/>
					<DropsSourcesDialogView
						open={browse.open}
						onOpenChange={open => setBrowse({ open, target: null })}
						target={browse.target}
						finalFocus={browseReturn}
						tree={tree}
						selectedKeys={selectedKeys}
						onNodeSelectedChange={onNodeSelectedChange}
						wornItemIds={wornItemIds}
					/>
				</>
			}
			items={
				<>
					<DropsItemsCardView
						list={list}
						hidden={hidden}
						onChoose={slot => {
							if (slot !== undefined) setGrouping('slot');
							setChoose({ open: true, target: slot === undefined ? null : dropsSlotRailKey(slot) });
						}}
						onShowHidden={() => setChoose({ open: true, target: DROPS_RAIL_ALL, showHidden: true })}
						onClear={() => setDropsItemsSelected(player, dropsSelectableIds(list.items), false)}
					/>
					<DropsItemsDialogView
						open={choose.open}
						onOpenChange={open => setChoose({ open, target: null })}
						target={choose.target}
						showHidden={choose.showHidden}
						list={list}
						grouping={grouping}
						onGroupingChange={setGrouping}
						tree={tree}
						names={names}
						hidden={hidden}
						filtersMenu={filtersMenu}
						onItemsSelectedChange={(ids, selected) => setDropsItemsSelected(player, ids, selected)}
					/>
				</>
			}
		/>
	);
};
