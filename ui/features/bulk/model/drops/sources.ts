import { Profession } from '@generated/proto/common';
import { DungeonDifficulty, type RepFaction, type UIItem, type UIItemSource } from '@generated/proto/ui';
import i18n from '@i18n/config';
import { translatePvpSource } from '@i18n/localization';
import type { Database } from '@sim/proto/database';
import { professionNames, REP_FACTION_NAMES } from '@sim/proto/names';
import { isRaidZone } from '@sim/proto/raids';
import { pushTo } from '@sim/utils/collections';

/**
 * Raids, Dungeons and a world drop with no zone share the `drop:` leaf keys. A boss drops other loot in a Heroic dungeon,
 * so those have `heroic:` keys, and a drop out in a zone has a `world:` key.
 */
export type DropsCategory = 'drop_dungeon' | 'drop_heroic' | 'drop_raid' | 'drop_world' | 'quest' | 'crafted' | 'rep' | 'soldBy' | 'pvp';

export interface DropsNames {
	zone: (id: number) => string | null;
	npc: (id: number) => string | null;
	faction: (id: number) => string | null;
}

export const dropsNamesOf = (db: Database): DropsNames => ({
	zone: id => db.getZone(id)?.name ?? null,
	npc: id => db.getNpc(id)?.name ?? null,
	faction: id => REP_FACTION_NAMES[id as RepFaction] ?? null,
});

const CATEGORIES: readonly DropsCategory[] = ['drop_raid', 'drop_heroic', 'drop_dungeon', 'drop_world', 'quest', 'crafted', 'rep', 'soldBy', 'pvp'];
const DROP_KIND_DIFFICULTY: ReadonlyMap<string, DungeonDifficulty> = new Map([
	['drop', DungeonDifficulty.DifficultyNormal],
	['heroic', DungeonDifficulty.DifficultyHeroic],
	['world', DungeonDifficulty.DifficultyUnknown],
]);
const WORLD_DROP_KEY = 'drop:0:other:World Drop';
const OTHER_QUEST_KEY = 'quest:other';
const BADGE_KEY = 'soldBy:badge';
const HONOR_GEAR_KEY = 'pvp:honor';

// The vendors Drops knows, by what they charge. Their zone would only read "Shattrath City".
const VENDOR_NAMES: Record<string, string> = { badge: 'Badge of Justice', sunmote: 'Sunmote' };
const VENDOR_BY_NPC: ReadonlyMap<number, string> = new Map([
	[18525, 'badge'], // G'eras
	[27667, 'badge'], // Anwehu
	[25977, 'sunmote'], // Yrma
]);

const t = (key: string, options: Record<string, string> = {}) => i18n.t(`bulk_tab.drops.sources.${key}`, options);

const dropKind = (zoneId: number, difficulty: DungeonDifficulty): string => {
	const category = dropCategory(zoneId, difficulty);
	if (category === 'drop_heroic') return 'heroic';
	return category === 'drop_world' && zoneId > 0 ? 'world' : 'drop';
};

/** The leaf key a source counts under, or null for a vendor Drops does not know, for level 60 PvP gear and for a source with nothing to key on. */
const dropsSourceKey = (source: UIItemSource, names: DropsNames): string | null => {
	switch (source.source.oneofKind) {
		case 'drop': {
			const { zoneId, npcId, otherName, difficulty } = source.source.drop;
			const kind = dropKind(zoneId, difficulty);
			if (npcId > 0) return `${kind}:${zoneId}:${npcId}`;
			return otherName ? `${kind}:${zoneId}:other:${otherName}` : null;
		}
		case 'quest': {
			const { zoneId } = source.source.quest;
			return zoneId > 0 && names.zone(zoneId) !== null ? `quest:${zoneId}` : OTHER_QUEST_KEY;
		}
		case 'crafted':
			return `crafted:${source.source.crafted.profession}`;
		case 'rep':
			return `rep:${source.source.rep.repFactionId}`;
		case 'soldBy': {
			const vendor = VENDOR_BY_NPC.get(source.source.soldBy.npcId);
			return vendor ? `soldBy:${vendor}` : null;
		}
		case 'pvp': {
			const { honorGear, season } = source.source.pvp;
			if (honorGear) return HONOR_GEAR_KEY;
			return season > 0 ? `pvp:${season}` : null;
		}
		default:
			return null;
	}
};

/** Each key of the item once, in item order. */
export const dropsItemSourceKeys = (item: UIItem, names: DropsNames): string[] => {
	const keys = new Set<string>();
	for (const source of item.sources) {
		const key = dropsSourceKey(source, names);
		if (key !== null) keys.add(key);
	}
	return [...keys];
};

/** A raid's drops carry the difficulty of a normal dungeon, so the zone tells a raid, not the difficulty. A drop out in a zone has none. */
export const dropCategory = (zoneId: number, difficulty: DungeonDifficulty): DropsCategory => {
	if (isRaidZone(zoneId)) return 'drop_raid';
	if (!(zoneId > 0) || difficulty === DungeonDifficulty.DifficultyUnknown) return 'drop_world';
	return difficulty === DungeonDifficulty.DifficultyHeroic ? 'drop_heroic' : 'drop_dungeon';
};

const keyKind = (key: string): string => key.slice(0, key.indexOf(':'));

/** Whether the key names a drop, on either difficulty or out in the world. */
export const isDropKey = (key: string): boolean => DROP_KIND_DIFFICULTY.has(keyKind(key));

const keyCategory = (key: string): DropsCategory => {
	const difficulty = DROP_KIND_DIFFICULTY.get(keyKind(key));
	return difficulty === undefined ? (keyKind(key) as DropsCategory) : dropCategory(dropsZoneId(key), difficulty);
};

// A dungeon and its bosses have a key for each difficulty, so the Heroic one says which it is.
const difficultyName = (kind: string, name: string): string => (kind === 'heroic' ? t('heroic_zone', { zone: name }) : name);

const zoneLabel = (kind: string, zoneId: number, names: DropsNames): string => difficultyName(kind, names.zone(zoneId) ?? String(zoneId));

export interface DropsSourceLabel {
	label: string;
	/** The zone or the category, under the label. */
	detail: string;
}

export const dropsSourceLabel = (key: string, names: DropsNames): DropsSourceLabel => {
	const [category, first, second] = key.split(':');
	const categoryLabel = () => t(`categories.${category}`);
	const id = Number(first);
	switch (category) {
		case 'drop':
		case 'heroic':
		case 'world': {
			const detail = id > 0 ? zoneLabel(category, id, names) : t('categories.drop_world');
			if (second === 'other') return { label: key === WORLD_DROP_KEY ? t('world_drop') : key.slice(`${category}:${first}:other:`.length), detail };
			return { label: names.npc(Number(second)) ?? `#${second}`, detail };
		}
		case 'quest':
			return { label: key === OTHER_QUEST_KEY ? t('other_quests') : (names.zone(id) ?? String(id)), detail: categoryLabel() };
		case 'crafted':
			return { label: professionNames.get(id as Profession) ?? String(id), detail: categoryLabel() };
		case 'rep':
			return { label: names.faction(id) ?? String(id), detail: categoryLabel() };
		case 'pvp':
			return { label: translatePvpSource({ honorGear: key === HONOR_GEAR_KEY, season: key === HONOR_GEAR_KEY ? 0 : id }), detail: categoryLabel() };
		default:
			return { label: t(`vendors.${first}`), detail: categoryLabel() };
	}
};

/** The source in one line. A drop is its boss, marked when Heroic. Any other source names its category, so a quest zone is not read as a drop zone. */
export const dropsSourceText = (key: string, names: DropsNames): string => {
	const { label, detail } = dropsSourceLabel(key, names);
	return isDropKey(key) ? difficultyName(keyKind(key), label) : `${label} (${detail})`;
};

export interface DropsSourceNode {
	/** A category ('drop_dungeon'), a drop zone ('drop:<zoneId>', 'heroic:<zoneId>' or 'world:<zoneId>') or a leaf key. */
	key: string;
	label: string;
	/** Items under the node, each once. */
	itemIds: readonly number[];
	/** Leaf keys under the node. A leaf lists itself. */
	leafKeys: readonly string[];
	children: readonly DropsSourceNode[];
}

export interface DropsZoneGroup {
	/** The key prefix: drop, heroic, world, quest, soldBy, crafted, rep or pvp. */
	sourceType: string;
	/** English: the zone, the profession, the faction, what the vendor charges, the arena season or 'Honor gear'. */
	name: string;
	keys: string[];
}

/** The keys grouped by zone (drop, heroic, world and quest keys), profession, faction, vendor or PvP gear, in key order. A zoneless key reads as World or Other. */
export const dropsZoneGroups = (keys: readonly string[], names: DropsNames): DropsZoneGroup[] => {
	const groups = new Map<string, DropsZoneGroup>();
	for (const key of keys) {
		const [sourceType, first] = key.split(':');
		const id = Number(first);
		let name: string;
		if (sourceType === 'crafted') name = Profession[id] ?? String(id);
		else if (sourceType === 'rep') name = names.faction(id) ?? String(id);
		else if (sourceType === 'soldBy') name = VENDOR_NAMES[first] ?? first;
		else if (sourceType === 'pvp') name = key === HONOR_GEAR_KEY ? 'Honor gear' : `Arena season ${first}`;
		else if (!(id > 0)) name = sourceType === 'drop' ? 'World' : 'Other';
		else name = `${names.zone(id) ?? id}${sourceType === 'heroic' ? ' (Heroic)' : ''}`;
		const groupKey = `${sourceType}:${first}`;
		const group = groups.get(groupKey);
		if (group) group.keys.push(key);
		else groups.set(groupKey, { sourceType, name, keys: [key] });
	}
	return [...groups.values()];
};

/** The zone of a drop key ('drop:<zoneId>', 'heroic:<zoneId>', 'world:<zoneId>' and the leaves under them), 0 for a drop with no zone. */
export const dropsZoneId = (key: string): number => Number(key.split(':')[1]);

// Ties go by key, so siblings that share a label keep one order whatever items the tree is built from.
const byLabel = (a: DropsSourceNode, b: DropsSourceNode) => a.label.localeCompare(b.label) || a.key.localeCompare(b.key);

const parent = (key: string, label: string, children: DropsSourceNode[]): DropsSourceNode => ({
	key,
	label,
	itemIds: [...new Set(children.flatMap(child => child.itemIds))],
	leafKeys: children.flatMap(child => child.leafKeys),
	children,
});

/** Built from the items the phase lets through. A category with no item is left out. */
export const dropsSourceTree = (items: readonly UIItem[], names: DropsNames): DropsSourceNode[] => {
	const itemsByKey = new Map<string, number[]>();
	for (const item of items) {
		for (const key of dropsItemSourceKeys(item, names)) pushTo(itemsByKey, key, item.id);
	}

	const leaf = (key: string): DropsSourceNode => ({
		key,
		label: dropsSourceLabel(key, names).label,
		itemIds: itemsByKey.get(key)!,
		leafKeys: [key],
		children: [],
	});
	const leavesOf = (category: DropsCategory) => [...itemsByKey.keys()].filter(key => keyCategory(key) === category).map(leaf);
	// A catch-all leaf sorts after the named ones.
	const withLastKey = (leaves: DropsSourceNode[], lastKey: string) => [
		...leaves.filter(l => l.key !== lastKey).sort(byLabel),
		...leaves.filter(l => l.key === lastKey),
	];
	// Zones by name, each with its bosses and then its other drops. A drop with no zone comes after the zones.
	const byZone = (leaves: DropsSourceNode[]) => {
		const zoned = new Map<number, DropsSourceNode[]>();
		const unzoned: DropsSourceNode[] = [];
		for (const node of leaves) {
			const zoneId = dropsZoneId(node.key);
			if (zoneId > 0) pushTo(zoned, zoneId, node);
			else unzoned.push(node);
		}
		const zones = [...zoned].map(([zoneId, nodes]) => {
			const bosses = nodes.filter(n => !n.key.includes(':other:')).sort(byLabel);
			const others = nodes.filter(n => n.key.includes(':other:')).sort(byLabel);
			const kind = keyKind(nodes[0].key);
			return parent(`${kind}:${zoneId}`, zoneLabel(kind, zoneId, names), [...bosses, ...others]);
		});
		return [...zones.sort(byLabel), ...unzoned.sort(byLabel)];
	};

	const tree: DropsSourceNode[] = [];
	for (const category of CATEGORIES) {
		const leaves = leavesOf(category);
		if (leaves.length === 0) continue;
		let children: DropsSourceNode[];
		if (category.startsWith('drop_')) {
			children = byZone(leaves);
		} else if (category === 'quest') {
			children = withLastKey(leaves, OTHER_QUEST_KEY);
		} else {
			children = leaves.sort(byLabel);
		}
		tree.push(parent(category, t(`categories.${category}`), children));
	}
	return tree;
};

export type DropsSelectionState = 'checked' | 'unchecked' | 'mixed';

/** A box over `total` things of which `selected` are selected. None of none reads unchecked. */
export const selectionState = (selected: number, total: number): DropsSelectionState => {
	if (selected === 0) return 'unchecked';
	return selected === total ? 'checked' : 'mixed';
};

export const dropsNodeSelectionState = (node: DropsSourceNode, selectedKeys: ReadonlySet<string>): DropsSelectionState =>
	selectionState(node.leafKeys.filter(key => selectedKeys.has(key)).length, node.leafKeys.length);

/** The stored selection after a node is selected or deselected: sorted, each once, keys not in the tree kept. */
export const dropsSelectionAfter = (selectedKeys: readonly string[], node: Pick<DropsSourceNode, 'leafKeys'>, selected: boolean): string[] => {
	const next = new Set(selectedKeys);
	for (const key of node.leafKeys) {
		if (selected) next.add(key);
		else next.delete(key);
	}
	return [...next].sort();
};

const selectedLeaves = (node: DropsSourceNode, selectedKeys: ReadonlySet<string>): DropsSourceNode[] =>
	node.children.length === 0 ? (selectedKeys.has(node.key) ? [node] : []) : node.children.flatMap(child => selectedLeaves(child, selectedKeys));

interface DropsNodeSelection {
	/** Items under the selected leaves, each once, the `leftOut` ones not counted. */
	items: number;
	leaves: number;
}

export const dropsNodeSelection = (node: DropsSourceNode, selectedKeys: ReadonlySet<string>, leftOut?: ReadonlySet<number>): DropsNodeSelection => {
	const leaves = selectedLeaves(node, selectedKeys);
	const items = new Set(leaves.flatMap(leaf => leaf.itemIds));
	return { items: [...items].filter(id => !leftOut?.has(id)).length, leaves: leaves.length };
};

export interface DropsSourceChip {
	node: DropsSourceNode;
	/** The category of a source with no zone above it. */
	detail: string | null;
	/** What is selected under a partly selected zone, or null when the node is fully selected. */
	selection: DropsNodeSelection | null;
}

/**
 * One chip per fully selected category. Under a category that is partly selected, one chip per zone with a selected
 * source, which counts its selection when the zone is partly selected, and one per selected source with no zone above
 * it. Selected keys the tree does not list give no chip.
 */
export const dropsSourceChips = (tree: readonly DropsSourceNode[], selectedKeys: ReadonlySet<string>): DropsSourceChip[] => {
	const chips: DropsSourceChip[] = [];
	for (const category of tree) {
		const state = dropsNodeSelectionState(category, selectedKeys);
		if (state === 'checked') chips.push({ node: category, detail: null, selection: null });
		if (state !== 'mixed') continue;
		for (const child of category.children) {
			const childState = dropsNodeSelectionState(child, selectedKeys);
			if (childState === 'unchecked') continue;
			chips.push({
				node: child,
				detail: child.children.length === 0 ? category.label : null,
				selection: childState === 'mixed' ? dropsNodeSelection(child, selectedKeys) : null,
			});
		}
	}
	return chips;
};

export const DROPS_SEARCH_MIN_LENGTH = 2;
const DROPS_SEARCH_GROUP_LIMIT = 8;

export interface DropsSearchHit {
	node: DropsSourceNode;
	/** A boss's zone. */
	detail: string | null;
	/** Where the query first sits in the label, as start and end index. */
	match: readonly [number, number];
}

interface DropsSearchGroup {
	category: DropsSourceNode;
	hits: DropsSearchHit[];
}

/** The nodes under a category whose label holds the query, in tree order. A category is never a hit. */
export const dropsSourceSearch = (tree: readonly DropsSourceNode[], query: string): DropsSearchGroup[] => {
	const needle = query.trim().toLowerCase();
	if (needle.length < DROPS_SEARCH_MIN_LENGTH) return [];
	const groups: DropsSearchGroup[] = [];
	for (const category of tree) {
		const hits: DropsSearchHit[] = [];
		const add = (node: DropsSourceNode, detail: string | null) => {
			const start = node.label.toLowerCase().indexOf(needle);
			if (start >= 0) hits.push({ node, detail, match: [start, start + needle.length] });
		};
		for (const child of category.children) {
			add(child, null);
			for (const leaf of child.children) add(leaf, child.label);
		}
		if (hits.length > 0) groups.push({ category, hits: hits.slice(0, DROPS_SEARCH_GROUP_LIMIT) });
	}
	return groups;
};

type DropsQuickPickId = 'heroic_dungeons' | 'all_dungeons' | 'my_professions' | 'reputation' | 'badge' | 'world_drops';

/** A pick of the card's row: a raid's, named as its zone in the tree, or a fixed one. */
export interface DropsQuickPick {
	id: string;
	label: string;
	keys: readonly string[];
}

const fixed = (id: DropsQuickPickId, keys: readonly string[]): DropsQuickPick => ({ id, label: i18n.t(`bulk_tab.drops.setup.quick_picks.${id}`), keys });

/** The quick picks that have a leaf to select, in the card's order. */
export const dropsQuickPicks = (tree: readonly DropsSourceNode[], professions: readonly Profession[]): DropsQuickPick[] => {
	const leavesOf = (category: DropsCategory) => tree.find(node => node.key === category)?.leafKeys ?? [];
	const crafted = new Set(professions.map(profession => `crafted:${profession}`));
	const raids = (tree.find(node => node.key === 'drop_raid')?.children ?? []).map((zone): DropsQuickPick => ({
		id: zone.key,
		label: zone.label,
		keys: zone.leafKeys,
	}));
	const picks: DropsQuickPick[] = [
		...raids,
		fixed('heroic_dungeons', leavesOf('drop_heroic')),
		fixed('all_dungeons', [...leavesOf('drop_heroic'), ...leavesOf('drop_dungeon')]),
		fixed(
			'my_professions',
			leavesOf('crafted').filter(key => crafted.has(key)),
		),
		fixed('reputation', leavesOf('rep')),
		fixed(
			'badge',
			leavesOf('soldBy').filter(key => key === BADGE_KEY),
		),
		fixed('world_drops', leavesOf('drop_world')),
	];
	return picks.filter(pick => pick.keys.length > 0);
};
