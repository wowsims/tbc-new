import { Class, ItemSlot } from '@generated/proto/common';
import type { UIEnchant as Enchant, UIGem as Gem, UIItem as Item } from '@generated/proto/ui';
import i18n from '@i18n/config';
import { SortDirection } from '@sim/constants/other';
import { useSimHost } from '@sim/context/SimHostContext';
import { useEncounterMobTypes } from '@sim/hooks/useEncounterStore';
import { usePlayerStore } from '@sim/hooks/usePlayerStore';
import { useSimStore } from '@sim/hooks/useSimStore';
import { useStoreSubscribe } from '@sim/hooks/useStoreSubscribe';
import { useUiStore } from '@sim/hooks/useUiStore';
import type { EquippedItem } from '@sim/proto/equipped_item';
import { getEligibleItemSlots } from '@sim/proto/items';
import { subscribeSimField } from '@sim/state/subscriptions';
import { BooleanPicker } from '@ui-kit/BooleanPicker';
import { Button } from '@ui-kit/Button';
import { ChoiceField } from '@ui-kit/ChoiceField';
import { SearchField } from '@ui-kit/TextField';
import { Tooltip } from '@ui-kit/Tooltip';
import { VirtualList } from '@ui-kit/VirtualList';
import clsx from 'clsx';
import type { ReactNode } from 'react';
import { useCallback, useId, useMemo, useRef, useState } from 'react';

import { useFiltersMenuPlayerProps } from '../../hooks/useFiltersMenuPlayerProps';
import { activeFilterCount, filtersMenuRows } from '../../model/active_filters';
import { applyFavourite, isItemFavourited } from '../../model/favourites';
import { getItemIdByItemType } from '../../model/item_ids';
import { matchesSearch } from '../../model/item_search';
import { defaultSortBy, isGemTab, ItemListSortBy, slotSortsByEP, sortItemIdxs } from '../../model/item_sort';
import { phaseOptions } from '../../model/phase_options';
import { type ItemDataFields, type ItemListType, SelectorModalTabs } from '../../types';
import { FiltersButton, FiltersMenu } from '../FiltersMenu';
import { ItemListHeaderRow } from './ItemListHeaderRow';
import { ItemListRow } from './ItemListRow';
import { removeButtonLabel, type SelectorTab } from './utils';

const ROW_HEIGHT = 56;
// A narrow list's gaps are tighter, to leave the name and the source under it what room there is.
const ROW_CLASS = clsx(
	'relative flex items-center gap-4 p-2 max-md:gap-2',
	'[&_[data-active]_.ui-selector-modal-list-item-icon]:outline-2 [&_[data-active]_.ui-selector-modal-list-item-icon]:outline-success',
);

type FilterFlag = 'oneHandedWeapons' | 'twoHandedWeapons' | 'showAllEnchants' | 'matchingGemsOnly';

export interface ItemListToggle {
	id: string;
	testId: string;
	label: string;
	value: boolean;
	onChange: (value: boolean) => void;
}

export interface ItemListToolbarViewProps {
	search: string;
	onSearchChange: (search: string) => void;
	/** The filters dialog. The filters button renders only beside one. */
	filtersMenu?: ReactNode;
	onOpenFilters?: () => void;
	/** How many filters narrow the list. Above zero, the filters button shows it. */
	activeFilters?: number;
	phase: number;
	onPhaseChange: (phase: number) => void;
	toggles: ReadonlyArray<ItemListToggle>;
	/** The remove button renders only beside one. */
	remove?: { label: string; onClick: () => void };
}

export const ItemListToolbarView = ({
	search,
	onSearchChange,
	filtersMenu,
	onOpenFilters,
	activeFilters = 0,
	phase,
	onPhaseChange,
	toggles,
	remove,
}: ItemListToolbarViewProps) => {
	return (
		// Below `lg` the search and the remove button share the first line, ordered ahead of a zero-height `::before` as wide
		// as the toolbar, which wraps the rest onto the next. Half the row gap on each side of it makes one gap.
		<div className="mb-(--modal-padding) flex items-center max-lg:flex-wrap max-lg:gap-y-1 max-lg:before:-order-1 max-lg:before:basis-full [&>*:not(:last-child)]:mr-2">
			<SearchField
				value={search}
				onChange={onSearchChange}
				placeholder={i18n.t('common.search')}
				inputClassName="max-w-48 max-lg:order-first max-lg:max-w-none max-lg:flex-1"
				inputTestId="selector-modal-search"
			/>
			{filtersMenu !== undefined && (
				<>
					<FiltersButton active={activeFilters} onClick={onOpenFilters} testId="selector-modal-filters-button" />
					{filtersMenu}
				</>
			)}
			<div className="min-w-44" data-testid="selector-modal-phase-selector">
				<ChoiceField ariaLabel={i18n.t('settings_tab.other.phase_selector.label')} options={phaseOptions()} value={phase} onChange={onPhaseChange} />
			</div>
			{toggles.map(toggle => (
				<BooleanPicker
					key={toggle.id}
					id={toggle.id}
					testId={toggle.testId}
					label={toggle.label}
					layout="inline"
					value={toggle.value}
					onChange={toggle.onChange}
				/>
			))}
			{remove && (
				<Button
					variant="danger"
					className="-mt-2 mr-4 -mb-2 ml-auto max-lg:order-first max-lg:my-0 max-lg:mr-0"
					data-testid="selector-modal-remove-button"
					onClick={remove.onClick}>
					{remove.label}
				</Button>
			)}
		</div>
	);
};

// Both panes stay mounted, so a toggle's id carries its tab.
const toggle = (tab: SelectorModalTabs, name: string, label: string, value: boolean, onChange: (value: boolean) => void): ItemListToggle => ({
	id: `show-${name}-selector-${tab.toLowerCase().replace(/\s+/g, '-')}`,
	testId: `selector-modal-show-${name}`,
	label,
	value,
	onChange,
});

export interface ItemListProps {
	tab: SelectorTab;
	slot: ItemSlot;
	// The slots the items tab lists. A row stays when it passes the filters in one of them it fits. The opened slot alone
	// when absent.
	itemSlots?: readonly ItemSlot[];
	equippedItem: EquippedItem | null;
}

export const ItemList = ({ tab, slot, itemSlots, equippedItem }: ItemListProps) => {
	const host = useSimHost();
	const player = host.player;
	const sim = player.sim;
	const { label, itemData, computeEP, equippedToItem, epComparable, onRemove, socketColor } = tab;

	const [search, setSearch] = useState('');
	const [sortBy, setSortBy] = useState(() => defaultSortBy(slot));
	const [sortDirection, setSortDirection] = useState(SortDirection.DESC);
	const listRef = useRef<HTMLDivElement>(null);
	const [filtersOpen, setFiltersOpen] = useState(false);
	const tooltipId = useId();

	const filters = useStoreSubscribe(subscribeSimField(sim, 'filters'), () => sim.getFilters());
	const filterTypes = useFiltersMenuPlayerProps(player);
	const phase = useSimStore('phase');
	const race = usePlayerStore('race');
	const faction = player.getFaction();
	const showEPValues = useUiStore('showEPValues');
	const mobTypes = useEncounterMobTypes();

	const isFavourited = useCallback((row: ItemDataFields<ItemListType>) => isItemFavourited(filters, label, row), [filters, label]);

	const itemsToDisplay = useMemo(() => {
		let idxs = itemData.map((_, index) => index);

		if (label === SelectorModalTabs.Items) {
			const itemAt = (index: number) => itemData[index].item as unknown as Item;
			if (itemSlots && itemSlots.length > 1) {
				const kept = new Set(
					itemSlots.flatMap(itemSlot =>
						player.filterItemData(
							idxs.filter(index => getEligibleItemSlots(itemAt(index)).includes(itemSlot)),
							itemAt,
							itemSlot,
						),
					),
				);
				idxs = idxs.filter(index => kept.has(index));
			} else {
				idxs = player.filterItemData(idxs, itemAt, slot);
			}
		} else if (label === SelectorModalTabs.Enchants) {
			idxs = player.filterEnchantData(idxs, index => itemData[index].item as unknown as Enchant, slot, equippedItem);
		} else if (isGemTab(label)) {
			idxs = player.filterGemData(idxs, index => itemData[index].item as unknown as Gem, slot, socketColor);
		}

		idxs = idxs.filter(index => itemData[index].phase <= phase && matchesSearch(search, itemData[index], npcId => sim.db.getNpc(npcId)?.name));
		return sortItemIdxs(idxs, itemData, { sortBy, sortDirection, computeEP, isFavourited });
		// `filters` is named here even though the body never reads it: the player's filter methods
		// reach `sim.getFilters()` internally, so a filter change has to rebuild this. Deleting it
		// leaves correctness resting on `isFavourited` happening to close over `filters` too. `race`
		// is named for the same reason: the faction filter follows it. So is `mobTypes`, which `computeEP`
		// reads off the encounter.
		// oxlint-disable-next-line react-hooks/exhaustive-deps
	}, [
		itemData,
		player,
		sim,
		slot,
		itemSlots,
		equippedItem,
		label,
		socketColor,
		phase,
		search,
		sortBy,
		sortDirection,
		computeEP,
		isFavourited,
		filters,
		race,
		mobTypes,
	]);

	const showEPOptions = slotSortsByEP(slot);
	const equipped = equippedToItem(equippedItem);
	const equippedId = getItemIdByItemType(label, equipped);
	const comparableEP = (item: ItemListType) => epComparable?.(item) ?? true;
	const equippedEP = showEPOptions && equipped !== null && equipped !== undefined && comparableEP(equipped) ? computeEP(equipped) : null;

	const sort = (next: ItemListSortBy) => {
		setSortDirection(current => (sortBy === next ? 1 - current : SortDirection.DESC));
		setSortBy(next);
	};

	const toggleFavourite = (row: ItemDataFields<ItemListType>) => {
		const next = sim.getFilters();
		if (!applyFavourite(next, label, row, !isFavourited(row))) return;
		sim.setFilters(next);
	};

	const setFilterFlag = (field: FilterFlag) => (value: boolean) => {
		const next = sim.getFilters();
		next[field] = value;
		sim.setFilters(next);
	};

	const showWeaponOptions =
		label === SelectorModalTabs.Items &&
		(slot === ItemSlot.ItemSlotMainHand || (slot === ItemSlot.ItemSlotOffHand && player.getClass() === Class.ClassWarrior));

	const toggles = [
		showWeaponOptions &&
			toggle(label, '1h-weapons', i18n.t('settings_tab.other.show_1h_weapons.label'), filters.oneHandedWeapons, setFilterFlag('oneHandedWeapons')),
		showWeaponOptions &&
			toggle(label, '2h-weapons', i18n.t('settings_tab.other.show_2h_weapons.label'), filters.twoHandedWeapons, setFilterFlag('twoHandedWeapons')),
		label === SelectorModalTabs.Enchants &&
			toggle(label, 'all-enchants', i18n.t('settings_tab.other.show_all_enchants.label'), filters.showAllEnchants, setFilterFlag('showAllEnchants')),
		isGemTab(label) &&
			toggle(label, 'matching-gems', i18n.t('settings_tab.other.show_matching_gems.label'), filters.matchingGemsOnly, setFilterFlag('matchingGemsOnly')),
		showEPOptions && toggle(label, 'ep-values', i18n.t('settings_tab.other.show_ep_values.label'), showEPValues, value => sim.setShowEPValues(value)),
	].filter((entry): entry is ItemListToggle => !!entry);

	return (
		<>
			<ItemListToolbarView
				search={search}
				onSearchChange={setSearch}
				filtersMenu={label === SelectorModalTabs.Items ? <FiltersMenu slot={slot} open={filtersOpen} onOpenChange={setFiltersOpen} /> : undefined}
				onOpenFilters={() => setFiltersOpen(true)}
				activeFilters={activeFilterCount(filters, filtersMenuRows(slot), { ...filterTypes, raidZones: sim.db.getRaidDropZones() })}
				phase={phase}
				onPhaseChange={next => sim.setPhase(next)}
				toggles={toggles}
				remove={onRemove && { label: removeButtonLabel(label, key => i18n.t(key)), onClick: onRemove }}
			/>
			<ItemListHeaderRow
				label={label}
				ep={showEPOptions ? { showValues: showEPValues, tooltipId: `${tooltipId}-ep` } : undefined}
				sortBy={sortBy}
				sortDirection={sortDirection}
				onSort={sort}
			/>
			<div
				ref={listRef}
				className="mb-0 h-[65dvh] w-full overflow-x-hidden overflow-y-scroll p-0"
				data-testid="selector-modal-list"
				data-hide-ep={!showEPValues ? '' : undefined}
				tabIndex={0}>
				<VirtualList
					count={itemsToDisplay.length}
					rowHeight={ROW_HEIGHT}
					getScrollElement={() => listRef.current}
					striped
					rowClassName={() => ROW_CLASS}
					renderRow={index => {
						const row = itemData[itemsToDisplay[index]];
						return (
							<ItemListRow
								itemData={row}
								label={label}
								active={row.id === equippedId}
								ep={showEPOptions ? { ep: computeEP(row.item), equippedEP: comparableEP(row.item) ? equippedEP : null } : undefined}
								favourited={isFavourited(row)}
								favouriteTooltipId={`${tooltipId}-favourite`}
								compareTooltipId={`${tooltipId}-compare`}
								faction={faction}
								onEquip={() => row.onEquip(row.item)}
								onToggleFavourite={() => toggleFavourite(row)}
							/>
						);
					}}
				/>
			</div>
			{showEPOptions && <Tooltip id={`${tooltipId}-ep`} content={i18n.t('gear_tab.gear_picker.ep_tooltip')} />}
			<Tooltip
				id={`${tooltipId}-favourite`}
				render={({ activeAnchor }) =>
					(activeAnchor as HTMLElement | null)?.dataset.favourited === 'true'
						? i18n.t('gear_tab.gear_picker.row_actions.remove_favorite')
						: i18n.t('gear_tab.gear_picker.row_actions.add_favorite')
				}
			/>
			<Tooltip
				id={`${tooltipId}-compare`}
				render={({ activeAnchor }) =>
					(activeAnchor as HTMLElement | null)?.dataset.inBatch === 'true'
						? i18n.t('gear_tab.gear_picker.row_actions.remove_from_batch')
						: i18n.t('gear_tab.gear_picker.row_actions.add_to_batch')
				}
			/>
		</>
	);
};
