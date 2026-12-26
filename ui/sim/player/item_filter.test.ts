import { Faction, ItemQuality, ItemRandomSuffix, ItemSlot, ScalingItemProperties, Stat } from '@generated/proto/common';
import { DatabaseFilters, DungeonDifficulty, PvpSource, SourceFilterOption, UIItem as Item } from '@generated/proto/ui';
import { describe, expect, it } from 'vitest';

import { Stats } from '../proto/stats';
import { Sim } from '../sim';
import { Player } from './player';

const KARAZHAN = 3457;
const RAMPARTS = 3562;

const drop = (zoneId: number, difficulty = DungeonDifficulty.DifficultyNormal) => ({
	source: { oneofKind: 'drop' as const, drop: { zoneId, difficulty, npcId: 0, otherName: '', category: '' } },
});
const crafted = { source: { oneofKind: 'crafted' as const, crafted: { profession: 0, spellId: 0 } } };

const RAID = Item.create({ id: 1, sources: [drop(KARAZHAN)] });
const NORMAL = Item.create({ id: 2, sources: [drop(RAMPARTS)] });
const HEROIC = Item.create({ id: 3, sources: [drop(RAMPARTS, DungeonDifficulty.DifficultyHeroic)] });
const RAID_OR_CRAFTED = Item.create({ id: 4, sources: [drop(KARAZHAN), crafted] });
const UNSOURCED = Item.create({ id: 5 });
const PVP = Item.create({ id: 6, name: "Gladiator's Cloak", sources: [crafted] });
const ITEMS = [RAID, NORMAL, HEROIC, RAID_OR_CRAFTED, UNSOURCED, PVP];

const playerWith = (filters: Partial<DatabaseFilters>, parts: object = {}) =>
	Object.assign(Object.create(Player.prototype), {
		getFaction: () => Faction.Unknown,
		sim: {
			getFilters: () => DatabaseFilters.create({ sources: [...Sim.ALL_SOURCES], ...filters }),
			...parts,
		},
	}) as Player<any>;

const listed = (filters: Partial<DatabaseFilters>, items = ITEMS) =>
	playerWith(filters)
		.filterItemData(items, item => item, ItemSlot.ItemSlotBack)
		.map(item => item.id);

const without = (...sources: SourceFilterOption[]) => ({ sources: Sim.ALL_SOURCES.filter(source => !sources.includes(source)) });

describe('Player.filterItemData sources', () => {
	it('shows an item while one of its sources is ticked', () => {
		expect(listed({})).toEqual([1, 2, 3, 4, 5, 6]);
		expect(listed(without(SourceFilterOption.SourceCrafting))).toEqual([1, 2, 3, 4, 5]);
		expect(listed(without(SourceFilterOption.SourceCrafting, SourceFilterOption.SourceRaid))).toEqual([2, 3, 5]);
	});

	it('counts a raid drop as Raid, not as a normal dungeon', () => {
		expect(listed(without(SourceFilterOption.SourceRaid))).toEqual([2, 3, 4, 5, 6]);
		expect(listed(without(SourceFilterOption.SourceDungeon))).toEqual([1, 3, 4, 5, 6]);
		expect(listed(without(SourceFilterOption.SourceDungeonH))).toEqual([1, 2, 4, 5, 6]);
	});

	it('hides a PvP item with PvP unticked, whatever its other sources', () => {
		expect(listed(without(SourceFilterOption.SourcePvp))).toEqual([1, 2, 3, 4, 5]);
	});

	it('counts a PvP source as PvP, and hides its item with PvP unticked whatever the name and the vendors', () => {
		const pvp = { source: { oneofKind: 'pvp' as const, pvp: PvpSource.create({ season: 2, honorGear: true }) } };
		const soldBy = { source: { oneofKind: 'soldBy' as const, soldBy: { npcId: 1, npcName: 'v', zoneId: 0, faction: 0 } } };
		const items = [Item.create({ id: 7, name: "Veteran's Plate Belt", sources: [pvp, soldBy] })];
		expect(listed(without(SourceFilterOption.SourcePvp), items)).toEqual([]);
		expect(listed(without(SourceFilterOption.SourceSoldBy), items)).toEqual([7]);
		expect(listed({ sources: [SourceFilterOption.SourcePvp] }, items)).toEqual([7]);
	});

	it('shows a drop out in a zone whatever dungeons are ticked', () => {
		const items = [Item.create({ id: 8, sources: [drop(3520, DungeonDifficulty.DifficultyUnknown)] })];
		expect(listed({ sources: [] }, items)).toEqual([8]);
	});

	it('hides the drops of a hidden raid', () => {
		expect(listed({ hiddenRaidZoneIds: [KARAZHAN] })).toEqual([2, 3, 4, 5, 6]);
	});
});

describe('Player.passesItemFilters', () => {
	const passes = (item: Item, filters: Partial<DatabaseFilters>, suffixes: ItemRandomSuffix[] = []) =>
		Player.passesItemFilters(item, DatabaseFilters.create(filters), ItemSlot.ItemSlotBack, () => suffixes);

	it('keeps the item levels and qualities picked', () => {
		const item = Item.create({ quality: ItemQuality.ItemQualityEpic, scalingOptions: { 0: ScalingItemProperties.create({ ilvl: 115 }) } });
		expect(passes(item, { minIlvl: 110, maxIlvl: 115, itemQualities: [ItemQuality.ItemQualityEpic] })).toBe(true);
		expect(passes(item, { minIlvl: 116 })).toBe(false);
		expect(passes(item, { maxIlvl: 114 })).toBe(false);
		expect(passes(item, { itemQualities: [ItemQuality.ItemQualityRare] })).toBe(false);
	});

	it('keeps an item a random suffix gives the stat picked', () => {
		const suffix = ItemRandomSuffix.create({ stats: Stats.fromMap({ [Stat.StatAgility]: 1 }).asProtoArray() });
		expect(passes(Item.create(), { itemStats: [Stat.StatAgility] }, [suffix])).toBe(true);
		expect(passes(Item.create(), { itemStats: [Stat.StatStrength] }, [suffix])).toBe(false);
	});
});

describe('Player.getBestRandomSuffix', () => {
	const bestOf = (epById: Record<number, number>) => {
		const player = Object.assign(playerWith({}, { db: { getRandomSuffixById: (id: number) => ItemRandomSuffix.create({ id }) } }), {
			computeRandomSuffixEP: (suffix: ItemRandomSuffix) => epById[suffix.id],
		});
		return player.getBestRandomSuffix(Item.create({ randomSuffixOptions: Object.keys(epById).map(Number) }))?.id;
	};

	it('picks the suffix with the highest EP, the first on a tie', () => {
		expect(bestOf({ 1: 3, 2: 7, 3: 5 })).toBe(2);
		expect(bestOf({ 1: 4, 2: 4 })).toBe(1);
		expect(bestOf({ 1: 0, 2: -1 })).toBe(1);
	});

	it('has none for an item without suffixes', () => {
		expect(bestOf({})).toBeUndefined();
	});
});
