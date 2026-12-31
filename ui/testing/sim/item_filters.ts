import { ItemSlot } from '@generated/proto/common';
import { UIItem as Item } from '@generated/proto/ui';

import { makeIndividualSim } from './individual_sim';

// A sim on its default filters, and the ids of `items` its item filters keep in a trinket slot.
export const itemFilterHarness = async (items: ReadonlyArray<Item>) => {
	const { sim, player } = await makeIndividualSim();
	sim.applyDefaults(false, false);
	const listed = () =>
		player
			.filterItemData(
				items.map(item => Item.clone(item)),
				item => item,
				ItemSlot.ItemSlotTrinket1,
			)
			.map(item => item.id);
	return { sim, player, listed };
};
