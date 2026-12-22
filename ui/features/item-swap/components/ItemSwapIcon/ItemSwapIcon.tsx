import { EquippedItemIcon, GemSocket } from '@features/gear/components/ItemCell';
import { useEquippedItemTooltip } from '@features/gear/hooks/useEquippedItemTooltip';
import { useOpenSelectorModal } from '@features/gear/hooks/useSelectorModal';
import { SelectorModalTabs } from '@features/gear/types';
import type { ItemSlot } from '@generated/proto/common';
import { translateSlotName } from '@i18n/localization';
import { useSimHost } from '@sim/context/SimHostContext';
import { useActionId } from '@sim/hooks/useActionId';
import { usePlayerStore } from '@sim/hooks/usePlayerStore';
import type { EquippedItem } from '@sim/proto/equipped_item';
import type { TooltipAttributes } from '@sim/proto/tooltips';
import { useMemo } from 'react';

import { createItemSwapGearData } from '../../model/gear_data';

export interface ItemSwapIconViewProps {
	slot: ItemSlot;
	/** The swap item in the slot, or `null` to draw the slot's empty art. */
	item: EquippedItem | null;
	iconUrl: string;
	name: string;
	href: string;
	/** The swap item's tooltip, on the icon. */
	tooltip?: TooltipAttributes;
	onOpen: () => void;
}

export const ItemSwapIconView = ({ slot, item, iconUrl, name, href, tooltip, onOpen }: ItemSwapIconViewProps) => (
	<EquippedItemIcon
		slot={slot}
		item={item}
		iconUrl={iconUrl}
		href={href}
		tooltip={tooltip}
		onOpen={onOpen}
		sockets={item?.allSocketColors().map((socketColor, gemIdx) => (
			<GemSocket
				key={gemIdx}
				socketColor={socketColor}
				gem={item.gems[gemIdx] ?? null}
				className="focus-visible:outline focus-visible:outline-1 focus-visible:outline-offset-1 focus-visible:outline-link"
			/>
		))}
		label={name || translateSlotName(slot) || undefined}
		className="focus-visible:outline focus-visible:outline-1 focus-visible:outline-offset-1 focus-visible:outline-link"
	/>
);

export interface ItemSwapIconProps {
	slot: ItemSlot;
}

export const ItemSwapIcon = ({ slot }: ItemSwapIconProps) => {
	const host = useSimHost();
	const openSelectorModal = useOpenSelectorModal();
	const player = host.player;

	const item = usePlayerStore('itemSwapGear').getEquippedItem(slot);

	const actionId = useMemo(() => item?.asActionId(), [item]);
	const { iconUrl, name, href } = useActionId(actionId);

	const tooltip = useEquippedItemTooltip(item);

	return (
		<ItemSwapIconView
			slot={slot}
			item={item}
			iconUrl={iconUrl}
			name={name}
			href={href}
			tooltip={tooltip}
			onOpen={() => openSelectorModal(slot, SelectorModalTabs.Items, createItemSwapGearData(player, slot))}
		/>
	);
};
