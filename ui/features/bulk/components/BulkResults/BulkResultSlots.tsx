import { GearChangeIcon } from '@features/gear/components/GearChangeIcon';
import { ItemDetailCell } from '@features/gear/components/ItemCell';
import { translateSlotName } from '@i18n/localization';
import { useSimHost } from '@sim/context/SimHostContext';
import type { Gear } from '@sim/proto/gear';
import { Fragment } from 'react';

import { itemSlotUnchanged } from '../../model/gear/swappable_slots';

export interface BulkResultSlotsProps {
	gear: Gear;
	currentGear: Gear;
	/** The slot's name under each cell, off where the row names the slot itself. */
	slotNames?: boolean;
}

/** A result row's gear: one cell per slot whose item differs from the current gear, with the slot's name under it. */
export const BulkResultSlots = ({ gear, currentGear, slotNames = true }: BulkResultSlotsProps) => {
	const host = useSimHost();
	const resultAsSpec = gear.asSpec();
	const originalEquipmentSpec = currentGear.asSpec();

	return resultAsSpec.items.map((spec, idx) => {
		if (itemSlotUnchanged(resultAsSpec.items, originalEquipmentSpec.items, idx)) return null;

		// The same item with a different enchant shows the compact change icon (enchant marker). A new
		// item appearing at all already says the slot changed.
		const sameItem = spec.id !== 0 && spec.id === originalEquipmentSpec.items[idx]?.id;
		const cell = sameItem ? (
			<div className="ui-bulk-result-item ui-bulk-item-cell" data-testid="bulk-result-item">
				<GearChangeIcon
					slot={idx}
					item={host.sim.db.lookupItemSpec(spec) ?? undefined}
					previousItem={currentGear.getEquippedItem(idx) ?? undefined}
					showEnchant
				/>
			</div>
		) : (
			<ItemDetailCell
				testId="bulk-result-item"
				className="ui-bulk-result-item ui-bulk-item-cell mb-0 p-0 [&_.ui-item-picker-labels-container]:hidden"
				slot={idx}
				item={spec.id !== 0 ? host.sim.db.lookupItemSpec(spec) : null}
				nameDescriptionFlush
			/>
		);
		if (!slotNames) return <Fragment key={idx}>{cell}</Fragment>;
		return (
			<div key={idx} className="flex w-16 flex-col items-center gap-1">
				{cell}
				<span className="max-w-full truncate text-xs text-muted">{translateSlotName(idx)}</span>
			</div>
		);
	});
};
