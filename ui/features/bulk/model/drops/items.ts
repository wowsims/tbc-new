import { Faction, HandType, type ItemRandomSuffix, ItemSlot, ItemSpec, ItemType } from '@generated/proto/common';
import { Expansion, type UIItem, UIItem_FactionRestriction, type UIItemSource } from '@generated/proto/ui';
import { type BulkHands, type BulkSimItemSlot, compareBulkSlots, getBulkItemSlot, getBulkPlayerHands } from '@sim/bulk/utils';
import type { Player } from '@sim/player/player';
import type { PlayerSpec } from '@sim/player/player_spec';
import type { Database } from '@sim/proto/database';
import type { Gear } from '@sim/proto/gear';
import { baseIlvl, canEquipItem, getEligibleItemSlots } from '@sim/proto/items';
import { pushTo } from '@sim/utils/collections';

import { dropCategory, type DropsNames, type DropsSourceLabel, dropsSourceLabel, type DropsSourceNode, dropsZoneId } from './sources';

export interface DropsItemContext {
	playerSpec: PlayerSpec<any>;
	hands: BulkHands;
	phase: number;
	faction: Faction;
	/** The `dropsItemKey` of each worn item. */
	wornKeys: ReadonlySet<string>;
	/** The suffix a random-suffix item is sent with: the one the player's EP weights rate highest. */
	bestSuffix: (item: UIItem) => ItemRandomSuffix | null;
}

/** An item and its random suffix, under any enchant: what tells a worn item from a new one, as `single_change` does. */
export const dropsItemKey = ({ id, randomSuffix }: Pick<ItemSpec, 'id' | 'randomSuffix'>): string => `${id}:${randomSuffix}`;

export const wornItemKeys = (gear: Gear): Set<string> => new Set(gear.asArray().flatMap(equipped => (equipped ? [dropsItemKey(equipped.asSpec())] : [])));

export const dropsItemContext = (player: Player<any>): DropsItemContext => ({
	playerSpec: player.getPlayerSpec(),
	hands: getBulkPlayerHands(player),
	phase: player.sim.getPhase(),
	faction: player.getFaction(),
	wornKeys: wornItemKeys(player.getGear()),
	bestSuffix: item => player.getBestRandomSuffix(item),
});

export const dropsPhaseItems = (items: readonly UIItem[], phase: number): UIItem[] => items.filter(item => item.phase <= phase);

const opensTo = (side: Faction, faction: Faction) => side === Faction.Unknown || side === faction;

const sourceOpensTo = (source: UIItemSource, faction: Faction): boolean => {
	switch (source.source.oneofKind) {
		case 'quest':
			return opensTo(source.source.quest.faction, faction);
		case 'soldBy':
			return opensTo(source.source.soldBy.faction, faction);
		case 'rep':
			return opensTo(source.source.rep.factionId, faction);
		case 'pvp':
			return opensTo(source.source.pvp.faction, faction);
		default:
			return true;
	}
};

// An item keeps the sources `keep` passes, as itself when it keeps them all. An item left with none is dropped.
const keepSources = (items: readonly UIItem[], keep: (item: UIItem, source: UIItemSource) => boolean): UIItem[] => {
	const kept: UIItem[] = [];
	for (const item of items) {
		const sources = item.sources.filter(source => keep(item, source));
		if (sources.length === 0) continue;
		kept.push(sources.length === item.sources.length ? item : { ...item, sources });
	}
	return kept;
};

/** An item kept for `faction` carries only the sources open to it. An item left with none is dropped. */
export const dropsFactionItems = (items: readonly UIItem[], faction: Faction): UIItem[] => {
	const closed = faction === Faction.Horde ? UIItem_FactionRestriction.ALLIANCE_ONLY : UIItem_FactionRestriction.HORDE_ONLY;
	return keepSources(items, (item, source) => (faction === Faction.Unknown || item.factionRestriction !== closed) && sourceOpensTo(source, faction));
};

// Drops lists what a level 70 character still wears. No item holds a required level, so its item level stands in for one.
export const DROPS_MIN_ILVL = 100;

// Kael'thas's weapons, which last only for his fight.
const TEMPORARY_ITEMS: ReadonlySet<number> = new Set([30311, 30312, 30313, 30314, 30316, 30317, 30318]);

/** The key of a dungeon zone's node in the Sources tree, one per difficulty, or null for a source that is no dungeon's drop. */
const dungeonKey = ({ source }: UIItemSource): string | null => {
	if (source.oneofKind !== 'drop') return null;
	const { zoneId, difficulty } = source.drop;
	switch (dropCategory(zoneId, difficulty)) {
		case 'drop_heroic':
			return `heroic:${zoneId}`;
		case 'drop_dungeon':
			return `drop:${zoneId}`;
		default:
			return null;
	}
};

/** The highest item level each TBC dungeon drops, by its node's key: normal and Heroic apart. */
export const dropsDungeonIlvls = (items: readonly UIItem[], db: Pick<Database, 'getZone'>): Map<string, number> => {
	const ilvls = new Map<string, number>();
	for (const item of items) {
		for (const source of item.sources) {
			const key = dungeonKey(source);
			if (key === null || db.getZone(dropsZoneId(key))?.expansion !== Expansion.ExpansionTbc) continue;
			ilvls.set(key, Math.max(ilvls.get(key) ?? 0, baseIlvl(item)));
		}
	}
	return ilvls;
};

/**
 * Every raid drop, every drop of a dungeon whose best one is `DROPS_MIN_ILVL` or above, and any other source only on an
 * item of that level. An item left with no source is dropped. `ilvls` is `dropsDungeonIlvls` of the whole database.
 */
export const dropsLevelItems = (items: readonly UIItem[], ilvls: ReadonlyMap<string, number>): UIItem[] =>
	keepSources(items, (item, source) => {
		if (TEMPORARY_ITEMS.has(item.id)) return false;
		if (source.source.oneofKind === 'drop' && dropCategory(source.source.drop.zoneId, source.source.drop.difficulty) === 'drop_raid') return true;
		const dungeon = dungeonKey(source);
		return (dungeon === null ? baseIlvl(item) : (ilvls.get(dungeon) ?? 0)) >= DROPS_MIN_ILVL;
	});

const suffixFits = (item: UIItem, db: Pick<Database, 'getRandomSuffixById'>): boolean =>
	item.randomSuffixOptions.length === 0 ||
	(item.sources.some(({ source }) => source.oneofKind === 'drop') && item.randomSuffixOptions.some(id => db.getRandomSuffixById(id)));

/** The items that fit a gear slot and that the class can equip. A random-suffix item stays only if it drops and the database holds one of its suffixes. */
export const dropsUsableItems = (items: readonly UIItem[], playerSpec: PlayerSpec<any>, db: Pick<Database, 'getRandomSuffixById'>): UIItem[] =>
	items.filter(item => getEligibleItemSlots(item).length > 0 && canEquipItem(item, playerSpec, undefined) && suffixFits(item, db));

export type DropsSlotTag = 'mh' | 'oh' | '2h';

export interface DropsItem {
	item: UIItem;
	/** `DropsItemContext.bestSuffix` of a random-suffix item, null on any other. */
	randomSuffix: ItemRandomSuffix | null;
	/** The item's selected leaf keys. */
	sourceKeys: readonly string[];
	/** Worn with `randomSuffix`. Worn with another suffix, the item is a new one. */
	worn: boolean;
	/** Deselected by the user. A worn item is never sent whatever this says. */
	excluded: boolean;
	tags: readonly DropsSlotTag[];
	bulkSlot: BulkSimItemSlot;
}

export interface DropsItemList {
	items: readonly DropsItem[];
	/** The hands the items' slot groups follow, which also order the groups. */
	hands: BulkHands;
}

const tagsOf = (item: UIItem, canDualWield: boolean): DropsSlotTag[] => {
	switch (item.type) {
		case ItemType.ItemTypeWeapon:
			switch (item.handType) {
				case HandType.HandTypeTwoHand:
					return ['2h'];
				case HandType.HandTypeOffHand:
					return ['oh'];
				case HandType.HandTypeMainHand:
					return ['mh'];
				default:
					return canDualWield ? ['mh', 'oh'] : ['mh'];
			}
		default:
			return [];
	}
};

const byName = (a: UIItem, b: UIItem) => a.name.localeCompare(b.name);

/** The listed `items` with a selected source. `sourceKeysOf` gives an item's `dropsItemSourceKeys`. */
export const dropsItemList = (
	items: readonly UIItem[],
	selectedKeys: ReadonlySet<string>,
	excluded: ReadonlySet<number>,
	context: DropsItemContext,
	sourceKeysOf: (item: UIItem) => readonly string[],
): DropsItemList => {
	const listed: DropsItem[] = [];
	for (const item of items) {
		const sourceKeys = sourceKeysOf(item).filter(key => selectedKeys.has(key));
		if (sourceKeys.length === 0) continue;
		const randomSuffix = item.randomSuffixOptions.length ? context.bestSuffix(item) : null;
		listed.push({
			item,
			randomSuffix,
			sourceKeys,
			worn: context.wornKeys.has(dropsItemKey({ id: item.id, randomSuffix: randomSuffix?.id ?? 0 })),
			excluded: excluded.has(item.id),
			tags: tagsOf(item, context.hands.canDualWield),
			bulkSlot: getBulkItemSlot(item, getEligibleItemSlots(item)[0], context.hands),
		});
	}
	listed.sort((a, b) => byName(a.item, b.item));
	return { items: listed, hands: context.hands };
};

/** Not excluded and not worn: an item the run sends. */
export const dropsSelected = (entry: DropsItem): boolean => !entry.excluded && !entry.worn;

const dropsItemSpec = (entry: DropsItem): ItemSpec => ItemSpec.create({ id: entry.item.id, randomSuffix: entry.randomSuffix?.id ?? 0 });

export const dropsSelectedItemSpecs = (list: DropsItemList): ItemSpec[] =>
	list.items
		.filter(dropsSelected)
		.map(dropsItemSpec)
		.sort((a, b) => a.id - b.id);

/**
 * The selected items a worn two-hander skips, 0 under any other main hand. An item goes in each slot it fits, as
 * `single_change` places it, and under a worn two-hander only a two-hander makes a candidate: any other item in either
 * hand would leave the other hand empty.
 */
export const dropsTwoHanderSkipped = (list: DropsItemList, gear: Gear, playerSpec: PlayerSpec<any>): number => {
	if (gear.getEquippedItem(ItemSlot.ItemSlotMainHand)?.item.handType !== HandType.HandTypeTwoHand) return 0;
	return list.items.filter(entry => {
		const { item } = entry;
		if (!dropsSelected(entry) || item.handType === HandType.HandTypeTwoHand) return false;
		const slots = getEligibleItemSlots(item).filter(slot => canEquipItem(item, playerSpec, slot));
		return slots.includes(ItemSlot.ItemSlotMainHand) || slots.includes(ItemSlot.ItemSlotOffHand);
	}).length;
};

export const dropsItemsBySlot = (list: DropsItemList): Array<{ slot: BulkSimItemSlot; items: DropsItem[] }> => {
	const bySlot = new Map<BulkSimItemSlot, DropsItem[]>();
	for (const entry of list.items) pushTo(bySlot, entry.bulkSlot, entry);
	const order = compareBulkSlots(list.hands);
	return [...bySlot].map(([slot, items]) => ({ slot, items })).sort((a, b) => order(a.slot, b.slot));
};

interface DropsSourceLeaf {
	key: string;
	label: DropsSourceLabel;
	items: DropsItem[];
}

/** One group per source key the list reaches, in the order `tree`, the Sources tree the list was built from, lists its leaves. */
const dropsItemsBySource = (list: DropsItemList, tree: readonly DropsSourceNode[], names: DropsNames): DropsSourceLeaf[] => {
	const bySource = new Map<string, DropsItem[]>();
	for (const entry of list.items) {
		for (const key of entry.sourceKeys) pushTo(bySource, key, entry);
	}
	return tree
		.flatMap(node => node.leafKeys)
		.filter(key => bySource.has(key))
		.map(key => ({ key, label: dropsSourceLabel(key, names), items: bySource.get(key)! }));
};

export interface DropsSourceParent {
	key: string;
	label: string;
	/** The items of every leaf below, each once, in the list's order. */
	items: DropsItem[];
	leaves: DropsSourceLeaf[];
}

/**
 * The source groups under the tree nodes that hold them, a dungeon over its bosses or a category over its zones, in the
 * tree's order. A node with leaves and deeper nodes both is a parent of its leaves alone.
 */
export const dropsItemsBySourceParent = (list: DropsItemList, tree: readonly DropsSourceNode[], names: DropsNames): DropsSourceParent[] => {
	const leaves = new Map(dropsItemsBySource(list, tree, names).map(leaf => [leaf.key, leaf]));
	const parents: DropsSourceParent[] = [];
	const walk = (node: DropsSourceNode) => {
		const held = node.children.flatMap(child => (child.children.length === 0 && leaves.has(child.key) ? [leaves.get(child.key)!] : []));
		if (held.length > 0) {
			const ids = new Set(held.flatMap(leaf => leaf.items.map(entry => entry.item.id)));
			parents.push({ key: node.key, label: node.label, items: list.items.filter(entry => ids.has(entry.item.id)), leaves: held });
		}
		for (const child of node.children) if (child.children.length > 0) walk(child);
	};
	tree.forEach(walk);
	return parents;
};

/** The selected and the listed items, the worn ones left out of both. */
export const dropsSelectedCount = (items: readonly DropsItem[]): { selected: number; total: number } => ({
	selected: items.filter(dropsSelected).length,
	total: items.filter(entry => !entry.worn).length,
});

/** The ids of the non-worn items, which a box over them selects or deselects. */
export const dropsSelectableIds = (items: readonly DropsItem[]): number[] => items.filter(entry => !entry.worn).map(entry => entry.item.id);
