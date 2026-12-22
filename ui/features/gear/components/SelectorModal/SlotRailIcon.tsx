import type { ItemSlot } from '@generated/proto/common';
import { translateSlotName } from '@i18n/localization';
import type { EquippedItem } from '@sim/proto/equipped_item';
import { useActionId } from '@ui-kit/hooks/useActionId';
import { useMemo } from 'react';

import { useEquippedItemTooltip } from '../../hooks/useEquippedItemTooltip';
import { getEmptySlotIconUrl } from '../../model/empty_slot_icons';
import { ItemCellAnchor } from '../ItemCell';

export interface SlotRailIconProps {
	slot: ItemSlot;
	item: EquippedItem | null;
	active: boolean;
	tooltipId: string;
	onOpen: () => void;
}

export const SlotRailIcon = ({ slot, item, active, tooltipId, onOpen }: SlotRailIconProps) => {
	const actionId = useMemo(() => item?.asActionId(), [item]);
	const { iconUrl, href } = useActionId(actionId);

	const wowheadProps = useEquippedItemTooltip(item);

	return (
		<div className="ui-slot-rail-icon-wrapper" data-testid="item-picker-icon-wrapper" data-active={active ? '' : undefined} data-slot={slot}>
			<ItemCellAnchor
				className="ui-item-picker-icon"
				data-testid="item-picker-icon"
				role="button"
				href={href || undefined}
				onActivate={onOpen}
				data-whtticon="false"
				data-tooltip-id={tooltipId}
				data-slot-label={translateSlotName(slot) ?? ''}
				style={{ backgroundImage: `url('${(item && iconUrl) || getEmptySlotIconUrl(slot)}')` }}
				{...wowheadProps}
			/>
		</div>
	);
};
