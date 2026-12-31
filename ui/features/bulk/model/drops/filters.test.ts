import { activeFilterCount } from '@features/gear/model/active_filters';
import { ArmorType, ItemQuality, RangedWeaponType, Stat, WeaponType } from '@generated/proto/common';
import { DatabaseFilters } from '@generated/proto/ui';
import { PlayerSpecs } from '@sim/player/specs';
import {
	ALLIANCE_ITEM_ID,
	ARMWRAPS,
	CHAMPION,
	DESELECTED_ITEM_ID,
	dropsItemListFixture,
	dropsNamesFixture,
	MAIDEN,
	RING,
	THORN,
	WORN_ITEM_ID,
} from '@testing/storybook/fixtures/bulk-drops';
import { describe, expect, it } from 'vitest';

import { DROPS_FILTER_ROWS, dropsDefaultFilters, dropsHiddenIds, dropsMatchesSearch } from './filters';
import type { DropsItemList } from './items';

const WARRIOR = PlayerSpecs.getPlayerClass(PlayerSpecs.DpsWarrior);
const DISSENSION = ALLIANCE_ITEM_ID;

const list = dropsItemListFixture();
const filtersWith = (fields: Partial<DatabaseFilters>) => ({ ...dropsDefaultFilters(WARRIOR), ...fields });
// The filters hide no worn item, so this copy of the list marks none worn.
const unworn: DropsItemList = { ...list, items: list.items.map(entry => ({ ...entry, worn: false })) };
const passing = (filters: DatabaseFilters) => {
	const hidden = dropsHiddenIds(unworn, filters);
	return allIds.filter(id => !hidden.has(id));
};
const matching = (search: string) =>
	list.items
		.filter(entry => dropsMatchesSearch(entry, search, dropsNamesFixture()))
		.map(entry => entry.item.id)
		.sort((a, b) => a - b);
const allIds = list.items.map(entry => entry.item.id).sort((a, b) => a - b);

describe('dropsDefaultFilters', () => {
	it('lets every listed item through', () => {
		expect(passing(dropsDefaultFilters(WARRIOR))).toEqual(allIds);
	});
});

describe('the item filters', () => {
	it('checks armor on the armor slots only, by the item’s own slot', () => {
		expect(passing(filtersWith({ armorTypes: [ArmorType.ArmorTypeMail] }))).toEqual([THORN, WORN_ITEM_ID, CHAMPION, RING]);
	});

	it('checks weapon types on the weapons only', () => {
		expect(passing(filtersWith({ weaponTypes: [WeaponType.WeaponTypeMace] }))).toEqual([ARMWRAPS, MAIDEN, RING, DISSENSION, DESELECTED_ITEM_ID]);
	});

	it('takes the item level bounds and the picked stats', () => {
		expect(passing(filtersWith({ minIlvl: 112 }))).toEqual(allIds.filter(id => id !== ARMWRAPS && id !== DESELECTED_ITEM_ID));
		expect(passing(filtersWith({ itemStats: [Stat.StatStrength] }))).toEqual([]);
	});
});

describe('dropsMatchesSearch', () => {
	it('matches every word against the name or a source’s name', () => {
		expect(matching('')).toEqual(allIds);
		expect(matching('armwraps')).toEqual([ARMWRAPS]);
		expect(matching('iron-hand')).toEqual([THORN, MAIDEN]);
		expect(matching('iron-hand thorn')).toEqual([THORN]);
		expect(matching('Iron-Hand gauntlets')).toEqual([MAIDEN]);
		expect(matching('mechanar')).toEqual([]);
	});
});

describe('DROPS_FILTER_ROWS', () => {
	const count = (filters: DatabaseFilters) =>
		activeFilterCount(filters, DROPS_FILTER_ROWS, { ...WARRIOR, weaponTypes: WARRIOR.weaponTypes.map(({ weaponType }) => weaponType), raidZones: [] });

	it('count nothing at the defaults, each narrowed row once, and no filter of a row the dialog leaves out', () => {
		expect(count(dropsDefaultFilters(WARRIOR))).toBe(0);
		expect(
			count(
				filtersWith({
					minIlvl: 110,
					itemStats: [Stat.StatStrength, Stat.StatAgility],
					armorTypes: [ArmorType.ArmorTypePlate],
					rangedWeaponTypes: [RangedWeaponType.RangedWeaponTypeBow],
					maxMhWeaponSpeed: 2.6,
					itemQualities: [ItemQuality.ItemQualityEpic],
					hideWorldDrops: true,
				}),
			),
		).toBe(5);
	});
});

describe('dropsHiddenIds', () => {
	it('holds every listed item the filters hide, selected or not, and no worn item', () => {
		const hidden = (filters: DatabaseFilters) => [...dropsHiddenIds(list, filters)].sort((a, b) => a - b);
		// The plate hands, of which Handguards of the Steady is deselected.
		expect(hidden(filtersWith({ armorTypes: [ArmorType.ArmorTypeMail] }))).toEqual(
			allIds.filter(id => ![THORN, WORN_ITEM_ID, CHAMPION, RING].includes(id)),
		);
		// The weapons but the worn Greatsword.
		expect(hidden(filtersWith({ weaponTypes: [] }))).toEqual([THORN, CHAMPION].sort((a, b) => a - b));
		expect(hidden(dropsDefaultFilters(WARRIOR))).toEqual([]);
	});
});
