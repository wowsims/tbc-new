import { ArmorType, ItemQuality, ItemSlot, MobType, RangedWeaponType, Stat, WeaponType } from '@generated/proto/common';
import { DatabaseFilters, FactionFilter, UIZone } from '@generated/proto/ui';
import { Sim } from '@sim/sim';
import { describe, expect, it } from 'vitest';

import { activeFilterCount, type FiltersMenuRow, filtersMenuRows, resetGearFilters } from './active_filters';

const TYPES = {
	armorTypes: [ArmorType.ArmorTypeMail, ArmorType.ArmorTypePlate],
	weaponTypes: [WeaponType.WeaponTypeAxe, WeaponType.WeaponTypeSword],
	rangedWeaponTypes: [RangedWeaponType.RangedWeaponTypeBow, RangedWeaponType.RangedWeaponTypeGun],
	raidZones: [UIZone.create({ id: 1 }), UIZone.create({ id: 2 }), UIZone.create({ id: 3 })],
};
const EVERY_ROW: ReadonlyArray<FiltersMenuRow> = [...filtersMenuRows(ItemSlot.ItemSlotHead), 'weapons', 'ranged'];

const defaults = (changes: Partial<DatabaseFilters> = {}) => {
	const filters = DatabaseFilters.create();
	resetGearFilters(filters, TYPES.armorTypes);
	return { ...filters, ...changes };
};
const count = (changes: Partial<DatabaseFilters>, rows = EVERY_ROW) => activeFilterCount(defaults(changes), rows, TYPES);

describe('filtersMenuRows', () => {
	it('adds the armor, weapon or ranged rows of the slot to every slot’s rows', () => {
		const every = filtersMenuRows(ItemSlot.ItemSlotTrinket1);
		expect(filtersMenuRows(ItemSlot.ItemSlotHead)).toEqual([...every, 'armor']);
		expect(filtersMenuRows(ItemSlot.ItemSlotOffHand)).toEqual([...every, 'weapons']);
		expect(filtersMenuRows(ItemSlot.ItemSlotRanged)).toEqual([...every, 'ranged']);
	});
});

describe('activeFilterCount', () => {
	it('counts none while every filter stands on its default', () => {
		expect(count({})).toBe(0);
	});

	it('counts a filter once, however many picks it holds', () => {
		expect(count({ mobTypes: [MobType.MobTypeUndead, MobType.MobTypeDemon] })).toBe(1);
		expect(count({ itemStats: [Stat.StatStrength, Stat.StatStamina] })).toBe(1);
		expect(count({ itemQualities: [ItemQuality.ItemQualityRare, ItemQuality.ItemQualityEpic] })).toBe(1);
	});

	it('counts the raids once with one or several unticked, and the sources once', () => {
		expect(count({ hiddenRaidZoneIds: [1] })).toBe(1);
		expect(count({ hiddenRaidZoneIds: [1, 2, 3] })).toBe(1);
		expect(count({ sources: Sim.ALL_SOURCES.slice(1) })).toBe(1);
		expect(count({ sources: Sim.ALL_SOURCES.slice(2) })).toBe(1);
		expect(count({ hideWorldDrops: true })).toBe(1);
		expect(count({ sources: Sim.ALL_SOURCES.slice(2), hideWorldDrops: true })).toBe(1);
	});

	it('counts no hidden raid the menu does not list', () => {
		expect(count({ hiddenRaidZoneIds: [99] })).toBe(0);
	});

	it('counts the faction pick and each level bound that is set', () => {
		expect(count({ minIlvl: 40, maxIlvl: 80 })).toBe(2);
		expect(count({ factionFilter: FactionFilter.FactionFilterAny })).toBe(1);
	});

	it('counts a type row with an offered type unticked, in any order, and its speed bounds once', () => {
		expect(count({ armorTypes: [ArmorType.ArmorTypePlate] })).toBe(1);
		expect(count({ armorTypes: [ArmorType.ArmorTypePlate, ArmorType.ArmorTypeMail] })).toBe(0);
		expect(count({ weaponTypes: [WeaponType.WeaponTypeAxe] })).toBe(1);
		expect(count({ rangedWeaponTypes: [RangedWeaponType.RangedWeaponTypeGun] })).toBe(1);
		expect(count({ minMhWeaponSpeed: 1.5, maxOhWeaponSpeed: 2.6 })).toBe(1);
		expect(count({ maxRangedWeaponSpeed: 3 })).toBe(1);
		// A type the class cannot use is never offered, so leaving it out narrows nothing.
		expect(count({ weaponTypes: TYPES.weaponTypes.slice() })).toBe(0);
	});

	it('counts only the rows it is given', () => {
		const narrowed = { minIlvl: 40, itemQualities: [ItemQuality.ItemQualityEpic], armorTypes: [ArmorType.ArmorTypePlate], maxMhWeaponSpeed: 2.6 };
		expect(count(narrowed)).toBe(4);
		expect(count(narrowed, filtersMenuRows(ItemSlot.ItemSlotMainHand))).toBe(3);
		expect(count(narrowed, ['ilvl', 'stats', 'bonus', 'armor', 'weapons', 'ranged'])).toBe(3);
	});
});
