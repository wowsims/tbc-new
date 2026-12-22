import { GearChangeIcon } from '@features/gear/components/GearChangeIcon';
import type { ItemSlot } from '@generated/proto/common';
import i18n from '@i18n/config';
import type { EquippedItem } from '@sim/proto/equipped_item';
import type { Gear } from '@sim/proto/gear';
import { cssVars } from '@ui-kit/utils/css';

export interface ReforgeDoneToastProps {
	itemSlots: ItemSlot[];
	/** The slots the run actually moved. Every other slot renders its empty frame. */
	changedSlots: Map<ItemSlot, EquippedItem | undefined>;
	previousGear: Gear | null;
}

export const ReforgeDoneToast = ({ itemSlots, changedSlots, previousGear }: ReforgeDoneToastProps) => (
	<>
		<p className="mb-0">{i18n.t('gear_tab.reforge_success.title')}</p>
		<ul className="m-0 grid w-full list-none grid-cols-icon-fill gap-2 p-0">
			{itemSlots.map(slot => (
				<li key={slot} style={cssVars({ '--icon-size': '4rem' })}>
					<GearChangeIcon slot={slot} item={changedSlots.get(slot)} previousItem={previousGear?.getEquippedItem(slot) ?? undefined} />
				</li>
			))}
		</ul>
	</>
);
