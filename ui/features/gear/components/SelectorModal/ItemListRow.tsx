import { addBulkItem, hasBulkItem, removeBulkItem } from '@features/bulk/model/gear/items';
import { type Faction, type ItemQuality, ItemSpec } from '@generated/proto/common';
import type { UIEnchant as Enchant, UIItem as Item } from '@generated/proto/ui';
import { useSimHost } from '@sim/context/SimHostContext';
import { useActionId } from '@sim/hooks/useActionId';
import { isIndividualSimHost } from '@sim/sim_host';
import { FakeLink } from '@ui-kit/FakeLink';
import { GameAnchor } from '@ui-kit/GameAnchor';
import { itemQualityClassName } from '@ui-kit/utils/css';
import clsx from 'clsx';
import { type ReactNode, useMemo } from 'react';
import { useStore } from 'zustand';

import { trackEvent } from '../../../../tracking/utils';
import { BEST_RANDOM_SUFFIX_INFO } from '../../item_notices';
import { isGemTab, tabHasLevel } from '../../model/item_sort';
import type { ItemData, ItemListType } from '../../types';
import { SelectorModalTabs } from '../../types';
import { ItemNoticeIcon } from '../GearPicker/ItemNoticeIcon';
import { NameDescriptionLabel } from '../ItemCell';
import { VersusChips } from '../VersusChips';
import { EpCell, type EpCellProps } from './EpCell';
import { ItemSource } from './ItemSource';
import { RowActions, type RowActionsProps } from './RowActions';

export interface ItemListRowViewProps extends RowActionsProps {
	name: ReactNode;
	quality: ItemQuality;
	nameDescription: string;
	iconUrl: string;
	href: string;
	/** The level column, the items tab's alone. A 0 leaves the cell empty. */
	ilvl?: number;
	active: boolean;
	onEquip: () => void;
	notice?: ReactNode;
	/** The chips for the kinds of target the item's effects name. */
	versus?: ReactNode;
	/** The source column. The items and enchants tabs have one. */
	source?: ReactNode;
	/** Omitted for a slot the list computes no EP for. */
	ep?: EpCellProps;
}

export const ItemListRowView = ({
	name,
	quality,
	nameDescription,
	iconUrl,
	href,
	ilvl,
	active,
	onEquip,
	notice,
	versus,
	source,
	ep,
	...actions
}: ItemListRowViewProps) => (
	<>
		{ilvl !== undefined && (
			// A narrow list shows the level on the icon instead.
			<div className="w-12 text-center max-md:hidden" data-testid="selector-modal-list-item-ilvl-container">
				{ilvl || null}
			</div>
		)}
		<div className="ui-selector-modal-list-label-cell" data-testid="selector-modal-list-label-cell" data-active={active ? '' : undefined}>
			<GameAnchor
				className="ui-selector-modal-list-item-link"
				testId="selector-modal-list-item-link"
				href={href || undefined}
				data-whtticon="false"
				onActivate={onEquip}>
				<img className="ui-selector-modal-list-item-icon" data-testid="selector-modal-list-item-icon" src={iconUrl || undefined} alt="" />
				{!!ilvl && <span className="ui-selector-modal-list-item-ilvl-badge ui-item-picker-ilvl">{ilvl}</span>}
				<span
					className={clsx('ui-selector-modal-list-item-name', itemQualityClassName(quality))}
					data-testid="selector-modal-list-item-name"
					data-quality={quality}>
					{name}
					{!!nameDescription && <NameDescriptionLabel className="ml-1" nameDescription={nameDescription} />}
				</span>
			</GameAnchor>
			<div className="ui-selector-modal-list-item-notice">{notice}</div>
			<div className="ui-selector-modal-list-item-versus *:flex-nowrap">{versus}</div>
			{/* The source column has no room on a narrow list, which shows the source under the name instead. */}
			{source !== undefined && (
				<div className="ui-selector-modal-list-item-source-inline" data-testid="selector-modal-list-item-source-inline">
					{source}
				</div>
			)}
		</div>
		{source !== undefined && (
			<div className="w-64 max-md:hidden" data-testid="selector-modal-list-item-source-container">
				{source}
			</div>
		)}
		{ep && <EpCell {...ep} />}
		<RowActions {...actions} />
		<FakeLink onActivate={onEquip} testId="selector-modal-list-item-row-link" />
	</>
);

export interface ItemListRowProps {
	itemData: ItemData<ItemListType, ReactNode>;
	label: SelectorModalTabs;
	active: boolean;
	ep?: EpCellProps;
	favourited: boolean;
	favouriteTooltipId: string;
	compareTooltipId: string;
	/** The character's side, whose quests and vendors the source column shows. */
	faction?: Faction;
	onEquip: () => void;
	onToggleFavourite: () => void;
}

export const ItemListRow = ({
	itemData,
	label,
	active,
	ep,
	favourited,
	favouriteTooltipId,
	compareTooltipId,
	faction,
	onEquip,
	onToggleFavourite,
}: ItemListRowProps) => {
	const host = useSimHost();
	const { iconUrl, href } = useActionId(itemData.actionId);
	const isItemsTab = label === SelectorModalTabs.Items;
	const isEnchantsTab = label === SelectorModalTabs.Enchants;
	const item = isItemsTab ? (itemData.item as unknown as Item) : undefined;
	const enchant = isEnchantsTab ? (itemData.item as unknown as Enchant) : undefined;
	const level = tabHasLevel(label) ? itemData.ilvl || (item?.ilvl ?? 0) : undefined;
	const sourceItem = item ?? (enchant && { id: enchant.itemId, sources: enchant.sources });
	const hasRandomSuffix = !!item?.randomSuffixOptions?.length;

	const batchPlayer = isIndividualSimHost(host) ? host.player : null;
	const batchSpec = useMemo(() => ItemSpec.create({ id: itemData.id }), [itemData.id]);
	// Read through zustand rather than `useStoreSubscribe`: the answer is keyed by a prop, and that
	// hook re-reads on a notification only, so a recycled row would keep the previous item's flag.
	const inBatch = useStore(host.sim.store, () => !!batchPlayer && hasBulkItem(batchPlayer, batchSpec));

	const toggleCompare = () => {
		const present = !!batchPlayer && hasBulkItem(batchPlayer, batchSpec);
		if (batchPlayer) (present ? removeBulkItem : addBulkItem)(batchPlayer, batchSpec);
		trackEvent({ action: 'click', category: 'batch', label: present ? 'remove-item' : 'add-item' });
	};

	return (
		<ItemListRowView
			name={itemData.name}
			quality={itemData.quality}
			nameDescription={itemData.nameDescription}
			iconUrl={iconUrl}
			href={href}
			ilvl={level}
			active={active}
			onEquip={onEquip}
			notice={
				<ItemNoticeIcon
					itemId={isItemsTab || isGemTab(label) ? itemData.id : undefined}
					enchantId={isEnchantsTab ? itemData.id : undefined}
					additionalInfo={hasRandomSuffix ? BEST_RANDOM_SUFFIX_INFO : undefined}
				/>
			}
			versus={item && <VersusChips item={item} />}
			source={sourceItem && <ItemSource item={sourceItem} sim={host.sim} faction={faction} />}
			ep={ep}
			favourited={favourited}
			favouriteTooltipId={favouriteTooltipId}
			onToggleFavourite={onToggleFavourite}
			compare={isItemsTab ? { inBatch, tooltipId: compareTooltipId, onToggle: toggleCompare } : undefined}
		/>
	);
};
