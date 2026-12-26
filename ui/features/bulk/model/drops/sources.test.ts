import { Faction, Profession } from '@generated/proto/common';
import { DungeonDifficulty, RepFaction, UIItem, UIItemSource } from '@generated/proto/ui';
import { professionNames } from '@sim/proto/names';
import { describe, expect, it, vi } from 'vitest';

import {
	dropsItemSourceKeys,
	type DropsNames,
	dropsNodeSelection,
	dropsNodeSelectionState,
	dropsQuickPicks,
	dropsSelectionAfter,
	dropsSourceChips,
	dropsSourceLabel,
	type DropsSourceNode,
	dropsSourceSearch,
	dropsSourceTree,
	dropsZoneGroups,
	selectionState,
} from './sources';

vi.mock('@i18n/config', () => ({
	default: {
		t: (key: string, options: { zone?: string; season?: number } = {}) => [key, options.zone ?? options.season].filter(Boolean).join(' '),
	},
}));

const SETUP_PICKS = 'bulk_tab.drops.setup.quick_picks';

const ZONES = new Map([
	[3714, 'The Shattered Halls'],
	[3713, 'The Blood Furnace'],
	[3715, 'The Steamvault'],
	[3562, 'Hellfire Ramparts'],
	[3483, 'Hellfire Peninsula'],
	[3457, 'Karazhan'],
	[3959, 'Black Temple'],
]);
const NPCS = new Map([
	[16807, 'Grand Warlock Nethekurse'],
	[16808, 'Warchief Kargath Bladefist'],
	[17377, "Keli'dan the Breaker"],
	[15690, 'Prince Malchezaar'],
	[15687, 'Moroes'],
	[22917, 'Illidan Stormrage'],
]);
const HONOR_HOLD = RepFaction.RepFactionHonorHold;
const NAMES: DropsNames = {
	zone: id => ZONES.get(id) ?? null,
	npc: id => NPCS.get(id) ?? null,
	faction: id => (id === HONOR_HOLD ? 'Honor Hold' : null),
};

// A drop on Normal, which a raid's drops carry too, unless `difficulty` says otherwise.
const drop = (fields: { zoneId?: number; npcId?: number; otherName?: string; difficulty?: DungeonDifficulty }) =>
	UIItemSource.create({
		source: { oneofKind: 'drop', drop: { difficulty: DungeonDifficulty.DifficultyNormal, npcId: 0, zoneId: 0, otherName: '', category: '', ...fields } },
	});
const heroic = (fields: { zoneId: number; npcId?: number; otherName?: string }) => drop({ ...fields, difficulty: DungeonDifficulty.DifficultyHeroic });
const worldDrop = (fields: { zoneId?: number; npcId?: number; otherName?: string }) => drop({ ...fields, difficulty: DungeonDifficulty.DifficultyUnknown });
const quest = (fields: { zoneId: number; faction?: Faction }) =>
	UIItemSource.create({ source: { oneofKind: 'quest', quest: { id: 1, name: 'q', faction: Faction.Unknown, ...fields } } });
const crafted = (profession: Profession) => UIItemSource.create({ source: { oneofKind: 'crafted', crafted: { profession, spellId: 0 } } });
const rep = (repFactionId: RepFaction) => UIItemSource.create({ source: { oneofKind: 'rep', rep: { repFactionId, repLevel: 0, factionId: Faction.Unknown } } });
const soldBy = (npcId: number) =>
	UIItemSource.create({ source: { oneofKind: 'soldBy', soldBy: { npcId, npcName: 'v', zoneId: 3483, faction: Faction.Unknown } } });
const pvp = (season: number, honorGear = false) => UIItemSource.create({ source: { oneofKind: 'pvp', pvp: { season, honorGear, faction: Faction.Unknown } } });
const GEERAS = 18525;
const ANWEHU = 27667;
const YRMA = 25977;

const item = (id: number, ...sources: UIItemSource[]) => UIItem.create({ id, sources });
const treeNode = (key: string, items: UIItem[] = [item(1, quest({ zoneId: 3483 }), crafted(Profession.Alchemy))]): DropsSourceNode =>
	dropsSourceTree(items, NAMES).find(node => node.key === key)!;

describe('drops source tree', () => {
	it('keys each source kind as the shared contract names them, and a vendor it does not know not at all', () => {
		const keys = (source: UIItemSource) => dropsItemSourceKeys(UIItem.create({ id: 1, sources: [source] }), NAMES);
		expect(keys(drop({ zoneId: 3714, npcId: 16807 }))).toEqual(['drop:3714:16807']);
		expect(keys(drop({ zoneId: 3562, otherName: 'Trash' }))).toEqual(['drop:3562:other:Trash']);
		expect(keys(worldDrop({ otherName: 'World Drop' }))).toEqual(['drop:0:other:World Drop']);
		expect(keys(quest({ zoneId: 3483 }))).toEqual(['quest:3483']);
		expect(keys(quest({ zoneId: -264 }))).toEqual(['quest:other']);
		expect(keys(quest({ zoneId: 99999 }))).toEqual(['quest:other']);
		expect(keys(crafted(Profession.Blacksmithing))).toEqual([`crafted:${Profession.Blacksmithing}`]);
		expect(keys(rep(HONOR_HOLD))).toEqual([`rep:${HONOR_HOLD}`]);
		expect([soldBy(GEERAS), soldBy(ANWEHU), soldBy(YRMA)].map(keys)).toEqual([['soldBy:badge'], ['soldBy:badge'], ['soldBy:sunmote']]);
		expect(keys(soldBy(1))).toEqual([]);
	});

	it('keys arena gear by its season, honor gear of any season as one, and level 60 PvP gear not at all', () => {
		const sources = [pvp(2), pvp(3, true), pvp(0, true), pvp(0)];
		expect(sources.map(source => dropsItemSourceKeys(item(1, source), NAMES))).toEqual([['pvp:2'], ['pvp:honor'], ['pvp:honor'], []]);
	});

	it('lists a drop out in a zone under World drops, by zone and before the zoneless one', () => {
		const tree = dropsSourceTree(
			[
				item(1, worldDrop({ otherName: 'World Drop' })),
				item(2, worldDrop({ zoneId: 3483, npcId: 16808 })),
				item(3, drop({ zoneId: 3714, npcId: 16807 })),
			],
			NAMES,
		);
		expect(tree.map(node => [node.key, node.children.map(child => [child.key, child.label])])).toEqual([
			['drop_dungeon', [['drop:3714', 'The Shattered Halls']]],
			[
				'drop_world',
				[
					['world:3483', 'Hellfire Peninsula'],
					['drop:0:other:World Drop', 'bulk_tab.drops.sources.world_drop'],
				],
			],
		]);
		expect(tree[1].children[0].leafKeys).toEqual(['world:3483:16808']);
	});

	it('keys a boss apart on Normal and Heroic, and a raid drop as a normal one whatever its difficulty', () => {
		const sources = [drop({ zoneId: 3714, npcId: 16808 }), heroic({ zoneId: 3714, npcId: 16808 }), heroic({ zoneId: 3457, npcId: 15690 })];
		expect(dropsItemSourceKeys(UIItem.create({ id: 1, sources }), NAMES)).toEqual(['drop:3714:16808', 'heroic:3714:16808', 'drop:3457:15690']);
	});

	it('lists each key of an item once, in item order', () => {
		const sources = [quest({ zoneId: 3483 }), drop({ zoneId: 3714, npcId: 16807 }), quest({ zoneId: 3483 })];
		expect(dropsItemSourceKeys(UIItem.create({ id: 1, sources }), NAMES)).toEqual(['quest:3483', 'drop:3714:16807']);
	});

	it('groups dungeon drops by zone and boss, and counts each item once', () => {
		const tree = dropsSourceTree(
			[
				item(1, drop({ zoneId: 3714, npcId: 16807 }), drop({ zoneId: 3714, npcId: 16808 })),
				item(2, drop({ zoneId: 3714, otherName: 'Trash' })),
				item(3, drop({ zoneId: 3713, npcId: 17377 })),
			],
			NAMES,
		);
		expect(tree.map(node => node.key)).toEqual(['drop_dungeon']);
		const dungeons = tree[0];
		expect(dungeons.label).toBe('bulk_tab.drops.sources.categories.drop_dungeon');
		expect(dungeons.children.map(node => node.key)).toEqual(['drop:3713', 'drop:3714']);
		const halls = dungeons.children[1];
		expect(halls.itemIds).toEqual([1, 2]);
		expect(halls.leafKeys).toEqual(['drop:3714:16807', 'drop:3714:16808', 'drop:3714:other:Trash']);
		expect(halls.children.map(node => node.label)).toEqual(['Grand Warlock Nethekurse', 'Warchief Kargath Bladefist', 'Trash']);
		expect(dungeons.itemIds).toEqual([3, 1, 2]);
	});

	it('splits drops into Raids, Heroic dungeons, Dungeons and World drops, a zone once per difficulty', () => {
		const tree = dropsSourceTree(
			[
				item(1, drop({ zoneId: 3714, npcId: 16807 }), heroic({ zoneId: 3714, npcId: 16807 })),
				item(2, drop({ zoneId: 3457, npcId: 15690 })),
				item(3, worldDrop({ otherName: 'World Drop' })),
				item(4, heroic({ zoneId: 3714, npcId: 16808 })),
			],
			NAMES,
		);
		expect(tree.map(node => [node.key, node.children.map(child => [child.key, child.label]), node.itemIds])).toEqual([
			['drop_raid', [['drop:3457', 'Karazhan']], [2]],
			['drop_heroic', [['heroic:3714', 'bulk_tab.drops.sources.heroic_zone The Shattered Halls']], [1, 4]],
			['drop_dungeon', [['drop:3714', 'The Shattered Halls']], [1]],
			['drop_world', [['drop:0:other:World Drop', 'bulk_tab.drops.sources.world_drop']], [3]],
		]);
		expect(tree[1].leafKeys).toEqual(['heroic:3714:16807', 'heroic:3714:16808']);
	});

	it('reads a stored drop leaf under its category', () => {
		const tree = dropsSourceTree([item(1, drop({ zoneId: 3714, npcId: 16807 }), drop({ zoneId: 3714, npcId: 16808 }))], NAMES);
		expect(dropsNodeSelectionState(tree[0], new Set(['drop:3714:16807']))).toBe('mixed');
		expect(dropsNodeSelectionState(tree[0].children[0], new Set(['drop:3714:16807', 'drop:3714:16808']))).toBe('checked');
	});

	it('orders the categories and puts the catch-all quest leaf last', () => {
		const tree = dropsSourceTree(
			[
				item(1, soldBy(YRMA), soldBy(GEERAS)),
				item(2, rep(HONOR_HOLD), crafted(Profession.Alchemy)),
				item(3, quest({ zoneId: 99999 }), quest({ zoneId: 3483 }), drop({ zoneId: 3562, otherName: 'Trash' })),
				item(4, pvp(0, true)),
				item(5, pvp(4)),
				item(6, pvp(1)),
			],
			NAMES,
		);
		expect(tree.map(node => node.key)).toEqual(['drop_dungeon', 'quest', 'crafted', 'rep', 'soldBy', 'pvp']);
		expect(tree[1].children.map(node => node.key)).toEqual(['quest:3483', 'quest:other']);
		expect(tree[4].leafKeys).toEqual(['soldBy:badge', 'soldBy:sunmote']);
		expect(tree[5].leafKeys).toEqual(['pvp:1', 'pvp:4', 'pvp:honor']);
	});

	it('leaves out a category no item reaches', () => {
		const tree = dropsSourceTree([item(1, crafted(Profession.Alchemy), soldBy(1))], NAMES);
		expect(tree.map(node => node.key)).toEqual(['crafted']);
		expect(dropsSourceTree([item(2, soldBy(1))], NAMES)).toEqual([]);
	});

	it('reads a node as checked, unchecked or mixed from its leaves', () => {
		const zone = dropsSourceTree([item(1, drop({ zoneId: 3714, npcId: 16807 }), drop({ zoneId: 3714, npcId: 16808 }))], NAMES)[0].children[0];
		expect(dropsNodeSelectionState(zone, new Set())).toBe('unchecked');
		expect(dropsNodeSelectionState(zone, new Set(['drop:3714:16807']))).toBe('mixed');
		expect(dropsNodeSelectionState(zone, new Set(['drop:3714:16807', 'drop:3714:16808', 'quest:3483']))).toBe('checked');
	});

	it('reads a box over nothing as unchecked, and one over some selected things as mixed', () => {
		expect(selectionState(0, 0)).toBe('unchecked');
		expect(selectionState(0, 3)).toBe('unchecked');
		expect(selectionState(2, 3)).toBe('mixed');
		expect(selectionState(3, 3)).toBe('checked');
	});

	it('selects and deselects a whole zone, sorted and each once, keeping the selection of other nodes', () => {
		const zone = dropsSourceTree([item(1, drop({ zoneId: 3714, npcId: 16807 }), drop({ zoneId: 3714, npcId: 16808 }))], NAMES)[0].children[0];
		const selected = dropsSelectionAfter(['quest:3483', 'drop:3714:16808', 'crafted:1'], zone, true);
		expect(selected).toEqual(['crafted:1', 'drop:3714:16807', 'drop:3714:16808', 'quest:3483']);
		expect(dropsSelectionAfter([...selected, 'drop:3714:16807'], zone, false)).toEqual(['crafted:1', 'quest:3483']);
	});

	it('keeps a selected key whose node the tree does not list', () => {
		expect(dropsSelectionAfter(['drop:3457:15690'], treeNode('quest'), true)).toContain('drop:3457:15690');
	});

	it('counts the items and leaves under a node’s selected leaves, each item once', () => {
		const halls = dropsSourceTree(
			[item(1, drop({ zoneId: 3714, npcId: 16807 }), drop({ zoneId: 3714, npcId: 16808 })), item(2, drop({ zoneId: 3714, npcId: 16808 }))],
			NAMES,
		)[0];
		expect(dropsNodeSelection(halls, new Set())).toEqual({ items: 0, leaves: 0 });
		expect(dropsNodeSelection(halls, new Set(['drop:3714:16808']))).toEqual({ items: 2, leaves: 1 });
		expect(dropsNodeSelection(halls, new Set(['drop:3714:16808', 'drop:3714:16807', 'quest:3483']))).toEqual({ items: 2, leaves: 2 });
	});
});

// Raids: Karazhan. Heroic dungeons: the Shattered Halls with one boss.
// Dungeons: the Shattered Halls with two bosses and trash, the Blood Furnace with one boss, the Steamvault and Hellfire Ramparts with their trash.
// Then a quest zone, two professions and a faction.
const wideTree = () =>
	dropsSourceTree(
		[
			item(1, drop({ zoneId: 3714, npcId: 16807 }), drop({ zoneId: 3714, npcId: 16808 })),
			item(2, drop({ zoneId: 3714, otherName: 'Trash' })),
			item(3, drop({ zoneId: 3713, npcId: 17377 })),
			item(4, drop({ zoneId: 3715, otherName: 'Trash' })),
			item(5, drop({ zoneId: 3562, otherName: 'Trash' })),
			item(6, drop({ zoneId: 3457, npcId: 15690 })),
			item(8, heroic({ zoneId: 3714, npcId: 16808 })),
			item(7, quest({ zoneId: 3483 }), crafted(Profession.Alchemy), crafted(Profession.Blacksmithing), rep(HONOR_HOLD)),
		],
		NAMES,
	);
const HALLS = ['drop:3714:16807', 'drop:3714:16808', 'drop:3714:other:Trash'];
const chipsOf = (selectedKeys: string[]) =>
	dropsSourceChips(wideTree(), new Set(selectedKeys)).map(
		({ node, detail, selection }) =>
			`${node.key}${detail ? ` (${detail})` : ''}${selection ? ` ${selection.leaves}/${node.leafKeys.length} items=${selection.items}` : ''}`,
	);

describe('drops source chips', () => {
	it('shows a fully selected category as one chip and nothing for no selection or a key the tree does not list', () => {
		expect(chipsOf([])).toEqual([]);
		expect(chipsOf(['drop:3457:15690', 'drop:9999:1'])).toEqual(['drop_raid']);
		expect(chipsOf(['heroic:3714:16808'])).toEqual(['drop_heroic']);
	});

	it('shows a fully selected zone as one chip, and a partly selected zone as one chip counting its selected leaves and their items', () => {
		expect(chipsOf(HALLS)).toEqual(['drop:3714']);
		expect(chipsOf(HALLS.slice(0, 2))).toEqual(['drop:3714 2/3 items=1']);
		expect(chipsOf(HALLS.slice(1))).toEqual(['drop:3714 2/3 items=2']);
		expect(chipsOf(HALLS.slice(0, 1))).toEqual(['drop:3714 1/3 items=1']);
	});

	it('deselects every selected leaf of a partly selected zone when its chip is removed, keeping the rest of the selection', () => {
		const selectedKeys = ['quest:3483', ...HALLS.slice(0, 2)];
		const [zone] = dropsSourceChips(wideTree(), new Set(selectedKeys));
		expect(zone.node.key).toBe('drop:3714');
		expect(dropsSelectionAfter(selectedKeys, zone.node, false)).toEqual(['quest:3483']);
	});

	it('shows a selected source with no zone above it under its category', () => {
		expect(chipsOf(['quest:3483', `crafted:${Profession.Alchemy}`])).toEqual([
			'quest',
			`crafted:${Profession.Alchemy} (bulk_tab.drops.sources.categories.crafted)`,
		]);
	});

	it('keeps a zone’s Heroic selection apart from its normal one', () => {
		const [, heroicDungeons, dungeons] = wideTree();
		const selectedKeys = new Set(['heroic:3714:16808']);
		expect([heroicDungeons, dungeons].map(node => dropsNodeSelectionState(node, selectedKeys))).toEqual(['checked', 'unchecked']);
	});
});

describe('drops source search', () => {
	const search = (query: string) =>
		dropsSourceSearch(wideTree(), query).map(({ category, hits }) => [
			category.key,
			hits.map(({ node, detail }) => `${node.key}${detail ? ` (${detail})` : ''}`),
		]);

	it('finds zones and bosses by any part of their label, case aside, grouped by category in tree order with a boss’s zone', () => {
		expect(search('HELLFIRE')).toEqual([
			['drop_dungeon', ['drop:3562']],
			['quest', ['quest:3483']],
		]);
		expect(search('  trash ')).toEqual([
			[
				'drop_dungeon',
				['drop:3562:other:Trash (Hellfire Ramparts)', 'drop:3714:other:Trash (The Shattered Halls)', 'drop:3715:other:Trash (The Steamvault)'],
			],
		]);
		expect(search('kargath')).toEqual([
			['drop_heroic', ['heroic:3714:16808 (bulk_tab.drops.sources.heroic_zone The Shattered Halls)']],
			['drop_dungeon', ['drop:3714:16808 (The Shattered Halls)']],
		]);
	});

	it('marks where the query first sits in each hit’s label, case aside', () => {
		const matches = (query: string) => dropsSourceSearch(wideTree(), query).flatMap(({ hits }) => hits.map(({ node, match }) => [node.label, match]));
		expect(matches(' RAMP')).toEqual([['Hellfire Ramparts', [9, 13]]]);
		expect(matches('ra')).toContainEqual(['Trash', [1, 3]]);
	});

	it('never lists a category itself and finds nothing for a query shorter than two letters', () => {
		expect(search('sources.categories')).toEqual([]);
		expect(search('b')).toEqual([]);
		expect(search(' ')).toEqual([]);
	});

	it('lists fewer than all hits of a category with many, the first ones in tree order', () => {
		const labels = Array.from({ length: 20 }, (_unused, index) => `Trash ${String(index).padStart(2, '0')}`);
		const tree = dropsSourceTree(
			labels.map((label, index) => item(index + 1, drop({ zoneId: 3714, otherName: label }))),
			NAMES,
		);
		const shown = dropsSourceSearch(tree, 'trash')[0].hits.map(({ node }) => node.label);
		expect(shown.length).toBeGreaterThan(1);
		expect(shown.length).toBeLessThan(labels.length);
		expect(shown).toEqual(labels.slice(0, shown.length));
	});
});

describe('drops quick picks', () => {
	const picks = (tree: DropsSourceNode[], professions: Profession[] = []) =>
		Object.fromEntries(dropsQuickPicks(tree, professions).map(pick => [pick.id, [...pick.keys].sort()]));

	it('selects each raid, the Heroic dungeons, every dungeon, the player’s professions and every faction', () => {
		expect(picks(wideTree(), [Profession.Blacksmithing, Profession.Mining])).toEqual({
			'drop:3457': ['drop:3457:15690'],
			heroic_dungeons: ['heroic:3714:16808'],
			all_dungeons: [
				'drop:3562:other:Trash',
				'drop:3713:17377',
				'drop:3714:16807',
				'drop:3714:16808',
				'drop:3714:other:Trash',
				'drop:3715:other:Trash',
				'heroic:3714:16808',
			],
			my_professions: [`crafted:${Profession.Blacksmithing}`],
			reputation: [`rep:${HONOR_HOLD}`],
		});
	});

	it('selects the Badge of Justice vendors alone, and the world drops', () => {
		const tree = dropsSourceTree([item(1, soldBy(GEERAS)), item(2, soldBy(YRMA)), item(3, worldDrop({ otherName: 'World Drop' }))], NAMES);
		expect(picks(tree)).toEqual({ badge: ['soldBy:badge'], world_drops: ['drop:0:other:World Drop'] });
	});

	it('offers no pick the tree has nothing for', () => {
		expect(Object.keys(picks(wideTree(), [Profession.Mining]))).toEqual(['drop:3457', 'heroic_dungeons', 'all_dungeons', 'reputation']);
		const normalOnly = dropsSourceTree([item(1, drop({ zoneId: 3714, npcId: 16807 }))], NAMES);
		expect(Object.keys(picks(normalOnly))).toEqual(['all_dungeons']);
	});

	it('names each raid’s pick as the tree names it, in tree order, and labels the fixed ones', () => {
		const tree = dropsSourceTree(
			[
				item(1, drop({ zoneId: 3457, npcId: 15690 }), drop({ zoneId: 3457, npcId: 15687 })),
				item(2, drop({ zoneId: 3959, npcId: 22917 })),
				item(3, rep(HONOR_HOLD)),
			],
			NAMES,
		);
		expect(dropsQuickPicks(tree, [])).toEqual([
			{ id: 'drop:3959', label: 'Black Temple', keys: ['drop:3959:22917'] },
			{ id: 'drop:3457', label: 'Karazhan', keys: ['drop:3457:15687', 'drop:3457:15690'] },
			{ id: 'reputation', label: `${SETUP_PICKS}.reputation`, keys: [`rep:${HONOR_HOLD}`] },
		]);
	});
});

describe('drops source labels', () => {
	it('labels a boss by its NPC under its zone, and a quest zone with no row as Other quests', () => {
		expect(dropsSourceLabel('drop:3714:16807', NAMES)).toEqual({ label: 'Grand Warlock Nethekurse', detail: 'The Shattered Halls' });
		expect(dropsSourceLabel('drop:3562:other:Trash', NAMES)).toEqual({ label: 'Trash', detail: 'Hellfire Ramparts' });
		expect(dropsSourceLabel('drop:0:other:World Drop', NAMES)).toEqual({
			label: 'bulk_tab.drops.sources.world_drop',
			detail: 'bulk_tab.drops.sources.categories.drop_world',
		});
		expect(dropsSourceLabel('quest:3483', NAMES)).toEqual({ label: 'Hellfire Peninsula', detail: 'bulk_tab.drops.sources.categories.quest' });
		expect(dropsSourceLabel('quest:other', NAMES)).toEqual({
			label: 'bulk_tab.drops.sources.other_quests',
			detail: 'bulk_tab.drops.sources.categories.quest',
		});
		expect(dropsSourceLabel(`crafted:${Profession.Alchemy}`, NAMES)).toEqual({
			label: professionNames.get(Profession.Alchemy),
			detail: 'bulk_tab.drops.sources.categories.crafted',
		});
		expect(dropsSourceLabel(`rep:${HONOR_HOLD}`, NAMES)).toEqual({ label: 'Honor Hold', detail: 'bulk_tab.drops.sources.categories.rep' });
		expect(dropsSourceLabel('heroic:3714:16808', NAMES)).toEqual({
			label: 'Warchief Kargath Bladefist',
			detail: 'bulk_tab.drops.sources.heroic_zone The Shattered Halls',
		});
		expect(dropsSourceLabel('heroic:3714:other:Trash', NAMES).label).toBe('Trash');
		expect(dropsSourceLabel('soldBy:badge', NAMES)).toEqual({
			label: 'bulk_tab.drops.sources.vendors.badge',
			detail: 'bulk_tab.drops.sources.categories.soldBy',
		});
		expect(dropsSourceLabel('world:3483:16808', NAMES)).toEqual({ label: 'Warchief Kargath Bladefist', detail: 'Hellfire Peninsula' });
		expect(dropsSourceLabel('pvp:2', NAMES)).toEqual({ label: 'common.sources.arena_season 2', detail: 'bulk_tab.drops.sources.categories.pvp' });
		expect(dropsSourceLabel('pvp:honor', NAMES)).toEqual({ label: 'common.sources.honor_gear', detail: 'bulk_tab.drops.sources.categories.pvp' });
	});
});

describe('drops zone groups', () => {
	it('groups drop keys by zone and difficulty, a zoneless drop as World and a quest with no zone as Other', () => {
		expect(
			dropsZoneGroups(['drop:3714:16807', 'drop:3714:16808', 'heroic:3714:16808', 'drop:0:other:World Drop', 'quest:3483', 'quest:other'], NAMES),
		).toEqual([
			{ sourceType: 'drop', name: 'The Shattered Halls', keys: ['drop:3714:16807', 'drop:3714:16808'] },
			{ sourceType: 'heroic', name: 'The Shattered Halls (Heroic)', keys: ['heroic:3714:16808'] },
			{ sourceType: 'drop', name: 'World', keys: ['drop:0:other:World Drop'] },
			{ sourceType: 'quest', name: 'Hellfire Peninsula', keys: ['quest:3483'] },
			{ sourceType: 'quest', name: 'Other', keys: ['quest:other'] },
		]);
	});

	it('names a crafted key by its profession, a rep key by its faction, a vendor by what it charges and PvP gear by its season', () => {
		expect(dropsZoneGroups([`crafted:${Profession.Alchemy}`, `rep:${HONOR_HOLD}`, 'soldBy:sunmote', 'pvp:2', 'pvp:honor'], NAMES)).toEqual([
			{ sourceType: 'crafted', name: 'Alchemy', keys: [`crafted:${Profession.Alchemy}`] },
			{ sourceType: 'rep', name: 'Honor Hold', keys: [`rep:${HONOR_HOLD}`] },
			{ sourceType: 'soldBy', name: 'Sunmote', keys: ['soldBy:sunmote'] },
			{ sourceType: 'pvp', name: 'Arena season 2', keys: ['pvp:2'] },
			{ sourceType: 'pvp', name: 'Honor gear', keys: ['pvp:honor'] },
		]);
	});
});
