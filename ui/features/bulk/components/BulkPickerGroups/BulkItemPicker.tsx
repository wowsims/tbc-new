import { ItemDetailCell } from '@features/gear/components/ItemCell';
import { useOpenSelectorModal } from '@features/gear/hooks/useSelectorModal';
import type { SelectorModalTabs } from '@features/gear/types';
import type { ItemSlot } from '@generated/proto/common';
import i18n from '@i18n/config';
import type { BulkSimItemSlot } from '@sim/bulk/utils';
import { usePlayer } from '@sim/context/SimHostContext';
import type { EquippedItem } from '@sim/proto/equipped_item';
import { getEligibleItemSlots } from '@sim/proto/items';
import { Button } from '@ui-kit/Button';
import { Icon } from '@ui-kit/Icon';
import { Tooltip, tooltipAnchorProps } from '@ui-kit/Tooltip';
import { useId } from 'react';

import { createBulkGearData } from '../../model/gear/gear_data';
import { removeBulkItemByIndex } from '../../model/gear/items';

export interface BulkItemPickerViewProps {
	slot: ItemSlot;
	item: EquippedItem;
	onOpen: (tab: SelectorModalTabs) => void;
	onRemove: () => void;
}

export const BulkItemPickerView = ({ slot, item, onOpen, onRemove }: BulkItemPickerViewProps) => {
	const tooltipId = useId();
	return (
		<ItemDetailCell
			slot={slot}
			item={item}
			nameDescriptionFlush
			testId="bulk-item-picker"
			className="ui-bulk-item-cell mb-0 border border-border p-2"
			onOpen={onOpen}
			action={
				<div className="ml-2 grid shrink-0 grid-flow-col [align-items:start] gap-1">
					<Button
						iconOnly
						aria-label={i18n.t('bulk_tab.picker.remove_tooltip')}
						variant="link-danger"
						className="leading-none"
						data-testid="item-picker-actions-btn"
						onClick={onRemove}
						{...tooltipAnchorProps(tooltipId)}>
						<Icon name="xmark" />
					</Button>
					<Tooltip id={tooltipId} content={i18n.t('bulk_tab.picker.remove_tooltip')} />
				</div>
			}
		/>
	);
};

export interface BulkItemPickerProps {
	bulkSlot: BulkSimItemSlot;
	/** Where the pick sits in the batch's items. */
	index: number;
	item: EquippedItem;
}

export const BulkItemPicker = ({ bulkSlot, index, item }: BulkItemPickerProps) => {
	const openSelectorModal = useOpenSelectorModal();
	const player = usePlayer();

	const slot = getEligibleItemSlots(item.item)[0];

	return (
		<BulkItemPickerView
			slot={slot}
			item={item}
			onOpen={(tab: SelectorModalTabs) => openSelectorModal(slot, tab, createBulkGearData(player, bulkSlot, index))}
			onRemove={() => removeBulkItemByIndex(player, index)}
		/>
	);
};
