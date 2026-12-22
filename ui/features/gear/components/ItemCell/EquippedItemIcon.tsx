import type { ItemSlot } from '@generated/proto/common';
import type { EquippedItem } from '@sim/proto/equipped_item';
import type { TooltipAttributes } from '@sim/proto/tooltips';
import { GameIcon } from '@ui-kit/GameIcon';
import { ItemCellIcon } from '@ui-kit/ItemCell';
import type { ClassValue } from 'clsx';
import clsx from 'clsx';
import type { ReactNode } from 'react';

import { getEmptySlotIconUrl } from '../../model/empty_slot_icons';

export interface EquippedItemIconProps {
	/** Drives the empty-state icon. */
	slot: ItemSlot;
	item: EquippedItem | null;
	iconUrl: string;
	href: string;
	tooltip?: TooltipAttributes;
	/** The item's `GemSocket`s, laid over the icon's lower edge. */
	sockets?: ReactNode;
	onOpen?: () => void;
	/** Names an icon drawn without the item's name beside it. */
	label?: string;
	/** On the link, such as a focus ring outside the gear picker. */
	className?: ClassValue;
}

/** One equipped item's framed icon with its item level and sockets, or the slot's empty art when it holds nothing. */
export const EquippedItemIcon = ({ slot, item, iconUrl, href, tooltip, sockets, onOpen, label, className }: EquippedItemIconProps) => (
	<ItemCellIcon ilvl={item ? item.ilvl.toString() : null}>
		<GameIcon
			className={clsx('ui-item-picker-icon', className)}
			testId="item-picker-icon"
			label={label}
			href={href || undefined}
			onActivate={onOpen}
			iconUrl={(item && iconUrl) || getEmptySlotIconUrl(slot)}
			tooltip={{ 'data-whtticon': item ? 'false' : undefined, ...tooltip }}
		/>
		{sockets && (
			<div className="ui-item-picker-sockets-container" data-testid="item-picker-sockets-container">
				{sockets}
			</div>
		)}
	</ItemCellIcon>
);
