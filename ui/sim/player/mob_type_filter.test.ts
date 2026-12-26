import { Faction, ItemSlot, MobType } from '@generated/proto/common';
import { DatabaseFilters, UIItem as Item } from '@generated/proto/ui';
import { describe, expect, it } from 'vitest';

import { Sim } from '../sim';
import { Player } from './player';

const PLAIN = Item.create({ id: 2 });
const UNDEAD_AND_DEMON = Item.create({ id: 5, mobTypes: [MobType.MobTypeDemon, MobType.MobTypeUndead] });
const BEAST = Item.create({ id: 6, mobTypes: [MobType.MobTypeBeast] });

// filterItemData reads nothing of the player but its side and the sim's filters; every source and raid stays ticked so only the mob types narrow.
const listed = (mobTypes: Array<MobType>) => {
	const filters = DatabaseFilters.create({ sources: [...Sim.ALL_SOURCES], raids: [...Sim.ALL_RAIDS], mobTypes });
	const player = Object.assign(Object.create(Player.prototype), { getFaction: () => Faction.Unknown, sim: { getFilters: () => filters } }) as Player<any>;
	return player.filterItemData([PLAIN, UNDEAD_AND_DEMON, BEAST], item => item, ItemSlot.ItemSlotTrinket1).map(item => item.id);
};

describe('Player.filterItemData mob type filter', () => {
	it('keeps every item while no mob type is picked', () => {
		expect(listed([])).toEqual([2, 5, 6]);
	});

	it('shows an item when one of its mob types is picked', () => {
		expect(listed([MobType.MobTypeUndead])).toEqual([5]);
		expect(listed([MobType.MobTypeUndead, MobType.MobTypeBeast])).toEqual([5, 6]);
		expect(listed([MobType.MobTypeDragonkin])).toEqual([]);
	});
});
