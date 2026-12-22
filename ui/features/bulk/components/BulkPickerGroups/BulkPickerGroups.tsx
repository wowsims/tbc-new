import { useOpenSelectorModal } from '@features/gear/hooks/useSelectorModal';
import { SelectorModalTabs } from '@features/gear/types';
import { getBulkPlayerHands } from '@sim/bulk/utils';
import { usePlayer } from '@sim/context/SimHostContext';

import { useBulkState } from '../../hooks/useBulkState';
import { bulkGroupItemSlots, bulkGroupListsItem, createBulkAddGearData } from '../../model/gear/gear_data';
import { BulkItemPickerGroup } from './BulkItemPickerGroup';

export const BulkPickerGroups = () => {
	const openSelectorModal = useOpenSelectorModal();
	const player = usePlayer();
	const pickerGroups = useBulkState(slice => slice.pickerGroups);
	const hands = getBulkPlayerHands(player);

	return (
		<div className="grid grid-cols-1 grid-rows-auto gap-6 sm:grid-cols-2 xl:grid-cols-3" data-testid="bulk-gear-combo">
			{Array.from(pickerGroups).map(([bulkSlot, entries]) => (
				<BulkItemPickerGroup
					key={bulkSlot}
					bulkSlot={bulkSlot}
					entries={entries}
					onAddItem={() => {
						const itemSlots = bulkGroupItemSlots(bulkSlot, hands);
						openSelectorModal(itemSlots[0], SelectorModalTabs.Items, createBulkAddGearData(player, itemSlots, bulkGroupListsItem(bulkSlot, hands)));
					}}
				/>
			))}
		</div>
	);
};
