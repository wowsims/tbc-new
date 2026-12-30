import type { BulkResultRowViewProps } from '@features/bulk/components/BulkResults/BulkResultRow';
import type { DropsItemLabelProps } from '@features/bulk/components/DropsItemLabel';
import type { DropsSourceCardViewProps } from '@features/bulk/components/DropsSourceCard';
import { dropsItemKey, type DropsItemList, dropsItemList, dropsUsableItems } from '@features/bulk/model/drops/items';
import { dropsItemSourceKeys, type DropsNames, type DropsQuickPick, type DropsSourceNode, dropsSourceTree } from '@features/bulk/model/drops/sources';
import { rankEncounterResults } from '@features/bulk/model/results/results';
import { BulkMetricResult, DistributionMetrics, PrecisionMetric } from '@generated/proto/api';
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

import { CURRENT_ROTATION_SETUP, CURRENT_TALENT_SETUP } from './bulk-compare';
import { makeUIItem } from './protos';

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

export const THORN = 28345;
export const CHAMPION = 28429;
export const WORN_ITEM_ID = 28367;
export const MAIDEN = 28518;
export const ARMWRAPS = 28317;
export const RING = 28757;
export const HANDGUARDS = 32076;
export const DESELECTED_ITEM_ID = HANDGUARDS;
export const ALLIANCE_ITEM_ID = 32072;
export const WEARABLE_ITEM_ID = ARMWRAPS;

/**
 * The items are TBC's own, listed under a boss or source that gives them where the cases allow. Arranged for the cases:
 * Iron-Hand's rows, the dagger's second source, Lionheart Champion, Freywinn's ring, the rep source of the greaves,
 * armor types, item levels, and the faction and class limits.
 *
 * What the database holds for the fixture: a two-source weapon, a worn weapon, a class item and a random-suffix item the
 * list leaves out (`dropsDbFixture` holds none of its suffixes), an Alliance-only item, a raid boss and a world drop.
 */
export const dropsItemsFixture = (): UIItem[] => [
	weapon(THORN, "Warp Splinter's Thorn", HandType.HandTypeOneHand, [dropSource(BOTANICA, WARP_SPLINTER), dropSource(MECHANAR, IRON_HAND)], {
		weaponType: WeaponType.WeaponTypeDagger,
		quality: ItemQuality.ItemQualityEpic,
		ilvl: 115,
	}),
	weapon(CHAMPION, 'Lionheart Champion', HandType.HandTypeTwoHand, [dropSource(BOTANICA, SARANNIS)], {
		quality: ItemQuality.ItemQualityEpic,
		ilvl: 115,
	}),
	weapon(WORN_ITEM_ID, 'Greatsword of Forlorn Visions', HandType.HandTypeTwoHand, [dropSource(BOTANICA, WARP_SPLINTER)], { ilvl: 115 }),
	gear(MAIDEN, 'Iron Gauntlets of the Maiden', ItemType.ItemTypeHands, [dropSource(MECHANAR, IRON_HAND)], { ilvl: 115 }),
	gear(ARMWRAPS, 'Energis Armwraps', ItemType.ItemTypeHands, [dropSource(BOTANICA, FREYWINN)], { ilvl: 110, bindType: BindType.BindTypeOnEquip }),
	gear(RING, 'Ring of a Thousand Marks', ItemType.ItemTypeFinger, [dropSource(BOTANICA, FREYWINN)], {
		armorType: ArmorType.ArmorTypeUnknown,
		quality: ItemQuality.ItemQualityEpic,
		ilvl: 115,
	}),
	gear(HANDGUARDS, 'Handguards of the Steady', ItemType.ItemTypeHands, [dropSource(MECHANAR, PATHALEON)], { ilvl: 111 }),
	gear(28304, 'Prismatic Mittens of Mending', ItemType.ItemTypeHands, [dropSource(BOTANICA, SARANNIS)], {
		classAllowlist: [Class.ClassMage],
		ilvl: 112,
	}),
	gear(25041, "Ambusher's Cloak", ItemType.ItemTypeBack, [dropSource(MECHANAR, IRON_HAND)], { randomSuffixOptions: [1, 2], ilvl: 110 }),
	gear(ALLIANCE_ITEM_ID, 'Gauntlets of Dissension', ItemType.ItemTypeHands, [dropSource(BOTANICA, WARP_SPLINTER)], {
		factionRestriction: UIItem_FactionRestriction.ALLIANCE_ONLY,
		ilvl: 115,
	}),
	gear(28763, 'Jade Ring of the Everliving', ItemType.ItemTypeFinger, [dropSource(KARAZHAN, MALCHEZAAR)], { ilvl: 125 }),
	weapon(25127, "Knight's War Hammer", HandType.HandTypeOneHand, [worldDrop], { weaponType: WeaponType.WeaponTypeMace, ilvl: 112 }),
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

/** The Sources tree with a source of every other kind too: a quest reward, two crafted items, a reputation reward, a vendor's item and arena gear. */
export const dropsAllSourcesTreeFixture = (): DropsSourceNode[] =>
	dropsSourceTree(
		[
			...usableItems(),
			gear(25593, 'Windroc Greaves', ItemType.ItemTypeFeet, [
				otherSource({ oneofKind: 'quest', quest: { id: 1, name: 'q', zoneId: HELLFIRE_PENINSULA, faction: Faction.Unknown } }),
				otherSource({ oneofKind: 'rep', rep: { repFactionId: RepFaction.RepFactionHonorHold, repLevel: 0, factionId: Faction.Unknown } }),
			]),
			gear(23516, 'Flamebane Helm', ItemType.ItemTypeHead, [
				otherSource({ oneofKind: 'crafted', crafted: { profession: Profession.Blacksmithing, spellId: 0 } }),
			]),
			gear(25685, 'Fel Leather Gloves', ItemType.ItemTypeHands, [
				otherSource({ oneofKind: 'crafted', crafted: { profession: Profession.Leatherworking, spellId: 0 } }),
			]),
			gear(33279, 'Iron-tusk Girdle', ItemType.ItemTypeWaist, [
				otherSource({ oneofKind: 'soldBy', soldBy: { npcId: GEERAS, npcName: "G'eras", zoneId: 0, faction: Faction.Unknown } }),
			]),
			gear(24546, "Gladiator's Plate Shoulders", ItemType.ItemTypeShoulder, [
				otherSource({ oneofKind: 'pvp', pvp: { season: 1, honorGear: false, faction: Faction.Unknown } }),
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
		usableItems().filter(item => item.id !== 28763),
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

export const dropsQuickPicksFixture = (): DropsQuickPick[] => [
	{ id: `drop:${KARAZHAN}`, label: 'Karazhan', keys: [] },
	{ id: 'heroic_dungeons', label: 'Heroic dungeons', keys: [] },
	{ id: 'all_dungeons', label: 'All dungeons', keys: [] },
	{ id: 'world_drops', label: 'World drops', keys: [] },
];

export const DROPS_CURRENT_DPS = 750;
export const DROPS_ITERATIONS = 10_000;

export const dropsMetrics = (avg: number, n = DROPS_ITERATIONS, stdev = 100) => DistributionMetrics.create({ avg, stdev, aggregatorData: { n, sumSq: 0 } });

/** A metric the run did not rank on, `diff` from the baseline at a paired error of `error`. */
export const dropsOtherMetric = (metric: PrecisionMetric, avg: number, diff = 0, error = 0, n = DROPS_ITERATIONS) =>
	BulkMetricResult.create({ metric, distribution: dropsMetrics(avg, n), pairedDiffToBaseline: diff, pairedErrorToBaseline: error });

/** `base` with each slot of `changes` holding its item, or emptied by null. */
export const wearingFrom =
	(base: Gear) =>
	(changes: Partial<Record<ItemSlot, UIItem | null>>): Gear =>
		new Gear({
			...base.asMap(),
			...Object.fromEntries(Object.entries(changes).map(([slot, item]) => [slot, item ? new EquippedItem({ item }) : null])),
		});

/**
 * A finished Drops run with the dungeon bosses selected, for a warrior wearing Greatsword of Forlorn Visions. Energis Armwraps,
 * a row the cache held from another run, has an average below the current gear's but a paired difference of +3, an upgrade.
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
						row(ItemSlot.ItemSlotMainHand, THORN, 780, { tieGroup: 1 }),
						row(ItemSlot.ItemSlotFinger1, RING, 765, { tieGroup: 2 }),
						row(ItemSlot.ItemSlotFinger2, RING, 762.1, { tieGroup: 3 }),
						row(ItemSlot.ItemSlotMainHand, CHAMPION, 748, { tieGroup: 4 }),
						row(ItemSlot.ItemSlotHands, ARMWRAPS, 749, { pairedDiffToBaseline: 3 }),
						row(ItemSlot.ItemSlotHands, MAIDEN, 745, {
							pairedErrorToBaseline: 2,
							gear: currentGear.withEquippedItem(
								ItemSlot.ItemSlotHands,
								new EquippedItem({
									item: items.get(MAIDEN)!,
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

const PCT_DELTA = (text: string, tone: 'positive' | 'negative' | null) => ({ text, tone });

/** The Sources view's cards: a top card, a card with a worn item, and one with no upgrade. */
export const dropsCardsFixture = (): DropsSourceCardViewProps[] => {
	const items = new Map(dropsItemsFixture().map(item => [item.id, item]));
	// The database's item with its own icon, and its name.
	const entry = (id: number, icon: string) => ({ itemId: id, item: { ...items.get(id)!, icon }, randomSuffix: null, name: items.get(id)!.name });
	const base = { filtering: false, onFilter: () => {} };
	return [
		{
			...base,
			rank: 1,
			label: { label: 'Warp Splinter', detail: 'The Botanica' },
			strip: [
				{ ...entry(THORN, 'inv_weapon_shortblade_57'), gainPct: 4, upgrade: true },
				{ ...entry(WORN_ITEM_ID, 'inv_sword_58'), gainPct: null, upgrade: false },
			],
			best: { value: 780, pct: 4 },
			upgrades: 1,
			total: 2,
		},
		{
			...base,
			rank: 2,
			label: { label: 'High Botanist Freywinn', detail: 'The Botanica' },
			strip: [
				{ ...entry(RING, 'inv_jewelry_ring_ahnqiraj_05'), gainPct: 2, upgrade: true },
				{ ...entry(ARMWRAPS, 'inv_gauntlets_19'), gainPct: 0.4, upgrade: true },
			],
			best: { value: 765, pct: 2 },
			upgrades: 2,
			total: 2,
		},
		{
			...base,
			rank: null,
			label: { label: 'Commander Sarannis', detail: 'The Botanica' },
			strip: [{ ...entry(CHAMPION, 'inv_sword_2h_blacksmithing_02'), gainPct: -0.27, upgrade: false }],
			best: null,
			upgrades: 0,
			total: 1,
		},
	];
};

/** A Drops result row's view props, and the label of the item it adds, which is null on the current gear's row. */
export type DropsRowFixture = Pick<BulkResultRowViewProps, 'avg' | 'plusMinus' | 'isBase' | 'delta' | 'significance'> & {
	label: DropsItemLabelProps | null;
};

/** The Items view's rows: items upgrading in a slot, a small gain above the current gear's row, the current gear's row and a loss. A row paired with the current gear shows its DPS plus the paired gain, ± the paired error. */
export const dropsRowsFixture = (): DropsRowFixture[] => {
	const items = new Map(dropsItemsFixture().map(item => [item.id, item]));
	const equipped = (id: number) => new EquippedItem({ item: items.get(id)! });
	const base = { isBase: false, significance: 'Difference is significantly different (Z = 30.000).' };
	return [
		{
			...base,
			label: { item: equipped(THORN), slot: 'Main Hand', sources: ['Warp Splinter', 'Gatewatcher Iron-Hand'] },
			avg: 780,
			plusMinus: 2,
			delta: PCT_DELTA('+30.00 (4.00%)', 'positive'),
		},
		{
			...base,
			label: { item: equipped(RING), slot: 'Finger 1', sources: ['High Botanist Freywinn'] },
			avg: 765,
			plusMinus: 2,
			delta: PCT_DELTA('+15.00 (2.00%)', 'positive'),
		},
		{
			...base,
			label: { item: equipped(ARMWRAPS), slot: 'Hands', sources: ['High Botanist Freywinn'] },
			avg: 753,
			plusMinus: 2,
			delta: PCT_DELTA('+3.00 (0.40%)', 'positive'),
		},
		{ ...base, isBase: true, label: null, avg: 750, plusMinus: 2, delta: PCT_DELTA('+0.00 (0.00%)', null), significance: '' },
		{
			...base,
			label: { item: equipped(MAIDEN), slot: 'Hands', sources: ['Gatewatcher Iron-Hand'] },
			avg: 745,
			plusMinus: 4,
			delta: PCT_DELTA('-5.00 (0.67%)', 'negative'),
			significance: 'Difference is significantly different (Z = 2.500).',
		},
	];
};
