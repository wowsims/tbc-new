import { dropsItemKey, type DropsItemList, dropsItemList, dropsUsableItems } from '@features/bulk/model/drops/items';
import { dropsItemSourceKeys, type DropsNames, type DropsSourceNode, dropsSourceTree } from '@features/bulk/model/drops/sources';
import { rankEncounterResults } from '@features/bulk/model/results/results';
import { DistributionMetrics, PrecisionMetric } from '@generated/proto/api';
import {
	ArmorType,
	Class,
	Faction,
	HandType,
	ItemQuality,
	type ItemRandomSuffix,
	ItemSlot,
	ItemSpec,
	ItemType,
	Profession,
	WeaponType,
} from '@generated/proto/common';
import { BindType, DungeonDifficulty, Expansion, RepFaction, UIEnchant, type UIItem, UIItem_FactionRestriction, UIItemSource } from '@generated/proto/ui';
import type { BulkEncounterResults, TopGearResult } from '@sim/bulk/types';
import { PlayerSpecs } from '@sim/player/specs';
import type { Database } from '@sim/proto/database';
import { EquippedItem } from '@sim/proto/equipped_item';
import { Gear } from '@sim/proto/gear';
import { REP_FACTION_NAMES } from '@sim/proto/names';
import { CURRENT_ROTATION_SETUP, CURRENT_TALENT_SETUP } from '@testing/storybook/fixtures/bulk-compare';
import { makeUIItem } from '@testing/storybook/fixtures/protos';

export const BOTANICA = 3847;
export const MECHANAR = 3849;
export const KARAZHAN = 3457;

export const WARP_SPLINTER = 17977;
export const SARANNIS = 17976;
export const FREYWINN = 17975;
export const IRON_HAND = 19710;
export const PATHALEON = 19220;
export const MALCHEZAAR = 15690;

const HELLFIRE_PENINSULA = 3483;
const GEERAS = 18525;

const ZONES: Record<number, string> = {
	[BOTANICA]: 'The Botanica',
	[MECHANAR]: 'The Mechanar',
	[KARAZHAN]: 'Karazhan',
	[HELLFIRE_PENINSULA]: 'Hellfire Peninsula',
};

const NPCS: Record<number, string> = {
	[WARP_SPLINTER]: 'Warp Splinter',
	[SARANNIS]: 'Commander Sarannis',
	[FREYWINN]: 'High Botanist Freywinn',
	[IRON_HAND]: 'Gatewatcher Iron-Hand',
	[PATHALEON]: 'Pathaleon the Calculator',
	[MALCHEZAAR]: 'Prince Malchezaar',
};

export const dropsNamesFixture = (): DropsNames => ({
	zone: id => ZONES[id] ?? null,
	npc: id => NPCS[id] ?? null,
	faction: id => REP_FACTION_NAMES[id as RepFaction] ?? null,
});

/** A boss drop, on Normal unless `difficulty` says otherwise. */
export const dropSource = (zoneId: number, npcId: number, difficulty = DungeonDifficulty.DifficultyNormal) =>
	UIItemSource.create({ source: { oneofKind: 'drop', drop: { difficulty, npcId, zoneId, otherName: '', category: '' } } });

const worldDrop = UIItemSource.create({
	source: { oneofKind: 'drop', drop: { difficulty: DungeonDifficulty.DifficultyUnknown, npcId: 0, zoneId: 0, otherName: 'World Drop', category: '' } },
});

const gear = (id: number, name: string, type: ItemType, sources: UIItemSource[], fields: Partial<UIItem> = {}) =>
	makeUIItem({
		id,
		name,
		type,
		icon: 'inv_misc_questionmark',
		armorType: ArmorType.ArmorTypePlate,
		weaponType: WeaponType.WeaponTypeUnknown,
		handType: HandType.HandTypeUnknown,
		quality: ItemQuality.ItemQualityRare,
		phase: 1,
		sources,
		...fields,
	});

const weapon = (id: number, name: string, handType: HandType, sources: UIItemSource[], fields: Partial<UIItem> = {}) =>
	gear(id, name, ItemType.ItemTypeWeapon, sources, { armorType: ArmorType.ArmorTypeUnknown, weaponType: WeaponType.WeaponTypeSword, handType, ...fields });

const DUNGEON_KEYS = [
	...[WARP_SPLINTER, SARANNIS, FREYWINN].map(npcId => `drop:${BOTANICA}:${npcId}`),
	...[IRON_HAND, PATHALEON].map(npcId => `drop:${MECHANAR}:${npcId}`),
];

export const FELSTRIKER = 2001;
export const BLACKBLADE = 2002;
export const WORN_ITEM_ID = 2003;
export const DRACORIAN = 2004;
export const REIVER = 2005;
export const MARK = 2006;
export const DEATH_GRIPS = 2007;
export const DESELECTED_ITEM_ID = DEATH_GRIPS;
export const ALLIANCE_ITEM_ID = 2011;
export const WEARABLE_ITEM_ID = REIVER;

/**
 * What the database holds for the fixture: a two-source weapon, a worn weapon, a class item and a random-suffix item the
 * list leaves out (`dropsDbFixture` holds none of its suffixes), an Alliance-only item, a raid boss and a world drop.
 */
export const dropsItemsFixture = (): UIItem[] => [
	weapon(FELSTRIKER, 'Felstriker', HandType.HandTypeOneHand, [dropSource(BOTANICA, WARP_SPLINTER), dropSource(MECHANAR, IRON_HAND)], {
		quality: ItemQuality.ItemQualityEpic,
		ilvl: 115,
	}),
	weapon(BLACKBLADE, 'Blackblade of Shahram', HandType.HandTypeTwoHand, [dropSource(BOTANICA, SARANNIS)], {
		quality: ItemQuality.ItemQualityEpic,
		ilvl: 115,
	}),
	weapon(WORN_ITEM_ID, 'Blackhand Doomsaw', HandType.HandTypeTwoHand, [dropSource(BOTANICA, WARP_SPLINTER)], { ilvl: 115 }),
	gear(DRACORIAN, 'Dracorian Gauntlets', ItemType.ItemTypeHands, [dropSource(MECHANAR, IRON_HAND)], { ilvl: 115 }),
	gear(REIVER, 'Reiver Claws', ItemType.ItemTypeHands, [dropSource(BOTANICA, FREYWINN)], { ilvl: 110, bindType: BindType.BindTypeOnEquip }),
	gear(MARK, 'Mark of the Dragon Lord', ItemType.ItemTypeFinger, [dropSource(BOTANICA, FREYWINN)], {
		armorType: ArmorType.ArmorTypeUnknown,
		quality: ItemQuality.ItemQualityEpic,
		ilvl: 115,
	}),
	gear(DEATH_GRIPS, 'Death Grips', ItemType.ItemTypeHands, [dropSource(MECHANAR, PATHALEON)], { ilvl: 111 }),
	gear(2008, 'Robe of the Archmage', ItemType.ItemTypeChest, [dropSource(BOTANICA, SARANNIS)], {
		classAllowlist: [Class.ClassMage],
		ilvl: 112,
	}),
	gear(2009, 'Cloak of the Eagle', ItemType.ItemTypeBack, [dropSource(MECHANAR, IRON_HAND)], { randomSuffixOptions: [1, 2], ilvl: 110 }),
	gear(ALLIANCE_ITEM_ID, 'Lionheart Gauntlets', ItemType.ItemTypeHands, [dropSource(BOTANICA, WARP_SPLINTER)], {
		factionRestriction: UIItem_FactionRestriction.ALLIANCE_ONLY,
		ilvl: 115,
	}),
	gear(2010, 'Sulfuras Hand', ItemType.ItemTypeWaist, [dropSource(KARAZHAN, MALCHEZAAR)], { ilvl: 125 }),
	weapon(2012, 'Hand of Edward the Odd', HandType.HandTypeOneHand, [worldDrop], { weaponType: WeaponType.WeaponTypeMace, ilvl: 112 }),
];

/** A database of `items` and `randomSuffixes` that names the zones and bosses as `dropsNamesFixture` does. */
export const dropsDbFixture = (items: readonly UIItem[] = dropsItemsFixture(), randomSuffixes: readonly ItemRandomSuffix[] = []): Database => {
	const names = dropsNamesFixture();
	return {
		getAllItems: () => items,
		getItemById: (id: number) => items.find(item => item.id === id),
		getRandomSuffixById: (id: number) => randomSuffixes.find(suffix => suffix.id === id),
		getZone: (id: number) => ({ name: names.zone(id), expansion: Expansion.ExpansionTbc }),
		getNpc: (id: number) => ({ name: names.npc(id) }),
	} as unknown as Database;
};

const usableItems = () => dropsUsableItems(dropsItemsFixture(), PlayerSpecs.DpsWarrior, dropsDbFixture());

/** The Sources tree of the items the class can use, as the setup builds it. */
export const dropsTreeFixture = (): DropsSourceNode[] => dropsSourceTree(usableItems(), dropsNamesFixture());

const otherSource = (source: UIItemSource['source']) => UIItemSource.create({ source });

/** The Sources tree with a source of every other kind too: a quest reward, two crafted items, a reputation reward and a vendor's item. */
export const dropsAllSourcesTreeFixture = (): DropsSourceNode[] =>
	dropsSourceTree(
		[
			...usableItems(),
			gear(2101, 'Argent Boots', ItemType.ItemTypeFeet, [
				otherSource({ oneofKind: 'quest', quest: { id: 1, name: 'q', zoneId: HELLFIRE_PENINSULA, faction: Faction.Unknown } }),
				otherSource({ oneofKind: 'rep', rep: { repFactionId: RepFaction.RepFactionHonorHold, repLevel: 0, factionId: Faction.Unknown } }),
			]),
			gear(2102, 'Lionheart Helm', ItemType.ItemTypeHead, [
				otherSource({ oneofKind: 'crafted', crafted: { profession: Profession.Blacksmithing, spellId: 0 } }),
			]),
			gear(2103, 'Devilsaur Gauntlets', ItemType.ItemTypeHands, [
				otherSource({ oneofKind: 'crafted', crafted: { profession: Profession.Leatherworking, spellId: 0 } }),
			]),
			gear(2104, 'Merchant Belt', ItemType.ItemTypeWaist, [
				otherSource({ oneofKind: 'soldBy', soldBy: { npcId: GEERAS, npcName: "G'eras", zoneId: 0, faction: Faction.Unknown } }),
			]),
		],
		dropsNamesFixture(),
	);

/**
 * Every dungeon boss selected and the raid not: the worn weapon, a boss's deselected item, two items the list leaves
 * out and an item from two selected sources.
 */
export const dropsItemListFixture = (): DropsItemList => {
	const selectedKeys = new Set(DUNGEON_KEYS);
	return dropsItemList(
		usableItems().filter(item => item.id !== 2010),
		selectedKeys,
		new Set([DESELECTED_ITEM_ID]),
		{
			playerSpec: PlayerSpecs.DpsWarrior,
			hands: { canDualWield: true, splitsOffHand: false },
			phase: 1,
			faction: Faction.Alliance,
			wornKeys: new Set([dropsItemKey(ItemSpec.create({ id: WORN_ITEM_ID }))]),
			bestSuffix: () => null,
		},
		item => dropsItemSourceKeys(item, dropsNamesFixture()),
	);
};

/** The Sources tree with the dungeon bosses selected. */
export const dropsSelectedKeysFixture = (): ReadonlySet<string> => new Set(DUNGEON_KEYS);

export const DROPS_CURRENT_DPS = 750;
export const DROPS_ITERATIONS = 10_000;

export const dropsMetrics = (avg: number, n = DROPS_ITERATIONS, stdev = 100) => DistributionMetrics.create({ avg, stdev, aggregatorData: { n, sumSq: 0 } });

/** `base` with each slot of `changes` holding its item, or emptied by null. */
export const wearingFrom =
	(base: Gear) =>
	(changes: Partial<Record<ItemSlot, UIItem | null>>): Gear =>
		new Gear({
			...base.asMap(),
			...Object.fromEntries(Object.entries(changes).map(([slot, item]) => [slot, item ? new EquippedItem({ item }) : null])),
		});

/**
 * A finished Drops run with the dungeon bosses selected, for a warrior wearing Blackhand Doomsaw. Reiver Claws, a row the
 * cache held from another run, has an average below the current gear's but a paired difference of +3, an upgrade.
 */
export const dropsResultsFixture = (): { dropsResults: BulkEncounterResults[]; dropsRunSources: string[] } => {
	const items = new Map(dropsItemsFixture().map(item => [item.id, item]));
	const equipped = (id: number) => new EquippedItem({ item: items.get(id)! });
	const ring = (id: number) => new EquippedItem({ item: makeUIItem({ id, name: `Band ${id}`, type: ItemType.ItemTypeFinger, sources: [] }) });
	const currentGear = new Gear({
		[ItemSlot.ItemSlotMainHand]: equipped(WORN_ITEM_ID),
		[ItemSlot.ItemSlotFinger1]: ring(2101),
		[ItemSlot.ItemSlotFinger2]: ring(2102),
	});
	const row = (slot: ItemSlot, id: number, avg: number, extra: Partial<TopGearResult> = {}): TopGearResult => ({
		gear: currentGear.withEquippedItem(slot, equipped(id)),
		dpsMetrics: dropsMetrics(avg),
		pairedErrorToBaseline: 1,
		pairedDiffToBaseline: avg - DROPS_CURRENT_DPS,
		...extra,
	});
	const results = rankEncounterResults(
		[
			{
				reference: true,
				talents: CURRENT_TALENT_SETUP,
				rotation: CURRENT_ROTATION_SETUP,
				settings: null,
				setups: null,
				result: {
					referenceDpsMetrics: dropsMetrics(DROPS_CURRENT_DPS),
					topGearResults: [
						row(ItemSlot.ItemSlotMainHand, FELSTRIKER, 780, { tieGroup: 1 }),
						row(ItemSlot.ItemSlotFinger1, MARK, 765, { tieGroup: 2 }),
						row(ItemSlot.ItemSlotFinger2, MARK, 762.1, { tieGroup: 3 }),
						row(ItemSlot.ItemSlotMainHand, BLACKBLADE, 748, { tieGroup: 4 }),
						row(ItemSlot.ItemSlotHands, REIVER, 749, { pairedDiffToBaseline: 3 }),
						row(ItemSlot.ItemSlotHands, DRACORIAN, 745, {
							pairedErrorToBaseline: 2,
							gear: currentGear.withEquippedItem(
								ItemSlot.ItemSlotHands,
								new EquippedItem({
									item: items.get(DRACORIAN)!,
									enchant: UIEnchant.create({ effectId: 2564, name: 'Enchant Gloves - Greater Agility' }),
								}),
							),
						}),
					],
					baseline: null,
					skippedByConstraints: 0,
					checkedByConstraints: 0,
					iterations: DROPS_ITERATIONS,
					metrics: {},
				},
			},
		],
		currentGear,
		0,
		PrecisionMetric.PrecisionMetricDps,
	);
	return {
		dropsResults: [{ name: '', isCurrent: true, duration: 180, durationVariation: 5, results }],
		dropsRunSources: [...dropsSelectedKeysFixture()].sort(),
	};
};
