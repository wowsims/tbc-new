import {
	ArmorType,
	Class,
	Faction,
	HandType,
	ItemRandomSuffix,
	ItemSlot,
	ItemSpec,
	ItemType,
	Profession,
	ScalingItemProperties,
	WeaponType,
} from '@generated/proto/common';
import { DungeonDifficulty, Expansion, RepFaction, UIItem, UIItem_FactionRestriction, UIItemSource, UIZone } from '@generated/proto/ui';
import { BulkSimItemSlot } from '@sim/bulk/utils';
import { PlayerSpecs } from '@sim/player/specs';
import { EquippedItem } from '@sim/proto/equipped_item';
import { Gear } from '@sim/proto/gear';
import { dropSource } from '@testing/storybook/fixtures/bulk-drops';
import { describe, expect, it, vi } from 'vitest';

import {
	dropsDungeonIlvls,
	dropsFactionItems,
	type DropsItemContext,
	dropsItemKey,
	type DropsItemList,
	dropsItemList,
	dropsItemsBySlot,
	dropsItemsBySourceParent,
	dropsLevelItems,
	dropsPhaseItems,
	dropsSelectableIds,
	dropsSelected,
	dropsSelectedCount,
	dropsSelectedItemSpecs,
	dropsTwoHanderSkipped,
	dropsUsableItems,
} from './items';
import { DROPS_RAIL_ALL, dropsRailGroups, dropsSlotRailKey } from './rail';
import { dropsItemSourceKeys, type DropsNames, dropsSourceTree } from './sources';

vi.mock('@i18n/config', () => ({
	default: { t: (key: string) => key },
}));

const NAMES: DropsNames = {
	zone: id => ({ 3714: 'The Shattered Halls', 3713: 'The Blood Furnace' })[id] ?? null,
	npc: id => ({ 16807: 'Grand Warlock Nethekurse', 16808: 'Warchief Kargath Bladefist' })[id] ?? null,
	faction: () => null,
};

const quest = (faction: Faction) => UIItemSource.create({ source: { oneofKind: 'quest', quest: { id: 1, name: 'q', faction, zoneId: 3714 } } });
const soldBy = (faction: Faction) => UIItemSource.create({ source: { oneofKind: 'soldBy', soldBy: { npcId: 1, npcName: 'v', faction, zoneId: 3714 } } });
const rep = (factionId: Faction) =>
	UIItemSource.create({ source: { oneofKind: 'rep', rep: { repFactionId: RepFaction.RepFactionSporeggar, repLevel: 0, factionId } } });
const rankGear = (faction: Faction) => UIItemSource.create({ source: { oneofKind: 'pvp', pvp: { honorGear: true, season: 0, faction } } });
const crafted = () => UIItemSource.create({ source: { oneofKind: 'crafted', crafted: { profession: Profession.Blacksmithing, spellId: 0 } } });

// Every database item carries a base scaling entry, here at the item's own item level.
const item = (fields: Partial<UIItem> & { id: number; name: string }) =>
	UIItem.create({
		type: ItemType.ItemTypeChest,
		armorType: ArmorType.ArmorTypePlate,
		phase: 1,
		sources: [dropSource(3714, 16807)],
		scalingOptions: { 0: ScalingItemProperties.create({ ilvl: fields.ilvl ?? 0 }) },
		...fields,
	});
const weapon = (id: number, name: string, handType: HandType, weaponType = WeaponType.WeaponTypeSword) =>
	item({ id, name, type: ItemType.ItemTypeWeapon, armorType: ArmorType.ArmorTypeUnknown, handType, weaponType });

const MONKEY = ItemRandomSuffix.create({ id: 1, name: 'of the Monkey' });
const BEAR = ItemRandomSuffix.create({ id: 2, name: 'of the Bear' });
const DB = { getRandomSuffixById: (id: number) => [MONKEY, BEAR].find(suffix => suffix.id === id) };

const DUAL: DropsItemContext = {
	playerSpec: PlayerSpecs.DpsWarrior,
	hands: { canDualWield: true, splitsOffHand: false },
	phase: 1,
	faction: Faction.Alliance,
	wornKeys: new Set(),
	bestSuffix: () => MONKEY,
};
const ctx = (fields: Partial<DropsItemContext> = {}): DropsItemContext => ({ ...DUAL, ...fields });
const wornOf = (...specs: Array<Partial<ItemSpec>>) => new Set(specs.map(spec => dropsItemKey(ItemSpec.create(spec))));
const BOTH = new Set(['drop:3714:16807', 'drop:3713:16808']);
const list = (items: UIItem[], context = DUAL, selectedKeys: ReadonlySet<string> = BOTH, excluded: ReadonlySet<number> = new Set()) =>
	dropsItemList(items, selectedKeys, excluded, context, item => dropsItemSourceKeys(item, NAMES));
const selectedIds = (items: DropsItemList) => dropsSelectedItemSpecs(items).map(spec => spec.id);

const TWO_SOURCE = item({ id: 50, name: 'Two Sources', sources: [dropSource(3714, 16807), dropSource(3713, 16808)] });
const SUFFIXED = item({ id: 61, name: 'Suffixed', randomSuffixOptions: [1, 2] });

const usable = (items: UIItem[]) => dropsUsableItems(items, PlayerSpecs.DpsWarrior, DB).map(i => i.id);

describe('dropsUsableItems', () => {
	it('leaves out what the class cannot equip', () => {
		const wrongClass = item({ id: 60, name: 'Wrong Class', classAllowlist: [Class.ClassMage] });
		expect(usable([wrongClass, TWO_SOURCE])).toEqual([50]);
	});

	it('keeps a random-suffix item that drops and whose suffix the database holds', () => {
		const craftedOnly = item({ id: 63, name: 'Crafted Suffixed', randomSuffixOptions: [1], sources: [crafted()] });
		const unknownSuffix = item({ id: 64, name: 'Unknown Suffix', randomSuffixOptions: [99] });
		const partlyKnown = item({ id: 65, name: 'Partly Known', randomSuffixOptions: [99, 2] });
		expect(usable([SUFFIXED, craftedOnly, unknownSuffix, partlyKnown])).toEqual([61, 65]);
	});

	it('leaves out an item that fits no gear slot, such as a toy', () => {
		const toy = item({ id: 62, name: 'Piccolo of the Flaming Fire', type: ItemType.ItemTypeUnknown });
		expect(usable([toy, TWO_SOURCE])).toEqual([50]);
	});
});

describe('dropsItemList', () => {
	it('lists an item once when two of its sources are selected, with both keys', () => {
		const result = list([TWO_SOURCE]);
		expect(result.items).toHaveLength(1);
		expect(result.items[0].sourceKeys).toEqual(['drop:3714:16807', 'drop:3713:16808']);
	});

	it('lists an item with one selected source of two under that source only', () => {
		const parents = dropsItemsBySourceParent(list([TWO_SOURCE], DUAL, new Set(['drop:3714:16807'])), dropsSourceTree([TWO_SOURCE], NAMES), NAMES);
		expect(parents.flatMap(parent => parent.leaves).map(leaf => leaf.key)).toEqual(['drop:3714:16807']);
	});

	it('skips an item none of whose sources is selected', () => {
		expect(list([TWO_SOURCE], DUAL, new Set(['crafted:1'])).items).toEqual([]);
	});

	it('sorts the list by item name', () => {
		const result = list([item({ id: 1, name: 'Zed' }), item({ id: 2, name: 'Abe' })]);
		expect(result.items.map(i => i.item.name)).toEqual(['Abe', 'Zed']);
	});

	it('greys out an item worn in either ring slot and does not select it', () => {
		const ring = item({ id: 70, name: 'Ring', type: ItemType.ItemTypeFinger, armorType: ArmorType.ArmorTypeUnknown });
		const result = list([ring], ctx({ wornKeys: wornOf({ id: 70 }) }));
		expect(result.items[0].worn).toBe(true);
		expect(selectedIds(result)).not.toContain(ring.id);
	});

	it('brings a worn item back selected once it is taken off, unless the user deselected it', () => {
		const a = item({ id: 71, name: 'A' });
		const b = item({ id: 72, name: 'B' });
		const worn = list([a, b], ctx({ wornKeys: wornOf({ id: 71 }, { id: 72 }) }), BOTH, new Set([72]));
		expect(selectedIds(worn)).toEqual([]);
		const off = list([a, b], ctx(), BOTH, new Set([72]));
		expect(off.items.map(i => [i.item.id, i.excluded])).toEqual([
			[71, false],
			[72, true],
		]);
		expect(selectedIds(off)).toEqual([71]);
	});

	it('returns the selected items sorted by id', () => {
		const items = [item({ id: 330, name: 'A' }), item({ id: 101, name: 'B' }), item({ id: 205, name: 'C' }), item({ id: 99, name: 'D' })];
		expect(selectedIds(list(items, ctx(), BOTH, new Set([99])))).toEqual([101, 205, 330]);
	});

	it('sends a random-suffix item with the suffix the context picks and any other item with none', () => {
		const result = list([SUFFIXED, TWO_SOURCE]);
		expect(result.items.map(entry => [entry.item.id, entry.randomSuffix])).toEqual([
			[61, MONKEY],
			[50, null],
		]);
		expect(dropsSelectedItemSpecs(result)).toEqual([ItemSpec.create({ id: 50 }), ItemSpec.create({ id: 61, randomSuffix: MONKEY.id })]);
		expect(dropsSelectedItemSpecs(list([SUFFIXED], ctx({ bestSuffix: () => BEAR })))).toEqual([ItemSpec.create({ id: 61, randomSuffix: BEAR.id })]);
	});

	it('marks a random-suffix item worn only with the suffix it is sent with, under any enchant', () => {
		const wearing = (spec: Partial<ItemSpec>) => list([SUFFIXED], ctx({ wornKeys: wornOf(spec) }));
		expect(wearing({ id: 61, randomSuffix: MONKEY.id, enchant: 1 }).items[0].worn).toBe(true);
		const otherSuffix = wearing({ id: 61, randomSuffix: BEAR.id });
		expect(otherSuffix.items[0].worn).toBe(false);
		expect(dropsSelectedItemSpecs(otherSuffix)).toEqual([ItemSpec.create({ id: 61, randomSuffix: MONKEY.id })]);
	});

	it('counts a box over the non-worn items: selected ones of all of them, a worn item in neither', () => {
		const items = [item({ id: 1, name: 'A' }), item({ id: 2, name: 'B' }), item({ id: 3, name: 'C' }), item({ id: 4, name: 'D' })];
		const entries = list(items, ctx({ wornKeys: wornOf({ id: 1 }, { id: 2 }) }), BOTH, new Set([2, 3])).items;
		expect(entries.map(entry => [entry.item.id, dropsSelected(entry)])).toEqual([
			[1, false],
			[2, false],
			[3, false],
			[4, true],
		]);
		expect(dropsSelectedCount(entries)).toEqual({ selected: 1, total: 2 });
		expect(dropsSelectableIds(entries)).toEqual([3, 4]);
	});

	it('tags a dual wielder’s one-hander for both hands and a two-hander as 2H', () => {
		const tags = (i: UIItem, context = DUAL) => list([i], context).items[0].tags;
		expect(tags(weapon(1, 'One', HandType.HandTypeOneHand))).toEqual(['mh', 'oh']);
		expect(tags(weapon(2, 'Main', HandType.HandTypeMainHand))).toEqual(['mh']);
		expect(tags(weapon(3, 'Off', HandType.HandTypeOffHand))).toEqual(['oh']);
		expect(tags(weapon(4, 'Two', HandType.HandTypeTwoHand))).toEqual(['2h']);
		const ring = item({ id: 5, name: 'Ring', type: ItemType.ItemTypeFinger, armorType: ArmorType.ArmorTypeUnknown });
		const trinket = item({ id: 6, name: 'Trinket', type: ItemType.ItemTypeTrinket, armorType: ArmorType.ArmorTypeUnknown });
		expect(tags(ring)).toEqual([]);
		expect(tags(trinket)).toEqual([]);
		expect(tags(item({ id: 7, name: 'Chest' }))).toEqual([]);
	});

	it('tags a one-hander for the main hand only when the player cannot dual wield', () => {
		const single = ctx({ hands: { canDualWield: false, splitsOffHand: false } });
		expect(list([weapon(1, 'One', HandType.HandTypeOneHand)], single).items[0].tags).toEqual(['mh']);
	});

	it('groups by slot in slot order, weapons together for a dual wielder', () => {
		const groups = dropsItemsBySlot(
			list([weapon(1, 'Sword', HandType.HandTypeOneHand), item({ id: 2, name: 'Chest' }), weapon(3, 'Two', HandType.HandTypeTwoHand)]),
		);
		expect(groups.map(g => [g.slot, g.items.map(i => i.item.id)])).toEqual([
			[BulkSimItemSlot.ItemSlotChest, [2]],
			[BulkSimItemSlot.ItemSlotHandWeapon, [1, 3]],
		]);
	});

	describe('with the hand items of a tank', () => {
		const HANDS = [
			weapon(1, 'One', HandType.HandTypeOneHand),
			weapon(2, 'Shield', HandType.HandTypeOffHand, WeaponType.WeaponTypeShield),
			weapon(3, 'Off', HandType.HandTypeOffHand, WeaponType.WeaponTypeOffHand),
			weapon(4, 'Two', HandType.HandTypeTwoHand),
			item({ id: 5, name: 'Bow', type: ItemType.ItemTypeRanged, armorType: ArmorType.ArmorTypeUnknown }),
		];
		const SPLIT = ctx({ playerSpec: PlayerSpecs.ProtectionWarrior, hands: { canDualWield: true, splitsOffHand: true } });
		const bySlot = (context: DropsItemContext) => dropsItemsBySlot(list(HANDS, context)).map(g => [g.slot, g.items.map(i => i.item.id)]);

		it('groups the items only the off hand holds under Off Hand, after Weapons and before Ranged, where the off hand splits', () => {
			expect(bySlot(SPLIT)).toEqual([
				[BulkSimItemSlot.ItemSlotHandWeapon, [1, 4]],
				[BulkSimItemSlot.ItemSlotOffHand, [3, 2]],
				[BulkSimItemSlot.ItemSlotRanged, [5]],
			]);
			expect(dropsRailGroups(list(HANDS, SPLIT), 'slot', []).map(group => group.key)).toEqual([
				DROPS_RAIL_ALL,
				...[BulkSimItemSlot.ItemSlotHandWeapon, BulkSimItemSlot.ItemSlotOffHand, BulkSimItemSlot.ItemSlotRanged].map(dropsSlotRailKey),
			]);
		});

		it('keeps every hand item under Weapons, after Ranged, for a dual wielder whose off hand does not split', () => {
			expect(bySlot(DUAL)).toEqual([
				[BulkSimItemSlot.ItemSlotRanged, [5]],
				[BulkSimItemSlot.ItemSlotHandWeapon, [3, 1, 2, 4]],
			]);
		});
	});

	it('groups by source in tree order and lists an item under each selected source', () => {
		const items = [TWO_SOURCE, item({ id: 51, name: 'Another' })];
		const leaves = dropsItemsBySourceParent(list(items), dropsSourceTree(items, NAMES), NAMES).flatMap(parent => parent.leaves);
		expect(leaves.map(g => [g.key, g.label.label, g.items.map(i => i.item.id)])).toEqual([
			['drop:3713:16808', 'Warchief Kargath Bladefist', [50]],
			['drop:3714:16807', 'Grand Warlock Nethekurse', [51, 50]],
		]);
	});

	it('gathers the source groups under the node that holds them, each item once per node', () => {
		const items = [TWO_SOURCE, item({ id: 51, name: 'Another', sources: [dropSource(3714, 16807), dropSource(3714, 16808)] })];
		const parents = dropsItemsBySourceParent(list(items, DUAL, new Set([...BOTH, 'drop:3714:16808'])), dropsSourceTree(items, NAMES), NAMES);
		expect(parents.map(p => [p.label, p.leaves.map(leaf => leaf.key), p.items.map(i => i.item.id)])).toEqual([
			['The Blood Furnace', ['drop:3713:16808'], [50]],
			['The Shattered Halls', ['drop:3714:16807', 'drop:3714:16808'], [51, 50]],
		]);
	});
});

describe('dropsPhaseItems', () => {
	it('lists only items at or below the picked phase', () => {
		const items = [1, 2, 3].map(phase => item({ id: phase, name: `P${phase}`, phase }));
		expect(dropsPhaseItems(items, 2).map(i => i.id)).toEqual([1, 2]);
	});
});

describe('dropsFactionItems', () => {
	it('keeps an Alliance player off Horde-only items and Horde quest, vendor, reputation and PvP sources', () => {
		const HORDE_ONLY = item({ id: 1, name: 'H', factionRestriction: UIItem_FactionRestriction.HORDE_ONLY });
		const MIXED = item({ id: 2, name: 'M', sources: [quest(Faction.Horde), rep(Faction.Horde), soldBy(Faction.Alliance)] });
		const HORDE_QUEST_ONLY = item({ id: 3, name: 'Q', sources: [quest(Faction.Horde)] });
		const HORDE_REP_ONLY = item({ id: 4, name: 'R', sources: [rep(Faction.Horde)] });
		const HORDE_RANK_GEAR = item({ id: 7, name: 'RG', sources: [rankGear(Faction.Horde)] });
		const NEUTRAL = item({ id: 5, name: 'N', sources: [quest(Faction.Unknown), rep(Faction.Unknown), crafted(), dropSource(3714, 16807)] });
		const ALLIANCE_ONLY = item({ id: 6, name: 'A', factionRestriction: UIItem_FactionRestriction.ALLIANCE_ONLY });
		expect(
			dropsFactionItems([HORDE_ONLY, MIXED, HORDE_QUEST_ONLY, HORDE_REP_ONLY, HORDE_RANK_GEAR, NEUTRAL, ALLIANCE_ONLY], Faction.Alliance).map(i => [
				i.id,
				i.sources.length,
			]),
		).toEqual([
			[MIXED.id, 1],
			[NEUTRAL.id, NEUTRAL.sources.length],
			[ALLIANCE_ONLY.id, ALLIANCE_ONLY.sources.length],
		]);
	});

	it('keeps a Horde player the neutral reputations and off the Alliance ones', () => {
		const NEUTRAL_REP = item({ id: 1, name: 'Neutral', sources: [rep(Faction.Unknown)] });
		const ALLIANCE_REP = item({ id: 2, name: 'Alliance', sources: [rep(Faction.Alliance)] });
		expect(dropsFactionItems([NEUTRAL_REP, ALLIANCE_REP], Faction.Horde)).toEqual([NEUTRAL_REP]);
	});
});

describe('the item level cutoff', () => {
	const RAMPARTS = 3562;
	const SHATTERED_HALLS = 3714;
	const KARAZHAN = 3457;
	const NAXXRAMAS = 3456;
	const db = { getZone: (id: number) => UIZone.create({ id, expansion: id === NAXXRAMAS ? Expansion.ExpansionVanilla : Expansion.ExpansionTbc }) };
	const heroicDrop = (zoneId: number, npcId: number) => dropSource(zoneId, npcId, DungeonDifficulty.DifficultyHeroic);
	const kept = (items: UIItem[]) => dropsLevelItems(items, dropsDungeonIlvls(items, db)).map(i => [i.id, i.sources]);

	it('rates each difficulty of a TBC dungeon by its best drop, at the base item level', () => {
		const upgraded = item({ id: 3, name: 'Upgraded', ilvl: 141, sources: [dropSource(SHATTERED_HALLS, 1)] });
		upgraded.scalingOptions = { 0: ScalingItemProperties.create({ ilvl: 115 }) };
		const items = [
			item({ id: 1, name: 'Low', ilvl: 85, sources: [dropSource(RAMPARTS, 1)] }),
			item({ id: 2, name: 'High', ilvl: 117, sources: [heroicDrop(RAMPARTS, 1), dropSource(KARAZHAN, 2), dropSource(NAXXRAMAS, 3)] }),
			upgraded,
		];
		expect(dropsDungeonIlvls(items, db)).toEqual(
			new Map([
				[`drop:${RAMPARTS}`, 85],
				[`heroic:${RAMPARTS}`, 117],
				[`drop:${SHATTERED_HALLS}`, 115],
			]),
		);
	});

	it('leaves out a dungeon whose best drop is below 100 and keeps its Heroic, an item of both keeping the Heroic source', () => {
		const normal = item({ id: 1, name: 'Normal', ilvl: 99, sources: [dropSource(RAMPARTS, 17306)] });
		const both = item({ id: 2, name: 'Both', ilvl: 85, sources: [dropSource(RAMPARTS, 17306), heroicDrop(RAMPARTS, 17306)] });
		const heroic = item({ id: 3, name: 'Heroic', ilvl: 100, sources: [heroicDrop(RAMPARTS, 17537)] });
		expect(kept([normal, both, heroic])).toEqual([
			[2, [heroicDrop(RAMPARTS, 17306)]],
			[3, heroic.sources],
		]);
	});

	it('leaves out an older raid whatever drops there', () => {
		expect(kept([item({ id: 1, name: 'Old', ilvl: 115, sources: [dropSource(NAXXRAMAS, 15990)] })])).toEqual([]);
	});

	it('keeps a world drop, quest reward, crafted, reputation or vendor source only on an item of level 100', () => {
		const sources = [dropSource(0, 1), quest(Faction.Unknown), crafted(), rep(Faction.Unknown), soldBy(Faction.Unknown)];
		const items = sources.flatMap((source, index) => [
			item({ id: 10 + index, name: `Low ${index}`, ilvl: 99, sources: [source] }),
			item({ id: 20 + index, name: `High ${index}`, ilvl: 100, sources: [source] }),
		]);
		expect(kept(items).map(([id]) => id)).toEqual([20, 21, 22, 23, 24]);
	});

	it('keeps a raid drop of any level, and Kael’thas’s temporary weapons not at all', () => {
		const raid = item({ id: 1, name: 'Raid', ilvl: 70, sources: [dropSource(KARAZHAN, 15690), quest(Faction.Unknown)] });
		const temporary = item({ id: 30312, name: 'Infinity Blade', ilvl: 175, sources: [dropSource(3845, 0)] });
		expect(kept([raid, temporary])).toEqual([[1, [raid.sources[0]]]]);
	});
});

describe('dropsTwoHanderSkipped', () => {
	const ONE = weapon(1, 'One', HandType.HandTypeOneHand);
	const MAIN = weapon(2, 'Main', HandType.HandTypeMainHand);
	const OFF = weapon(3, 'Off', HandType.HandTypeOffHand);
	const SHIELD = weapon(4, 'Shield', HandType.HandTypeOffHand, WeaponType.WeaponTypeShield);
	const TWO = weapon(5, 'Two', HandType.HandTypeTwoHand);
	const CHEST = item({ id: 6, name: 'Chest' });
	const WORN_TWO = weapon(7, 'Worn Two', HandType.HandTypeTwoHand);
	const WORN_ONE = weapon(8, 'Worn One', HandType.HandTypeOneHand);
	const wearing = (mainHand: UIItem) => new Gear({ [ItemSlot.ItemSlotMainHand]: new EquippedItem({ item: mainHand }) });
	const ITEMS = [ONE, MAIN, OFF, SHIELD, TWO, CHEST];

	it('under a worn two-hander, skips every one-hander and off-hand item and keeps the two-hander', () => {
		expect(dropsTwoHanderSkipped(list(ITEMS), wearing(WORN_TWO), PlayerSpecs.DpsWarrior)).toBe(4);
	});

	it('leaves out an off-hand weapon the class cannot hold, which makes no candidate in any hand', () => {
		const single = ctx({ playerSpec: PlayerSpecs.RetributionPaladin, hands: { canDualWield: false, splitsOffHand: false } });
		expect(dropsTwoHanderSkipped(list(ITEMS, single), wearing(WORN_TWO), PlayerSpecs.RetributionPaladin)).toBe(3);
	});

	it('counts the selected items only: no worn item, and no item deselected', () => {
		const context = ctx({ wornKeys: wornOf({ id: ONE.id }) });
		const selected = list(ITEMS, context, BOTH, new Set([SHIELD.id]));
		expect(dropsTwoHanderSkipped(selected, wearing(WORN_TWO), PlayerSpecs.DpsWarrior)).toBe(2);
	});

	it('skips nothing under a one-handed main hand or an empty one', () => {
		expect(dropsTwoHanderSkipped(list(ITEMS), wearing(WORN_ONE), PlayerSpecs.DpsWarrior)).toBe(0);
		expect(dropsTwoHanderSkipped(list(ITEMS), new Gear({}), PlayerSpecs.DpsWarrior)).toBe(0);
	});
});
