import { type ArmorType, ItemSlot, type RangedWeaponType, type WeaponType } from '@generated/proto/common';
import { type DatabaseFilters, FactionFilter, type UIZone } from '@generated/proto/ui';
import { Player } from '@sim/player/player';
import { Sim } from '@sim/sim';

/** A row of the filters menu. A list shows the rows it can use. */
export type FiltersMenuRow = 'ilvl' | 'faction' | 'quality' | 'stats' | 'sources' | 'raids' | 'bonus' | 'armor' | 'weapons' | 'ranged';

const EVERY_SLOT_ROWS: ReadonlyArray<FiltersMenuRow> = ['ilvl', 'faction', 'quality', 'stats', 'sources', 'raids', 'bonus'];

/** The gear picker's rows for a slot's list: every slot's rows, and the armor, weapon or ranged rows of the slot. */
export const filtersMenuRows = (slot: ItemSlot): ReadonlyArray<FiltersMenuRow> => {
	if (Player.ARMOR_SLOTS.includes(slot)) return [...EVERY_SLOT_ROWS, 'armor'];
	if (Player.WEAPON_SLOTS.includes(slot)) return [...EVERY_SLOT_ROWS, 'weapons'];
	return slot === ItemSlot.ItemSlotRanged ? [...EVERY_SLOT_ROWS, 'ranged'] : EVERY_SLOT_ROWS;
};

/** The types and raid zones the menu offers, all ticked by default. */
export interface FilterTypes {
	armorTypes: ReadonlyArray<ArmorType>;
	weaponTypes: ReadonlyArray<WeaponType>;
	rangedWeaponTypes: ReadonlyArray<RangedWeaponType>;
	raidZones: ReadonlyArray<UIZone>;
}

const unticked = <T>(offered: ReadonlyArray<T>, ticked: ReadonlyArray<T>) => offered.some(type => !ticked.includes(type));

// What each row counts: a bound, a flag or a list, each once however many picks it holds. A row's speed bounds count
// once together.
const ROW_COUNTS: Record<FiltersMenuRow, (filters: DatabaseFilters, types: FilterTypes) => ReadonlyArray<unknown>> = {
	ilvl: filters => [filters.minIlvl, filters.maxIlvl],
	faction: filters => [filters.factionFilter !== FactionFilter.FactionFilterRace],
	quality: filters => [filters.itemQualities.length],
	stats: filters => [filters.itemStats.length],
	sources: filters => [filters.sources.length < Sim.ALL_SOURCES.length || filters.hideWorldDrops],
	raids: (filters, types) => [types.raidZones.some(zone => filters.hiddenRaidZoneIds.includes(zone.id))],
	bonus: filters => [filters.mobTypes.length],
	armor: (filters, types) => [unticked(types.armorTypes, filters.armorTypes)],
	weapons: (filters, types) => [
		unticked(types.weaponTypes, filters.weaponTypes),
		filters.minMhWeaponSpeed || filters.maxMhWeaponSpeed || filters.minOhWeaponSpeed || filters.maxOhWeaponSpeed,
	],
	ranged: (filters, types) => [unticked(types.rangedWeaponTypes, filters.rangedWeaponTypes), filters.minRangedWeaponSpeed || filters.maxRangedWeaponSpeed],
};

/**
 * Puts every filter the gear filters menu edits back on its default, on every slot. The favorites, the stats each
 * panel shows, the 1H and 2H toggles, the matching gems toggle and the enchant picker's setting stay.
 */
export const resetGearFilters = (filters: DatabaseFilters, armorTypes: ReadonlyArray<ArmorType>) => {
	filters.minIlvl = 0;
	filters.maxIlvl = 0;
	filters.factionFilter = FactionFilter.FactionFilterRace;
	filters.itemQualities = [];
	filters.itemStats = [];
	filters.sources = Sim.ALL_SOURCES.slice();
	filters.hideWorldDrops = false;
	// An old filter lists the raids it shows, and an empty list shows all.
	filters.raids = [];
	filters.hiddenRaidZoneIds = [];
	filters.mobTypes = [];
	filters.armorTypes = armorTypes.slice();
	filters.weaponTypes = Sim.ALL_WEAPON_TYPES.slice();
	filters.rangedWeaponTypes = Sim.ALL_RANGED_WEAPON_TYPES.slice();
	filters.minMhWeaponSpeed = 0;
	filters.maxMhWeaponSpeed = 0;
	filters.minOhWeaponSpeed = 0;
	filters.maxOhWeaponSpeed = 0;
	filters.minRangedWeaponSpeed = 0;
	filters.maxRangedWeaponSpeed = 0;
};

/**
 * How many filters of the shown rows stand off their default and so narrow the item list. A type row is off its
 * default while a type it offers is unticked, and the raids row while a raid it lists is hidden. A hidden raid the
 * menu no longer lists is not counted. Zero at `resetGearFilters`, whose type lists hold every offered type.
 */
export const activeFilterCount = (filters: DatabaseFilters, rows: ReadonlyArray<FiltersMenuRow>, types: FilterTypes): number =>
	rows.flatMap(row => ROW_COUNTS[row](filters, types)).filter(Boolean).length;
