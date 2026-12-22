import i18n from '@i18n/config';
import { getBulkSlotI18nKey } from '@i18n/entity_mapping';
import { translateBulkSlotName } from '@i18n/localization';
import type { BulkPickerEntry } from '@sim/bulk/types';
import type { BulkSimItemSlot } from '@sim/bulk/utils';
import { Button } from '@ui-kit/Button';
import { ContentBlock } from '@ui-kit/ContentBlock';
import { Icon } from '@ui-kit/Icon';
import { ItemCellIcon } from '@ui-kit/ItemCell';

import { BulkItemPicker } from './BulkItemPicker';

export interface BulkItemPickerGroupProps {
	bulkSlot: BulkSimItemSlot;
	entries: readonly BulkPickerEntry[];
	onAddItem: () => void;
}

// The slot's picks, then a row shaped like one that adds more. The worn entries stay out: the run panel's strip shows the worn gear.
export const BulkItemPickerGroup = ({ bulkSlot, entries, onAddItem }: BulkItemPickerGroupProps) => {
	const slotKey = getBulkSlotI18nKey(bulkSlot);
	const slotName = translateBulkSlotName(bulkSlot);

	return (
		<ContentBlock
			rootDataAttributes={{ 'data-gear-group': slotKey.replace(/_/g, '-') }}
			config={{ header: { title: slotName, className: 'border-b-0 mb-0 pb-0' }, bodyClassName: 'gap-2' }}
			flush>
			{entries
				.filter(entry => entry.index >= 0)
				.map(entry => (
					<BulkItemPicker key={entry.index} bulkSlot={bulkSlot} index={entry.index} item={entry.item} />
				))}
			<Button
				variant="unstyled"
				className="ui-bulk-add-items focus-visible:focus-ring"
				aria-label={i18n.t('bulk_tab.picker.add_items_to', { slot: slotName })}
				data-testid="bulk-add-items"
				onClick={onAddItem}>
				<ItemCellIcon size="md">
					<span className="flex size-full items-center justify-center text-xl">
						<Icon name="plus" />
					</span>
				</ItemCellIcon>
				{i18n.t('bulk_tab.picker.add_items')}
			</Button>
		</ContentBlock>
	);
};
