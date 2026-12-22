import type { ItemSlot } from '@generated/proto/common';
import { translateProtoStatName, translateSlotName } from '@i18n/localization';
import { useActionId } from '@sim/hooks/useActionId';
import type { EquippedItem } from '@sim/proto/equipped_item';
import type { TooltipAttributes } from '@sim/proto/tooltips';
import { GameAnchor } from '@ui-kit/GameAnchor';
import { ItemCell, type ItemCellProps } from '@ui-kit/ItemCell';
import { itemQualityClassName } from '@ui-kit/utils/css';
import type { ClassValue } from 'clsx';
import clsx from 'clsx';
import type { ReactNode } from 'react';
import { useMemo } from 'react';

import { useEquippedItemTooltip } from '../../hooks/useEquippedItemTooltip';
import { MISSING_RANDOM_SUFFIX_WARNING } from '../../item_notices';
import { SelectorModalTabs } from '../../types';
import { EnchantLabel } from '../GearPicker/EnchantLabel';
import { ItemNoticeIcon } from '../GearPicker/ItemNoticeIcon';
import { EquippedItemIcon } from './EquippedItemIcon';
import { GemSocket } from './GemSocket';
import { NameDescriptionLabel } from './NameDescriptionLabel';

export interface ItemDetailCellViewProps extends Pick<ItemCellProps, 'border' | 'padding'> {
	/** Drives the empty-state icon and the empty-state name. */
	slot: ItemSlot;
	item: EquippedItem | null;
	iconUrl: string;
	href: string;
	/** The equipped item's tooltip, on the icon and the name. */
	tooltip?: TooltipAttributes;
	/** The item's `GemSocket`s, laid over the icon's lower edge. */
	sockets?: ReactNode;
	/** Where the name and labels sit against the icon, where `end` is the gear picker's right column. */
	align?: 'start' | 'end';
	className?: ClassValue;
	/** Omitted for a cell nothing can be picked from — the batch results are read-only. */
	onOpen?: (tab: SelectorModalTabs) => void;
	/** Rendered beside the name. */
	notice?: ReactNode;
	/** Rendered beside the enchant. */
	enchantNotice?: ReactNode;
	action?: ReactNode;
	/** Anchors the enchant label at a tooltip — the gear picker's quick-swap popover. */
	enchantTooltipId?: string;
	/** Rendered after the enchant label. */
	extraLabels?: ReactNode;
	testId?: string;
}

/**
 * One equipped item as the gear vocabulary renders it: icon, item level, sockets, name and enchant,
 * with the empty state for a slot that holds nothing.
 */
export const ItemDetailCellView = ({
	slot,
	item,
	iconUrl,
	href,
	tooltip,
	sockets,
	align = 'start',
	border,
	padding,
	className,
	onOpen,
	notice,
	enchantNotice,
	action,
	enchantTooltipId,
	extraLabels,
	testId,
}: ItemDetailCellViewProps) => (
	<ItemCell
		align={align}
		border={border}
		padding={padding}
		className={className}
		testId={testId}
		icon={
			<EquippedItemIcon
				slot={slot}
				item={item}
				iconUrl={iconUrl}
				href={href}
				tooltip={tooltip}
				sockets={sockets}
				onOpen={onOpen && (() => onOpen(SelectorModalTabs.Items))}
			/>
		}
		name={
			<>
				<GameAnchor
					className={clsx('ui-item-picker-name-container', itemQualityClassName(item?.item.quality))}
					testId="item-picker-name-container"
					href={href || undefined}
					onActivate={onOpen && (() => onOpen(SelectorModalTabs.Items))}
					data-whtticon={item ? 'false' : undefined}
					{...tooltip}>
					{item ? (
						<>
							<span className="ui-item-picker-name tracking-normal" data-testid="item-picker-name">
								{item.item.name}
								{!!item.randomSuffix && ` ${translateProtoStatName(item.randomSuffix.name)}`}
							</span>
							{!!item.item.nameDescription && <NameDescriptionLabel nameDescription={item.item.nameDescription} className="tracking-normal" />}
						</>
					) : (
						translateSlotName(slot)
					)}
				</GameAnchor>
				{notice}
			</>
		}
		labels={
			<>
				<div className="flex items-center gap-1" data-testid="item-picker-enchant-row">
					<EnchantLabel
						className="ui-item-picker-label-muted tracking-normal"
						testId="item-picker-enchant"
						enchant={item?.enchant}
						onActivate={onOpen && (() => onOpen(SelectorModalTabs.Enchants))}
						tooltipId={enchantTooltipId}
					/>
					{enchantNotice}
				</div>
				{extraLabels}
			</>
		}
		action={action}
	/>
);

export interface ItemDetailCellProps extends Omit<ItemDetailCellViewProps, 'iconUrl' | 'href' | 'tooltip' | 'sockets' | 'notice' | 'enchantNotice'> {
	/** Anchors each socket at a tooltip, by socket index — the gear picker's quick-swap popovers. */
	socketTooltipId?: (gemIdx: number) => string;
}

/** Resolves the equipped item's icon, link, tooltip, sockets and notices for `ItemDetailCellView`. */
export const ItemDetailCell = ({ socketTooltipId, ...props }: ItemDetailCellProps) => {
	const { item, onOpen } = props;

	const actionId = useMemo(() => item?.asActionId(), [item]);
	const { iconUrl, href } = useActionId(actionId);
	const tooltip = useEquippedItemTooltip(item);

	return (
		<ItemDetailCellView
			{...props}
			iconUrl={iconUrl}
			href={href}
			tooltip={tooltip}
			sockets={
				item
					?.allSocketColors()
					.map((socketColor, gemIdx) => (
						<GemSocket
							key={gemIdx}
							socketColor={socketColor}
							gem={item.gems[gemIdx] ?? null}
							onActivate={onOpen && (() => onOpen(`Gem${gemIdx + 1}` as SelectorModalTabs))}
							data-tooltip-id={socketTooltipId?.(gemIdx)}
						/>
					)) ?? []
			}
			notice={
				!!item && (
					<ItemNoticeIcon
						itemId={item.item.id}
						additionalNotice={item.hasRandomSuffixOptions() && !item.randomSuffix ? MISSING_RANDOM_SUFFIX_WARNING : undefined}
					/>
				)
			}
			enchantNotice={!!item?.enchant && <ItemNoticeIcon enchantId={item.enchant.effectId} />}
		/>
	);
};
