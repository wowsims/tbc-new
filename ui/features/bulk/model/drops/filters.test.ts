import { activeFilterCount } from '@features/gear/model/active_filters';
import { ArmorType, ItemQuality, RangedWeaponType, Stat, WeaponType } from '@generated/proto/common';
import { DatabaseFilters } from '@generated/proto/ui';
import { PlayerSpecs } from '@sim/player/specs';
import {
	ALLIANCE_ITEM_ID,
	BLACKBLADE,
	DESELECTED_ITEM_ID,
	DRACORIAN,
	dropsItemListFixture,
	dropsNamesFixture,
	FELSTRIKER,
	MARK,
	REIVER,
	WORN_ITEM_ID,
} from '@testing/storybook/fixtures/bulk-drops';
import { describe, expect, it } from 'vitest';

import { DROPS_FILTER_ROWS, dropsDefaultFilters, dropsHiddenIds, dropsMatchesSearch } from './filters';
import type { DropsItemList } from './items';

const WARRIOR = PlayerSpecs.getPlayerClass(PlayerSpecs.DpsWarrior);
const LIONHEART = ALLIANCE_ITEM_ID;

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
		expect(passing(filtersWith({ armorTypes: [ArmorType.ArmorTypeMail] }))).toEqual([FELSTRIKER, BLACKBLADE, WORN_ITEM_ID, MARK]);
	});

	it('checks weapon types on the weapons only', () => {
		expect(passing(filtersWith({ weaponTypes: [WeaponType.WeaponTypeMace] }))).toEqual([DRACORIAN, REIVER, MARK, DESELECTED_ITEM_ID, LIONHEART]);
	});

	it('takes the item level bounds and the picked stats', () => {
		expect(passing(filtersWith({ minIlvl: 112 }))).toEqual(allIds.filter(id => id !== REIVER && id !== DESELECTED_ITEM_ID));
		expect(passing(filtersWith({ itemStats: [Stat.StatStrength] }))).toEqual([]);
	});
});

describe('dropsMatchesSearch', () => {
	it('matches every word against the name or a source’s name', () => {
		expect(matching('')).toEqual(allIds);
		expect(matching('claws')).toEqual([REIVER]);
		expect(matching('iron-hand')).toEqual([FELSTRIKER, DRACORIAN]);
		expect(matching('iron-hand felstriker')).toEqual([FELSTRIKER]);
		expect(matching('Iron-Hand gauntlets')).toEqual([DRACORIAN]);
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
				}),
			),
		).toBe(5);
	});
});

describe('dropsHiddenIds', () => {
	it('holds every listed item the filters hide, selected or not, and no worn item', () => {
		const hidden = (filters: DatabaseFilters) => [...dropsHiddenIds(list, filters)].sort((a, b) => a - b);
		// The plate hands, of which Death Grips is deselected.
		expect(hidden(filtersWith({ armorTypes: [ArmorType.ArmorTypeMail] }))).toEqual(
			allIds.filter(id => ![FELSTRIKER, BLACKBLADE, WORN_ITEM_ID, MARK].includes(id)),
		);
		// The weapons but the worn Doomsaw.
		expect(hidden(filtersWith({ weaponTypes: [] }))).toEqual([FELSTRIKER, BLACKBLADE].sort((a, b) => a - b));
		expect(hidden(dropsDefaultFilters(WARRIOR))).toEqual([]);
	});
});
