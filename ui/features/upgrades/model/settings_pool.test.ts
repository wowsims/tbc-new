import { describe, expect, it } from 'vitest';

import { dbPoolHost, TEST_DB, TEST_MISSING_IDS, testItem } from '../testing/db_pool';
import { bisTagPhaseFor, poolFor, presetsWithPhase } from './data/data';
import type { PoolEntry } from './engine/pool';
import { zoneKeyOf } from './engine/view';
import { type PresetGearSet, presetGearSetOf, selectPool, twinIdsOf } from './pool_source';
import {
	bisHeadingIndex,
	defaultGearSetKeys,
	effectiveExcludedSources,
	effectivePool,
	eligibleCount,
	eligibleCountOf,
	type GearSetOption,
	gearSetOptions,
	gearSetSelection,
	rowBadgeIndex,
	rowBadges,
	runSettingsOf,
	selectedGearSetItemIds,
	settingsOffer,
	sourceKeysInPool,
	sourceOptions,
	splitGearSetChips,
} from './settings_pool';
import { afterPhaseChange, initialSettings, withExcludedSourceToggled, withGearSetToggled, withPrune } from './settings_state';

const entry = (itemId: number, source: PoolEntry['source'], extra: Partial<PoolEntry> = {}): PoolEntry => ({
	itemId,
	name: `item ${itemId}`,
	slot: 'head',
	phase: 3,
	source,
	...extra,
});

const BT = { kind: 'raid', zone: 'Black Temple' } as const;
const HYJAL = { kind: 'raid', zone: 'Hyjal Summit' } as const;

const POOL: PoolEntry[] = [
	entry(1, BT, { bisTags: ['BiS'] }),
	entry(2, BT, { sources: [BT, HYJAL] }),
	entry(3, HYJAL, { bisTags: ['BiS'] }),
	entry(4, { kind: 'badge', cost: 75 }),
	entry(5, { kind: 'crafted', profession: 'Blacksmithing' }, { bisTags: ['Alt'] }),
	entry(30318, { kind: 'raid', zone: 'Tempest Keep' }, { phase: 2 }),
	entry(6, BT, { phase: 4 }),
];

const ZUL_AMAN = { kind: 'raid', zone: "Zul'Aman" } as const;
const TWO_ZONE_POOL: PoolEntry[] = [
	entry(7, HYJAL, { sources: [HYJAL, ZUL_AMAN] }),
	entry(8, { kind: 'raid', zone: 'Tempest Keep' }),
	entry(9, { kind: 'badge', cost: 75 }),
];

const gear = (...ids: number[]) => ({ items: ids.map(id => ({ id })) });

const NO_WEAPON = { spec: undefined, wornMainHandId: undefined };

describe('zoneKeyOf', () => {
	it('files an entry under its first zone, else under its source bucket', () => {
		expect(POOL.map(zoneKeyOf)).toEqual(['Black Temple', 'Black Temple', 'Hyjal Summit', 'Badge vendor', 'Crafted', 'Tempest Keep', 'Black Temple']);
	});
});

describe('sourceOptions', () => {
	it('lists raid zones first, then zoneless buckets, each in first-seen order with its entry count', () => {
		expect(sourceOptions(POOL)).toEqual({
			raids: [
				{ key: 'Black Temple', count: 3 },
				{ key: 'Hyjal Summit', count: 2 },
				{ key: 'Tempest Keep', count: 1 },
			],
			other: [
				{ key: 'Badge vendor', count: 1 },
				{ key: 'Crafted', count: 1 },
			],
		});
	});

	it('leaves out an empty section', () => {
		expect(sourceOptions([entry(4, { kind: 'badge', cost: 75 })]).raids).toEqual([]);
	});
});

describe('sourceKeysInPool', () => {
	it('lists raid zones first, then zoneless buckets, which are the keys the Sources dialog lists', () => {
		expect(sourceKeysInPool(POOL)).toEqual(['Black Temple', 'Hyjal Summit', 'Tempest Keep', 'Badge vendor', 'Crafted']);
		const { raids, other } = sourceOptions(POOL);
		expect([...raids, ...other].map(o => o.key)).toEqual(sourceKeysInPool(POOL));
	});

	it('offers every zone an entry matches: each entry’s first zone in pool order, then any zone only a later source names, then sources with no zone', () => {
		expect(sourceKeysInPool(TWO_ZONE_POOL)).toEqual(['Hyjal Summit', 'Tempest Keep', "Zul'Aman", 'Badge vendor']);
		expect(sourceOptions(TWO_ZONE_POOL).raids).toEqual([
			{ key: 'Hyjal Summit', count: 1 },
			{ key: 'Tempest Keep', count: 1 },
			{ key: "Zul'Aman", count: 1 },
		]);
	});
});

const ids = (pool: readonly PoolEntry[]) => pool.map(e => e.itemId);
const NO_FILTER = { excludedSources: [], selectedGearSetItemIds: [], prune: false };

describe('effectivePool', () => {
	it('keeps the whole pool when nothing is excluded', () => {
		expect(ids(effectivePool(POOL, NO_FILTER))).toEqual(ids(POOL));
	});

	it('keeps an item from two raids while one of them is still ticked, and drops it when both are excluded', () => {
		expect(ids(effectivePool(POOL, { ...NO_FILTER, excludedSources: ['Black Temple'] }))).toEqual([2, 3, 4, 5, 30318]);
		expect(ids(effectivePool(POOL, { ...NO_FILTER, excludedSources: ['Black Temple', 'Hyjal Summit'] }))).toEqual([4, 5, 30318]);
	});

	it('keeps an item from two raids while its second is ticked, though no item has that raid first', () => {
		expect(ids(effectivePool(TWO_ZONE_POOL, { ...NO_FILTER, excludedSources: ['Hyjal Summit'] }))).toEqual([7, 8, 9]);
		expect(ids(effectivePool(TWO_ZONE_POOL, { ...NO_FILTER, excludedSources: ['Hyjal Summit', "Zul'Aman"] }))).toEqual([8, 9]);
	});

	it('files a crafted item under Crafted, whatever zone its recipe drops in', () => {
		expect(ids(effectivePool(POOL, { ...NO_FILTER, excludedSources: ['Crafted'] }))).not.toContain(5);
		expect(ids(effectivePool(POOL, { ...NO_FILTER, excludedSources: ['Black Temple'] }))).toContain(5);
	});

	it('with prune, keeps only the selected sets’ items', () => {
		expect(ids(effectivePool(POOL, { ...NO_FILTER, selectedGearSetItemIds: [1, 4, 99], prune: true }))).toEqual([1, 4]);
	});

	it('never adds a set item back past the Sources filter', () => {
		expect(ids(effectivePool(POOL, { excludedSources: ['Badge vendor'], selectedGearSetItemIds: [1, 4], prune: true }))).toEqual([1]);
		expect(ids(effectivePool(POOL, { excludedSources: ['Badge vendor'], selectedGearSetItemIds: [1, 4], prune: false }))).not.toContain(4);
	});
});

describe('eligibleCount', () => {
	it('counts what the run would sim: the phase filter applied and the Kael legendaries left out', () => {
		expect(eligibleCount(POOL, 3, NO_WEAPON)).toBe(5);
		expect(eligibleCount(POOL, 4, NO_WEAPON)).toBe(6);
	});
});

describe('gearSetOptions', () => {
	const options = gearSetOptions({
		presets: [
			{ name: 'P2', phase: 2, gear: gear(1, 4, 0) },
			{ name: 'P3', phase: 3, gear: gear(1, 3, 77) },
			{ name: 'Bulwark', phase: 3, gear: gear(5) },
			{ name: 'Pre-raid', gear: gear(88) },
		],
		savedGearSets: [{ name: 'Mine', gear: gear(2, 3) }, { name: 'Empty' }],
		pool: POOL,
	});

	it('lists presets then saved sets, with keys, labels, item ids and the in-pool count', () => {
		expect(options).toEqual([
			{ key: 'preset:2:P2', name: 'P2', label: 'P2', phase: 2, kind: 'preset', itemIds: [1, 4], inPoolCount: 2 },
			{ key: 'preset:3:P3', name: 'P3', label: 'P3', phase: 3, kind: 'preset', itemIds: [1, 3, 77], inPoolCount: 2 },
			{ key: 'preset:3:Bulwark', name: 'Bulwark', label: 'P3 - Bulwark', phase: 3, kind: 'preset', itemIds: [5], inPoolCount: 1 },
			{ key: 'preset::Pre-raid', name: 'Pre-raid', label: 'Pre-raid', phase: undefined, kind: 'preset', itemIds: [88], inPoolCount: 0 },
			{ key: 'saved:Mine', name: 'Mine', label: 'Mine', kind: 'saved', itemIds: [2, 3], inPoolCount: 2 },
			{ key: 'saved:Empty', name: 'Empty', label: 'Empty', kind: 'saved', itemIds: [], inPoolCount: 0 },
		]);
	});

	it('defaults to the presets of the BiS-tag phase whose in-pool items are all BiS-tagged', () => {
		expect(defaultGearSetKeys(options, POOL, 3)).toEqual(['preset:3:P3']);
		expect(defaultGearSetKeys(options, POOL, undefined)).toEqual([]);
	});

	it('shows current-phase, phaseless and selected chips, and puts the rest behind the disclosure', () => {
		const { thisPhase: main, otherPhases: other } = splitGearSetChips(options, ['preset:2:P2'], 3);
		expect(main.map(o => o.key)).toEqual(['preset:2:P2', 'preset:3:P3', 'preset:3:Bulwark', 'preset::Pre-raid', 'saved:Mine', 'saved:Empty']);
		expect(other).toEqual([]);
		expect(splitGearSetChips(options, [], 3).otherPhases.map(o => o.key)).toEqual(['preset:2:P2']);
	});

	it('unions the selected sets’ item ids', () => {
		expect(selectedGearSetItemIds(options, ['preset:2:P2', 'preset:3:P3'])).toEqual([1, 4, 3, 77]);
	});
});

describe('gearSetOptions over presets that share a phase and a name', () => {
	const options = gearSetOptions({
		presets: [
			{ name: 'DW - 6% hit', phase: 2, group: 'Beast Mastery', gear: gear(1) },
			{ name: 'DW - 6% hit', phase: 2, group: 'Survival', gear: gear(3) },
			{ name: 'DW - 6% hit', phase: 3, group: 'Beast Mastery', gear: gear(4) },
		],
		savedGearSets: [],
		pool: POOL,
	});

	it('keys each by its group and names the group only on presets that share a phase and a name', () => {
		expect(options.map(o => [o.key, o.label])).toEqual([
			['preset:2:Beast Mastery/DW - 6% hit', 'P2 - DW - 6% hit (Beast Mastery)'],
			['preset:2:Survival/DW - 6% hit', 'P2 - DW - 6% hit (Survival)'],
			['preset:3:Beast Mastery/DW - 6% hit', 'P3 - DW - 6% hit'],
		]);
	});

	it('selects only the preset that was ticked', () => {
		const offer = settingsOffer({ pool: POOL, presets: [], savedGearSets: [], bisTagPhase: undefined });
		const selection = gearSetSelection({ ...offer, gearSetOptions: options }, ['preset:2:Survival/DW - 6% hit'], 2);
		expect(selection.selectedGearSets.map(o => o.itemIds)).toEqual([[3]]);
	});

	it('restores a saved pick of an ungrouped preset by its key, which has no group part', () => {
		const offer = settingsOffer({ pool: POOL, presets: [{ name: 'P3', phase: 3, gear: gear(1, 3) }], savedGearSets: [], bisTagPhase: 3 });
		expect(gearSetSelection(offer, ['preset:3:P3'], 3).selectedKeys).toEqual(['preset:3:P3']);
	});
});

describe('rowBadges', () => {
	const option = (key: string, name: string, phase: number | undefined, itemIds: number[]): GearSetOption => ({
		key,
		name,
		label: name,
		phase,
		kind: phase === undefined ? 'saved' : 'preset',
		itemIds,
		inPoolCount: itemIds.length,
	});

	it('names each selected set that holds the item', () => {
		const selected = [option('preset:3:P3', 'P3', 3, [1, 2]), option('saved:Mine', 'Mine', undefined, [2])];
		expect(rowBadges(2, selected)).toEqual([
			{ key: 'preset:3:P3', label: 'P3' },
			{ key: 'saved:Mine', label: 'Mine' },
		]);
		expect(rowBadges(1, selected)).toEqual([{ key: 'preset:3:P3', label: 'P3' }]);
		expect(rowBadges(9, selected)).toEqual([]);
	});

	it('prefixes the phase when two selected sets share a name', () => {
		const selected = [option('preset:2:BiS 9%', 'BiS 9%', 2, [1]), option('preset:3:BiS 9%', 'BiS 9%', 3, [1])];
		expect(rowBadges(1, selected).map(tag => tag.label)).toEqual(['P2 BiS 9%', 'P3 BiS 9%']);
	});

	it('adds the group when two selected sets also share the phase', () => {
		const selected = [
			{ ...option('preset:2:Beast Mastery/DW - 6% hit', 'DW - 6% hit', 2, [1]), group: 'Beast Mastery' },
			{ ...option('preset:2:Survival/DW - 6% hit', 'DW - 6% hit', 2, [1]), group: 'Survival' },
		];
		expect(rowBadges(1, selected).map(tag => tag.label)).toEqual(['P2 DW - 6% hit (Beast Mastery)', 'P2 DW - 6% hit (Survival)']);
	});
});

describe('badges on a page whose sets sit under more than one heading', () => {
	const pageAt = (spec: 'warrior' | 'hunter' | 'ret', phase: 4) => {
		const host = dbPoolHost(spec);
		const presets = presetsWithPhase(host, host.individualConfig.presets.gear);
		const bisTagPhase = bisTagPhaseFor(host, presets, phase)?.tagsFromPhase;
		const offer = settingsOffer({ pool: poolFor(host, presets, phase), presets, savedGearSets: [], bisTagPhase });
		const { selectedGearSets } = gearSetSelection(offer, offer.defaultGearSetKeys, phase);
		return {
			offer,
			bisHeadingsOf: bisHeadingIndex(offer.gearSetOptions, bisTagPhase),
			labelsOf: (itemId: number) => rowBadges(itemId, selectedGearSets).map(tag => tag.label),
		};
	};

	it('names Fury or Arms on every warrior badge, for an item in one build’s set or in both', () => {
		const DREADBOOTS_OF_THE_LEGION = 32345;
		const STORMRAGE_SIGNET_RING = 32497;
		const { offer, bisHeadingsOf, labelsOf } = pageAt('warrior', 4);
		expect(offer.defaultGearSetKeys).toEqual(['preset:4:Fury/BIS', 'preset:4:Arms/BIS']);
		expect(labelsOf(DREADBOOTS_OF_THE_LEGION)).toEqual(['BIS (Fury)']);
		expect(labelsOf(STORMRAGE_SIGNET_RING)).toEqual(['BIS (Fury)', 'BIS (Arms)']);
		expect(bisHeadingsOf(DREADBOOTS_OF_THE_LEGION)).toEqual(['Fury']);
		expect(bisHeadingsOf(STORMRAGE_SIGNET_RING)).toEqual(['Fury', 'Arms']);
	});

	it('names Beast Mastery or Survival on every hunter badge', () => {
		const BONEWEAVE_GIRDLE = 32346;
		const BAND_OF_THE_ETERNAL_CHAMPION = 29301;
		const { bisHeadingsOf, labelsOf } = pageAt('hunter', 4);
		expect(labelsOf(BONEWEAVE_GIRDLE)).toEqual(['2H - 9% hit (Beast Mastery)', 'DW - 9% hit (Beast Mastery)']);
		expect(labelsOf(BAND_OF_THE_ETERNAL_CHAMPION)).toEqual(['2H - 6% hit (Survival)', 'DW - 6% hit (Survival)']);
		expect(bisHeadingsOf(BONEWEAVE_GIRDLE)).toEqual(['Beast Mastery']);
	});

	it('keeps the phase in front of two picked sets of one heading that share a name', () => {
		const { offer } = pageAt('warrior', 4);
		const furyBis = offer.gearSetOptions.filter(o => o.heading === 'Fury' && o.name === 'BIS' && (o.phase === 3 || o.phase === 4));
		const sharedId = furyBis[0]!.itemIds.find(id => furyBis[1]!.itemIds.includes(id))!;
		expect(rowBadges(sharedId, furyBis).map(tag => tag.label)).toEqual(['P3 BIS (Fury)', 'P4 BIS (Fury)']);
	});

	it('labels ret’s badges by set name alone, since its sets sit under no heading', () => {
		const { bisHeadingsOf, labelsOf } = pageAt('ret', 4);
		expect(labelsOf(32235)).toEqual(['P3', 'Bulwark']);
		expect(bisHeadingsOf(32235)).toEqual([]);
	});
});

describe('rowBadgeIndex', () => {
	const selected: GearSetOption[] = [
		{ key: 'preset:3:P3', name: 'P3', label: 'P3', phase: 3, kind: 'preset', itemIds: [1, 2], inPoolCount: 2 },
		{ key: 'saved:Mine', name: 'Mine', label: 'Mine', kind: 'saved', itemIds: [2], inPoolCount: 1 },
	];

	it('gives each item the badges rowBadges gives it', () => {
		const badgesOf = rowBadgeIndex(selected);
		expect(badgesOf(2)).toEqual(rowBadges(2, selected));
		expect(badgesOf(1)).toEqual(rowBadges(1, selected));
		expect(badgesOf(9)).toEqual([]);
	});
});

describe('a set that names the other id of an item the pool offers once', () => {
	const twins = twinIdsOf(TEST_DB.items);
	const cloaks = [testItem(28377)!, testItem(28380)!];
	const poolWearing = (worn: number[], presets: PresetGearSet[] = []) =>
		selectPool(cloaks, () => true, presets, TEST_MISSING_IDS, 5, undefined, new Set(worn));

	it.each([
		{ named: 28380, worn: [], offered: 28377 },
		{ named: 28377, worn: [28380], offered: 28380 },
	])('a saved set naming $named, the pool offering $offered: counted in the pool, kept by prune, badged', ({ named, worn, offered }) => {
		const pool = poolWearing(worn);
		const offer = settingsOffer({ pool, presets: [], savedGearSets: [{ name: 'Mine', gear: gear(named) }], bisTagPhase: undefined, twins });
		const { selectedGearSets, selectedItemIds } = gearSetSelection(offer, ['saved:Mine'], 5);
		expect(pool.map(e => e.itemId)).toEqual([offered]);
		expect(offer.gearSetOptions[0]).toMatchObject({ itemIds: [named], inPoolCount: 1 });
		expect(effectivePool(pool, { excludedSources: [], selectedGearSetItemIds: selectedItemIds, prune: true }).map(e => e.itemId)).toEqual([offered]);
		expect(rowBadgeIndex(selectedGearSets)(offered)).toEqual([{ key: 'saved:Mine', label: 'Mine' }]);
	});

	it('selects a BiS preset that names the other id by default and names its heading on the offered row', () => {
		const presets = [
			{ name: 'BIS', phase: 5, group: 'Fury', gear: gear(28377) },
			{ name: 'BIS', phase: 5, group: 'Arms', gear: gear() },
		];
		const pool = poolWearing([28380], presets.map(presetGearSetOf));
		const offer = settingsOffer({ pool, presets, savedGearSets: [], bisTagPhase: 5, twins });
		expect(offer.defaultGearSetKeys).toEqual(['preset:5:Fury/BIS']);
		expect(bisHeadingIndex(offer.gearSetOptions, 5)(28380)).toEqual(['Fury']);
	});
});

describe('gearSetSelection, runSettingsOf and eligibleCountOf', () => {
	const offer = settingsOffer({
		pool: POOL,
		presets: [
			{ name: 'P2', phase: 2, gear: gear(1, 4) },
			{ name: 'P3', phase: 3, gear: gear(1, 3) },
		],
		savedGearSets: [{ name: 'Mine', gear: gear(2) }],
		bisTagPhase: 3,
	});
	const fresh = initialSettings({ iterations: 500 });
	const viewOf = (state: typeof fresh) => {
		const selection = gearSetSelection(offer, state.selectedSetKeys, 3);
		const runSettings = runSettingsOf(selection, state);
		const filter = { excludedSources: state.excludedSources, selectedGearSetItemIds: selection.selectedItemIds, prune: runSettings.prune ?? false };
		return { ...selection, runSettings, eligibleCount: eligibleCountOf(offer, filter, 3, NO_WEAPON) };
	};

	it('offers the pool’s sources and sets, and the BiS-tag phase’s preset as the default', () => {
		expect(offer.sourceKeys).toEqual(['Black Temple', 'Hyjal Summit', 'Tempest Keep', 'Badge vendor', 'Crafted']);
		expect(offer.gearSetOptions.map(o => o.key)).toEqual(['preset:2:P2', 'preset:3:P3', 'saved:Mine']);
		expect(offer.defaultGearSetKeys).toEqual(['preset:3:P3']);
	});

	it('runs the whole phase pool with nothing picked', () => {
		const view = viewOf(fresh);
		expect(view.runSettings).toEqual({
			iterations: 500,
			excludedSources: [],
			selectedGearSetKeys: [],
			selectedGearSetItemIds: [],
			prune: false,
		});
		expect(view.eligibleCount).toBe(5);
		expect(view.chips.otherPhases.map(o => o.key)).toEqual(['preset:2:P2']);
	});

	it('narrows the count when a source is excluded and, with prune, to the selected sets’ items', () => {
		const excluded = withExcludedSourceToggled(fresh, 'Badge vendor');
		expect(viewOf(excluded).eligibleCount).toBe(4);

		const pruned = withPrune(withGearSetToggled(fresh, 'preset:3:P3'), true);
		const view = viewOf(pruned);
		expect(view.selectedGearSets.map(o => o.key)).toEqual(['preset:3:P3']);
		expect(view.runSettings).toMatchObject({ selectedGearSetKeys: ['preset:3:P3'], selectedGearSetItemIds: [1, 3], prune: true });
		expect(view.eligibleCount).toBe(2);
	});

	it('drops a picked set the offer no longer has, such as a deleted saved set', () => {
		const picked = withGearSetToggled(fresh, 'saved:Gone');
		expect(viewOf(picked).runSettings.selectedGearSetKeys).toEqual([]);
	});
});

describe('sources that start unticked (Q-heroic, include-unticked)', () => {
	const HEROIC = 'Heroic dungeon';

	it('excludes a default-off key the pool offers until the user ticks it, and leaves other keys to the stored toggles', () => {
		const offered = ['Black Temple', HEROIC];
		expect(effectiveExcludedSources([], offered)).toEqual([HEROIC]);
		expect(effectiveExcludedSources(['Black Temple'], offered)).toEqual(['Black Temple', HEROIC]);
		expect(effectiveExcludedSources([HEROIC], offered)).toEqual([]);
		expect(effectiveExcludedSources([], ['Black Temple'])).toEqual([]);
	});

	it('keeps a tick through a phase change whose pool still offers the key, and starts the key unticked after a phase without it', () => {
		const ticked = withExcludedSourceToggled(initialSettings({ iterations: 500 }), HEROIC);
		const kept = afterPhaseChange(ticked, ['Zul’Aman', HEROIC]);
		expect(effectiveExcludedSources(kept.excludedSources, ['Zul’Aman', HEROIC])).toEqual([]);
		const gone = afterPhaseChange(ticked, ['Zul’Aman']);
		expect(effectiveExcludedSources(gone.excludedSources, ['Zul’Aman', HEROIC])).toEqual([HEROIC]);
	});
});
