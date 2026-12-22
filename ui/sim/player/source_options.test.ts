// The filter menu's sources against the committed item database.
import { Faction, ItemSlot } from '@generated/proto/common';
import { DatabaseFilters, SourceFilterOption } from '@generated/proto/ui';
import { loadRealDatabase } from '@testing/sim/real_database';
import { expect, it } from 'vitest';

import { Sim } from '../sim';
import { Player } from './player';

it('offers only sources some item in the database has', async () => {
	const items = (await loadRealDatabase()).getAllItems();
	const listedWith = (sources: SourceFilterOption[]) => {
		const player = Object.assign(Object.create(Player.prototype), {
			getFaction: () => Faction.Unknown,
			sim: { getFilters: () => DatabaseFilters.create({ sources }) },
		}) as Player<any>;
		return player.filterItemData(items, item => item, ItemSlot.ItemSlotBack).length;
	};

	const all = listedWith(Sim.ALL_SOURCES);
	const idle = Sim.ALL_SOURCES.filter(source => listedWith(Sim.ALL_SOURCES.filter(other => other !== source)) === all);
	expect(idle.map(source => SourceFilterOption[source])).toEqual([]);
});
