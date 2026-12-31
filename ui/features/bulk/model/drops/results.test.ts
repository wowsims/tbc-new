import { type BulkMetricResult, PrecisionMetric } from '@generated/proto/api';
import { Faction, HandType, ItemRandomSuffix, ItemSlot, ItemSpec, ItemType, WeaponType } from '@generated/proto/common';
import { DungeonDifficulty, UIEnchant, type UIItem, UIItem_FactionRestriction, UIItemSource } from '@generated/proto/ui';
import type { BulkDropsCombined, BulkRankedResult, BulkResults, TopGearResult } from '@sim/bulk/types';
import { type BulkHands, BulkSimItemSlot } from '@sim/bulk/utils';
import type { Database } from '@sim/proto/database';
import { EquippedItem } from '@sim/proto/equipped_item';
import { Gear } from '@sim/proto/gear';
import { ROUND_Z95 } from '@sim/wasm/rounds_constants_auto_gen';
import { CURRENT_ROTATION_SETUP, CURRENT_TALENT_SETUP } from '@testing/storybook/fixtures/bulk-compare';
import {
	BOTANICA,
	DROPS_CURRENT_DPS,
	DROPS_ITERATIONS,
	dropsDbFixture,
	dropsMetrics,
	dropsNamesFixture,
	dropsOtherMetric,
	dropSource,
	FREYWINN,
	IRON_HAND,
	MECHANAR,
	PATHALEON,
	SARANNIS,
	WARP_SPLINTER,
	wearingFrom,
} from '@testing/storybook/fixtures/bulk-drops';
import { makeUIItem } from '@testing/storybook/fixtures/protos';
import { describe, expect, it } from 'vitest';

import { rankEncounterResults } from '../results/results';
import { bulkRowMetrics } from '../results/row_metrics';
import { wornItemKeys } from './items';
import { dropsDowngrades, dropsItemsView, dropsNewItem, dropsOrderedGroups, dropsOrders, dropsRunGroups, type DropsSourceGroup, dropsStale } from './results';
import { dropsSourceLabel } from './sources';

const WARP_SPLINTER_KEY = `drop:${BOTANICA}:${WARP_SPLINTER}`;
const IRON_HAND_KEY = `drop:${MECHANAR}:${IRON_HAND}`;
const SARANNIS_KEY = `drop:${BOTANICA}:${SARANNIS}`;
const FREYWINN_KEY = `drop:${BOTANICA}:${FREYWINN}`;
const PATHALEON_KEY = `drop:${MECHANAR}:${PATHALEON}`;
// Pathaleon is selected now but was not when the run started.
const RUN_SOURCES: ReadonlySet<string> = new Set([WARP_SPLINTER_KEY, IRON_HAND_KEY, SARANNIS_KEY, FREYWINN_KEY]);

const item = (id: number, type: ItemType, sources: UIItemSource[] = [], handType = HandType.HandTypeUnknown) =>
	makeUIItem({ id, name: `Item ${id}`, type, handType, sources });

const WORN_MAIN_HAND = item(1, ItemType.ItemTypeWeapon, [], HandType.HandTypeOneHand);
const WORN_OFF_HAND = item(2, ItemType.ItemTypeWeapon, [], HandType.HandTypeOneHand);
const WORN_GLOVES = item(3, ItemType.ItemTypeHands, [dropSource(BOTANICA, WARP_SPLINTER)]);
const WORN_RING_1 = item(4, ItemType.ItemTypeFinger);
const WORN_RING_2 = item(5, ItemType.ItemTypeFinger);
const THORN = item(101, ItemType.ItemTypeWeapon, [dropSource(BOTANICA, WARP_SPLINTER), dropSource(MECHANAR, IRON_HAND)], HandType.HandTypeOneHand);
const GLOVES = item(102, ItemType.ItemTypeHands, [dropSource(BOTANICA, WARP_SPLINTER)]);
const RING = item(103, ItemType.ItemTypeFinger, [dropSource(BOTANICA, WARP_SPLINTER)]);
const TWO_HANDER = item(105, ItemType.ItemTypeWeapon, [dropSource(MECHANAR, IRON_HAND)], HandType.HandTypeTwoHand);
const CHEST = item(106, ItemType.ItemTypeChest, [dropSource(BOTANICA, SARANNIS)]);
const HELM = item(107, ItemType.ItemTypeHead, [dropSource(MECHANAR, PATHALEON)]);
const BELT = item(108, ItemType.ItemTypeWaist, [dropSource(BOTANICA, FREYWINN)]);
const CLOAK = item(109, ItemType.ItemTypeBack, [dropSource(BOTANICA, FREYWINN)]);

const ITEMS = new Map<number, UIItem>(
	[WORN_MAIN_HAND, WORN_OFF_HAND, WORN_GLOVES, WORN_RING_1, WORN_RING_2, THORN, GLOVES, RING, TWO_HANDER, CHEST, HELM, BELT, CLOAK].map(entry => [
		entry.id,
		entry,
	]),
);
const names = dropsNamesFixture();

// A database of `items`, each at an item level the level cutoff keeps.
const dropsDb = (items: readonly UIItem[]) => dropsDbFixture(items.map(entry => ({ ...entry, ilvl: 115 })));
const DB = dropsDb([...ITEMS.values()]);

const CURRENT_GEAR = wearingFrom(new Gear({}))({
	[ItemSlot.ItemSlotMainHand]: WORN_MAIN_HAND,
	[ItemSlot.ItemSlotOffHand]: WORN_OFF_HAND,
	[ItemSlot.ItemSlotHands]: WORN_GLOVES,
	[ItemSlot.ItemSlotFinger1]: WORN_RING_1,
	[ItemSlot.ItemSlotFinger2]: WORN_RING_2,
});
const wearing = wearingFrom(CURRENT_GEAR);

// A random-suffix ring worn of the Bear in the first ring slot, and a row with it of the Monkey in the second.
const MONKEY = ItemRandomSuffix.create({ id: 1, name: 'of the Monkey' });
const BEAR = ItemRandomSuffix.create({ id: 2, name: 'of the Bear' });
const ENCHANT = UIEnchant.create({ effectId: 1, name: 'Enchant' });
const SUFFIX_RING = makeUIItem({
	id: 110,
	name: 'Band',
	type: ItemType.ItemTypeFinger,
	sources: [dropSource(BOTANICA, WARP_SPLINTER)],
	randomSuffixOptions: [MONKEY.id, BEAR.id],
});
const withSuffix = (randomSuffix: ItemRandomSuffix) => new EquippedItem({ item: SUFFIX_RING, randomSuffix });
const SUFFIX_GEAR = new Gear({ ...CURRENT_GEAR.asMap(), [ItemSlot.ItemSlotFinger1]: withSuffix(BEAR) });
const SUFFIX_ROW_GEAR = new Gear({ ...SUFFIX_GEAR.asMap(), [ItemSlot.ItemSlotFinger2]: withSuffix(MONKEY) });

// A dual wielder's single-change rows: Warp Splinter's Thorn in the main hand moves the worn main hand to the off hand.
const THORN_GEAR = wearing({ [ItemSlot.ItemSlotMainHand]: THORN, [ItemSlot.ItemSlotOffHand]: WORN_MAIN_HAND });
const TWO_HANDER_GEAR = wearing({ [ItemSlot.ItemSlotMainHand]: TWO_HANDER, [ItemSlot.ItemSlotOffHand]: null });

// A row paired with the baseline at an error of `error`, its paired difference the gap to the current gear's DPS.
const paired = (gear: Gear, avg: number, extra: Partial<TopGearResult> = {}, error = 1): TopGearResult => ({
	gear,
	dpsMetrics: dropsMetrics(avg),
	pairedErrorToBaseline: error,
	pairedDiffToBaseline: avg - DROPS_CURRENT_DPS,
	...extra,
});

const rank = (rows: TopGearResult[], currentGear = CURRENT_GEAR) =>
	rankEncounterResults(
		[
			{
				reference: true,
				talents: CURRENT_TALENT_SETUP,
				rotation: CURRENT_ROTATION_SETUP,
				settings: null,
				setups: null,
				result: {
					referenceDpsMetrics: dropsMetrics(DROPS_CURRENT_DPS),
					topGearResults: rows,
					iterations: DROPS_ITERATIONS,
					metrics: {},
					baseline: null,
					skippedByConstraints: 0,
					checkedByConstraints: 0,
				},
			},
		],
		currentGear,
		0,
		PrecisionMetric.PrecisionMetricDps,
	);

// The gloves and the two-hander carry no tie group, as the cache's rows do, and the gloves sit above the current gear.
// Sarannis's chest sits inside its paired error, and Pathaleon' helm upgrades but its source was not selected when
// the run started.
const RESULTS = rank([
	paired(wearing({ [ItemSlot.ItemSlotFinger1]: RING }), 767.5, { tieGroup: 1 }),
	paired(THORN_GEAR, 765, { tieGroup: 2 }),
	paired(wearing({ [ItemSlot.ItemSlotFinger2]: RING }), 762.1, { tieGroup: 3 }),
	paired(wearing({ [ItemSlot.ItemSlotChest]: CHEST }), 758, { tieGroup: 4 }, 10),
	paired(wearing({ [ItemSlot.ItemSlotWaist]: BELT }), 756, { tieGroup: 5 }),
	paired(wearing({ [ItemSlot.ItemSlotHead]: HELM }), 755, { tieGroup: 6 }),
	paired(wearing({ [ItemSlot.ItemSlotHands]: GLOVES }), 760),
	paired(TWO_HANDER_GEAR, 740),
]);
const CURRENT = RESULTS.originalGearResults;
// The run's items and cards, from the sources selected when it started.
const runOf = (
	results: BulkResults,
	{
		runSources = RUN_SOURCES,
		db = DB,
		combined = null,
		metric = PrecisionMetric.PrecisionMetricDps,
	}: { runSources?: ReadonlySet<string>; db?: Database; combined?: ReadonlyMap<string, BulkDropsCombined> | null; metric?: PrecisionMetric } = {},
) => dropsRunGroups(db, results, [...runSources], Faction.Alliance, metric, combined);
const RUN = runOf(RESULTS);
const card = (key: string, run = RUN) => run.cards.find(entry => entry.key === key)!;

const DUAL: BulkHands = { canDualWield: true, splitsOffHand: false };
const SINGLE: BulkHands = { canDualWield: false, splitsOffHand: false };

const avgs = (chains: TopGearResult[][]) => chains.flat().map(row => row.dpsMetrics.avg);
// The Items view by gain, of one source's items when `source` is given.
const itemChains = (results: BulkResults, source: string | null = null) => {
	const view = dropsItemsView(results, runOf(results), { source, bySlot: false, hands: DUAL });
	return view.bySlot ? [] : view.chains;
};

describe('dropsNewItem', () => {
	it('finds the new item of a row that moved the worn main hand to the off hand', () => {
		expect(dropsNewItem(THORN_GEAR, wornItemKeys(CURRENT_GEAR))?.id).toBe(THORN.id);
	});

	it('finds a two-hander that replaced a dual wielder’s pair', () => {
		expect(dropsNewItem(TWO_HANDER_GEAR, wornItemKeys(CURRENT_GEAR))?.id).toBe(TWO_HANDER.id);
		expect(dropsNewItem(CURRENT_GEAR, wornItemKeys(CURRENT_GEAR))).toBeNull();
	});

	it('finds a worn random-suffix item with another suffix, and none with the worn suffix under another enchant', () => {
		const worn = wornItemKeys(SUFFIX_GEAR);
		expect(dropsNewItem(SUFFIX_ROW_GEAR, worn)).toBe(SUFFIX_ROW_GEAR.getEquippedItem(ItemSlot.ItemSlotFinger2));
		const reenchanted = new Gear({ ...SUFFIX_GEAR.asMap(), [ItemSlot.ItemSlotFinger1]: withSuffix(BEAR).withEnchant(ENCHANT) });
		expect(dropsNewItem(reenchanted, worn)).toBeNull();
	});
});

describe('dropsRunGroups items', () => {
	it('gathers an item’s rows into its best and its proven upgrade rows, best first', () => {
		const { items } = RUN;
		expect(items[0].best.dpsMetrics.avg).toBe(767.5);
		expect(items[0].upgradeRows.map(row => row.dpsMetrics.avg)).toEqual([767.5, 762.1]);
		expect(items.find(entry => entry.itemId === GLOVES.id)!.upgradeRows.map(row => row.dpsMetrics.avg)).toEqual([760]);
		expect(items[0].gain).toBeCloseTo(17.5);
		expect(items.map(entry => entry.itemId)).toEqual([RING.id, THORN.id, GLOVES.id, CHEST.id, BELT.id, HELM.id, TWO_HANDER.id]);
		expect(items.at(-1)!.gain).toBeCloseTo(-10);
		expect(items.filter(entry => entry.upgrade).every(entry => entry.gain > 0)).toBe(true);
	});

	it('keeps one row of two that show the same gear, as a trinket simmed in either empty slot reads', () => {
		const helm = () => paired(wearing({ [ItemSlot.ItemSlotHead]: HELM }), 760);
		const { items } = runOf(rank([helm(), helm()]));

		expect(items.map(entry => entry.itemId)).toEqual([HELM.id]);
		expect(items[0].upgradeRows).toHaveLength(1);
	});

	it('measures an item’s gain by its paired difference, so an upgrade never shows a loss', () => {
		const [belt] = runOf(rank([paired(wearing({ [ItemSlot.ItemSlotWaist]: BELT }), 748, { pairedDiffToBaseline: 5 })])).items;
		expect([belt.upgrade, belt.gain]).toEqual([true, 5]);
	});

	it('counts an item inside the paired error of the current gear as no upgrade', () => {
		const beltAt = (avg: number) => runOf(rank([paired(wearing({ [ItemSlot.ItemSlotWaist]: BELT }), avg, {}, 1.5)])).items[0].upgrade;
		expect([beltAt(752), beltAt(756)]).toEqual([false, true]);
	});

	it('takes an item’s upgrade from the sign of its paired difference, not from the gap between the averages', () => {
		const [belt] = runOf(rank([paired(wearing({ [ItemSlot.ItemSlotWaist]: BELT }), 752, { pairedDiffToBaseline: -5 })])).items;
		expect([belt.upgrade, belt.gain]).toEqual([false, -5]);
	});

	it('on DTPS counts an item below the current gear as the upgrade, and its card shows the drop as it is', () => {
		const run = runOf(rank([paired(wearing({ [ItemSlot.ItemSlotWaist]: BELT }), DROPS_CURRENT_DPS - 5), paired(TWO_HANDER_GEAR, DROPS_CURRENT_DPS + 5)]), {
			metric: PrecisionMetric.PrecisionMetricDtps,
		});
		expect(run.items.map(entry => [entry.itemId, entry.upgrade, entry.gain, entry.diff])).toEqual([
			[BELT.id, true, 5, -5],
			[TWO_HANDER.id, false, -5, 5],
		]);
		expect(card(FREYWINN_KEY, run).best).toEqual({ value: DROPS_CURRENT_DPS - 5, pct: (-5 / DROPS_CURRENT_DPS) * 100 });
	});

	it('levels an item that sims as the current gear at no gain, whatever the averages over their own counts read', () => {
		// Its paired difference is 0 ± 0, and its average over 1,000 iterations sits 3 above the current gear's over 10,000.
		const results = rank([paired(wearing({ [ItemSlot.ItemSlotWaist]: BELT }), 753, { dpsMetrics: dropsMetrics(753, 1_000), pairedDiffToBaseline: 0 }, 0)]);
		const [belt] = runOf(results).items;
		expect([belt.upgrade, belt.gain]).toEqual([false, 0]);
		expect(bulkRowMetrics(belt.best, results, { drops: true })).toEqual({
			avg: DROPS_CURRENT_DPS,
			plusMinus: 0,
			diff: 0,
			significance: { z: 0, isDiff: false },
		});
		expect(itemChains(results)).toHaveLength(1);
	});

	it('boxes an item with the current gear exactly when it is no proven upgrade, on a row with a paired error and no paired difference', () => {
		const beltAt = (avg: number, error: number) => {
			const results = rank([paired(wearing({ [ItemSlot.ItemSlotWaist]: BELT }), avg, { pairedDiffToBaseline: 0 }, error)]);
			return { upgrade: runOf(results).items[0].upgrade, boxes: itemChains(results).length };
		};
		// Both read the averages by the unpaired test at ±1.41: 5 DPS above is past Z95 (z ≈ 3.5), 2.5 DPS above is not (z ≈ 1.8).
		expect(beltAt(755, 10)).toEqual({ upgrade: true, boxes: 2 });
		expect(beltAt(752.5, 1)).toEqual({ upgrade: false, boxes: 1 });
	});

	it('ranks the items, and an item’s rows, by gain, not by average', () => {
		const results = rank([
			paired(wearing({ [ItemSlot.ItemSlotFinger1]: RING }), 752, { pairedDiffToBaseline: 1 }),
			paired(wearing({ [ItemSlot.ItemSlotFinger2]: RING }), 751, { pairedDiffToBaseline: 6 }),
			paired(wearing({ [ItemSlot.ItemSlotWaist]: BELT }), 748, { pairedDiffToBaseline: 4 }),
		]);
		const { items } = runOf(results);
		expect(items.map(entry => [entry.itemId, entry.gain])).toEqual([
			[RING.id, 6],
			[BELT.id, 4],
		]);
		expect(avgs(itemChains(results))).toEqual([751, 748, DROPS_CURRENT_DPS]);
	});

	it('leads an item with its proven upgrade, a tied row above it no upgrade row', () => {
		const [ring] = runOf(
			rank([paired(wearing({ [ItemSlot.ItemSlotFinger1]: RING }), 770, {}, 15), paired(wearing({ [ItemSlot.ItemSlotFinger2]: RING }), 760)]),
		).items;
		expect([ring.upgrade, ring.best.dpsMetrics.avg, ring.gain]).toEqual([true, 760, 10]);
		expect(ring.upgradeRows.map(row => row.dpsMetrics.avg)).toEqual([760]);
	});
});

describe('dropsRunGroups cards', () => {
	it('puts an item with two selected sources on both cards', () => {
		expect(card(WARP_SPLINTER_KEY).items.map(entry => entry.itemId)).toContain(THORN.id);
		expect(card(IRON_HAND_KEY).items.map(entry => entry.itemId)).toEqual([THORN.id, TWO_HANDER.id]);
		expect(card(IRON_HAND_KEY).label).toEqual({ label: 'Gatewatcher Iron-Hand', detail: 'The Mechanar' });
	});

	it('groups by the sources the run started with', () => {
		expect(RUN.cards.map(entry => entry.key)).not.toContain(PATHALEON_KEY);
		const nowSelected = new Set([...RUN_SOURCES, PATHALEON_KEY]);
		expect(runOf(RESULTS, { runSources: nowSelected }).cards.map(entry => entry.key)).toContain(PATHALEON_KEY);
	});

	it('sorts the cards by best gain, the ones with no upgrade last', () => {
		// Sarannis's chest gains more than Freywinn's belt but sits inside its paired error.
		expect(RUN.cards.map(entry => entry.key)).toEqual([WARP_SPLINTER_KEY, IRON_HAND_KEY, FREYWINN_KEY, SARANNIS_KEY]);
		const drakkisath = card(SARANNIS_KEY);
		expect([drakkisath.upgrades, drakkisath.total, drakkisath.wornIds, drakkisath.best]).toEqual([0, 1, [], null]);
	});

	it('ranks a card by its best upgrade, not by a tied row above it', () => {
		const { cards, summary } = runOf(
			rank([
				paired(wearing({ [ItemSlot.ItemSlotBack]: CLOAK }), 770, {}, 15),
				paired(wearing({ [ItemSlot.ItemSlotFinger1]: RING }), 760),
				paired(wearing({ [ItemSlot.ItemSlotWaist]: BELT }), 756),
			]),
		);
		expect(cards.map(entry => entry.key)).toEqual([WARP_SPLINTER_KEY, FREYWINN_KEY]);
		expect([summary.bestDrop?.name, summary.farmFirst?.label]).toEqual([RING.name, names.npc(WARP_SPLINTER)]);
	});

	it('counts a worn item of a selected source in N of M without an upgrade, and shows it last in the strip', () => {
		const warpSplinter = card(WARP_SPLINTER_KEY);
		expect(warpSplinter.items.map(entry => entry.itemId)).toEqual([RING.id, THORN.id, GLOVES.id]);
		expect(warpSplinter.wornIds).toEqual([WORN_GLOVES.id]);
		expect([warpSplinter.upgrades, warpSplinter.total]).toEqual([3, 4]);
		expect(warpSplinter.strip.map(entry => [entry.itemId, entry.upgrade, entry.gainPct === null, entry.best !== null])).toEqual([
			[RING.id, true, false, true],
			[THORN.id, true, false, true],
			[GLOVES.id, true, false, true],
			[WORN_GLOVES.id, false, true, false],
		]);
	});

	it('gives each strip item its gain and a card its best upgrade in % of the current gear’s DPS, and the DPS that upgrade reaches', () => {
		const warpSplinter = card(WARP_SPLINTER_KEY);
		expect(warpSplinter.strip[0].gainPct).toBeCloseTo((17.5 / DROPS_CURRENT_DPS) * 100);
		expect(warpSplinter.strip[0].best).toBe(RUN.items[0].best);
		expect(warpSplinter.best?.value).toBeCloseTo(767.5);
		expect(warpSplinter.best?.pct).toBeCloseTo((17.5 / DROPS_CURRENT_DPS) * 100);
	});

	it('names a drop’s card by its boss, and any other source’s with its category', () => {
		const quest = `quest:${BOTANICA}`;
		const questItem = makeUIItem({
			id: 204,
			sources: [UIItemSource.create({ source: { oneofKind: 'quest', quest: { id: 1, name: 'q', faction: Faction.Unknown, zoneId: BOTANICA } } })],
		});
		const run = runOf(rank([paired(wearing({ [ItemSlot.ItemSlotWaist]: questItem }), 760)]), {
			runSources: new Set([quest]),
			db: dropsDb([...ITEMS.values(), questItem]),
		});
		expect(card(quest, run).text).toBe(`${names.zone(BOTANICA)} (${dropsSourceLabel(quest, names).detail})`);
		expect(card(WARP_SPLINTER_KEY).text).toBe(names.npc(WARP_SPLINTER));
	});

	it('gives a boss a card for each difficulty, which their text tells apart', () => {
		const heroicKey = `heroic:${BOTANICA}:${WARP_SPLINTER}`;
		const both = item(205, ItemType.ItemTypeWaist, [
			dropSource(BOTANICA, WARP_SPLINTER, DungeonDifficulty.DifficultyHeroic),
			dropSource(BOTANICA, WARP_SPLINTER),
		]);
		const run = runOf(rank([paired(wearing({ [ItemSlot.ItemSlotWaist]: both }), 760)]), {
			runSources: new Set([heroicKey, WARP_SPLINTER_KEY]),
			db: dropsDb([...ITEMS.values(), both]),
		});
		expect(run.cards.map(entry => entry.key).sort()).toEqual([WARP_SPLINTER_KEY, heroicKey]);
		expect(card(heroicKey, run).text).not.toBe(card(WARP_SPLINTER_KEY, run).text);
		expect([...run.rowDetails.values()].at(-1)!.sources.length + [...run.rowDetails.values()][0].sources.length).toBe(2);
	});
});

describe('dropsDowngrades', () => {
	const { PrecisionMetricTps: TPS, PrecisionMetricDtps: DTPS } = PrecisionMetric;
	const other = (metric: PrecisionMetric, diff: number, error = 1) => dropsOtherMetric(metric, 1000 + diff, diff, error);
	// The two-hander is a proven DPS loss, with the threat and damage taken `others` give it.
	const lossWith = (...others: BulkMetricResult[]) => {
		const results = rank([paired(TWO_HANDER_GEAR, 740, { otherMetrics: others })]);
		results.originalGearResults.otherMetrics = [other(TPS, 0, 0), other(DTPS, 0, 0)];
		return results;
	};
	const idsOf = (results: BulkResults, source: string | null = null, otherMetrics = [TPS, DTPS]) =>
		[...dropsDowngrades(results, runOf(results), source, otherMetrics)].map(({ itemId }) => itemId);

	it('holds the items that prove a loss, and leaves out an upgrade and an item within its error', () => {
		// The chest ties with the current gear.
		expect(idsOf(RESULTS)).toEqual([TWO_HANDER.id]);
		expect(idsOf(RESULTS, WARP_SPLINTER_KEY)).toEqual([]);
	});

	it('leaves out a loss that proves a gain in another listed metric, a fall for DTPS', () => {
		expect(idsOf(lossWith(other(TPS, -20), other(DTPS, 15)))).toEqual([TWO_HANDER.id]);
		expect(idsOf(lossWith(other(TPS, -20), other(DTPS, -15)))).toEqual([]);
		// Within its error it proves nothing, and a metric that is not listed does not count.
		expect(idsOf(lossWith(other(TPS, -20), other(DTPS, -1)))).toEqual([TWO_HANDER.id]);
		expect(idsOf(lossWith(other(TPS, -20), other(DTPS, -15)), null, [TPS])).toEqual([TWO_HANDER.id]);
	});
});

describe('dropsItemsView', () => {
	it('lists every proven upgrade row of an item, the best row of one with none, and the current gear at its rank', () => {
		const chains = itemChains(RESULTS);
		// The ring upgrades in both slots and lists both. The two-hander has one row and loses, so it lists that one.
		expect(avgs(chains)).toEqual([767.5, 765, 762.1, 760, 758, 756, 755, DROPS_CURRENT_DPS, 740]);
		expect(chains.flat()).toContain(CURRENT);
	});

	it('lists only the best row of an item none of whose rows upgrade', () => {
		const results = rank([
			paired(wearing({ [ItemSlot.ItemSlotFinger1]: RING }), 749, { pairedDiffToBaseline: -1 }),
			paired(wearing({ [ItemSlot.ItemSlotFinger2]: RING }), 745, { pairedDiffToBaseline: -5 }),
		]);
		expect(avgs(itemChains(results))).toEqual([DROPS_CURRENT_DPS, 749]);
	});

	it('narrows the chains to one source’s items, the current gear kept', () => {
		expect(avgs(itemChains(RESULTS, IRON_HAND_KEY))).toEqual([765, DROPS_CURRENT_DPS, 740]);
		expect(avgs(itemChains(RESULTS, WARP_SPLINTER_KEY))).toEqual([767.5, 765, 762.1, 760, DROPS_CURRENT_DPS]);
		// The chest's paired error ties it with the current gear once nothing ranks between them.
		expect(itemChains(RESULTS, SARANNIS_KEY).map(chain => chain.map(row => row.dpsMetrics.avg))).toEqual([[758, DROPS_CURRENT_DPS]]);
	});

	describe('by slot', () => {
		const sectionsOf = (results: BulkResults, options: { source?: string | null; hands?: BulkHands; db?: Database } = {}) => {
			const view = dropsItemsView(results, runOf(results, { db: options.db }), {
				source: options.source ?? null,
				bySlot: true,
				hands: options.hands ?? DUAL,
			});
			return view.bySlot ? view.sections : [];
		};
		const shape = (sections: ReturnType<typeof sectionsOf>) =>
			sections.map(({ slot, upgrades, chains }) => ({ slot, upgrades, avgs: chains.map(chain => chain.map(row => row.dpsMetrics.avg)) }));

		it('groups the shown rows by the slot group of their new item, in equipment order, best gain first, the current gear left out', () => {
			// The ring upgrades in both slots and counts once. The chest sits inside its paired error, and the two-hander loses.
			expect(shape(sectionsOf(RESULTS))).toEqual([
				{ slot: BulkSimItemSlot.ItemSlotHead, upgrades: 1, avgs: [[755]] },
				{ slot: BulkSimItemSlot.ItemSlotChest, upgrades: 0, avgs: [[758]] },
				{ slot: BulkSimItemSlot.ItemSlotHands, upgrades: 1, avgs: [[760]] },
				{ slot: BulkSimItemSlot.ItemSlotWaist, upgrades: 1, avgs: [[756]] },
				{ slot: BulkSimItemSlot.ItemSlotFinger, upgrades: 1, avgs: [[767.5], [762.1]] },
				{ slot: BulkSimItemSlot.ItemSlotHandWeapon, upgrades: 1, avgs: [[765], [740]] },
			]);
		});

		it('gives a hidden item no row, and a slot group left with none no section', () => {
			const view = dropsItemsView(RESULTS, RUN, {
				source: null,
				bySlot: true,
				hands: DUAL,
				hidden: new Set(RUN.items.filter(({ itemId }) => itemId === TWO_HANDER.id || itemId === CHEST.id)),
			});
			const all = shape(sectionsOf(RESULTS));
			expect(view.bySlot && shape(view.sections)).toEqual(
				all
					.filter(({ slot }) => slot !== BulkSimItemSlot.ItemSlotChest)
					.map(section => (section.slot === BulkSimItemSlot.ItemSlotHandWeapon ? { ...section, avgs: [[765]] } : section)),
			);
		});

		it('puts the hands apart for a class that does not dual wield', () => {
			expect(sectionsOf(RESULTS, { hands: SINGLE }).map(section => section.slot)).toContain(BulkSimItemSlot.ItemSlotMainHand);
			expect(sectionsOf(RESULTS, { hands: SINGLE }).map(section => section.slot)).not.toContain(BulkSimItemSlot.ItemSlotHandWeapon);
		});

		it('puts a shield in an Off Hand section between Weapons and Ranged where the off hand splits, and under Weapons where it does not', () => {
			const shield = makeUIItem({
				id: 111,
				name: 'Shield',
				type: ItemType.ItemTypeWeapon,
				handType: HandType.HandTypeOffHand,
				weaponType: WeaponType.WeaponTypeShield,
				sources: [dropSource(MECHANAR, IRON_HAND)],
			});
			const bow = item(112, ItemType.ItemTypeRanged, [dropSource(MECHANAR, IRON_HAND)]);
			const db = dropsDb([...ITEMS.values(), shield, bow]);
			const results = rank([
				paired(THORN_GEAR, 765),
				paired(wearing({ [ItemSlot.ItemSlotOffHand]: shield }), 761),
				paired(wearing({ [ItemSlot.ItemSlotRanged]: bow }), 759),
			]);
			const slotsOf = (hands: BulkHands) =>
				sectionsOf(results, { hands, db }).map(({ slot, chains }) => [slot, chains.flat().map(row => row.dpsMetrics.avg)]);

			expect(slotsOf({ canDualWield: true, splitsOffHand: true })).toEqual([
				[BulkSimItemSlot.ItemSlotHandWeapon, [765]],
				[BulkSimItemSlot.ItemSlotOffHand, [761]],
				[BulkSimItemSlot.ItemSlotRanged, [759]],
			]);
			expect(slotsOf(DUAL)).toEqual([
				[BulkSimItemSlot.ItemSlotRanged, [759]],
				[BulkSimItemSlot.ItemSlotHandWeapon, [765, 761]],
			]);
		});

		it('narrows the sections to one source’s items, and shows no section that holds none', () => {
			expect(shape(sectionsOf(RESULTS, { source: IRON_HAND_KEY }))).toEqual([
				{ slot: BulkSimItemSlot.ItemSlotHandWeapon, upgrades: 1, avgs: [[765], [740]] },
			]);
		});

		it('ties rows only within their section', () => {
			const results = rank([
				paired(wearing({ [ItemSlot.ItemSlotFinger1]: RING }), 767.5, { tieGroup: 1 }),
				paired(THORN_GEAR, 765, { tieGroup: 1 }),
				paired(wearing({ [ItemSlot.ItemSlotFinger2]: RING }), 762.1, { tieGroup: 1 }),
			]);
			expect(itemChains(results).map(chain => chain.length)).toEqual([3, 1]);

			expect(shape(sectionsOf(results)).map(section => section.avgs)).toEqual([[[767.5, 762.1]], [[765]]]);
		});
	});
});

describe('dropsRunGroups summary', () => {
	it('shows the current gear’s DPS and ±, the best drop, and the card to farm first with its upgrades of its strip', () => {
		expect(RUN.summary.current.avg).toBe(DROPS_CURRENT_DPS);
		// 1.96 * 100 / sqrt(10,000).
		expect(RUN.summary.current.plusMinus).toBeCloseTo(ROUND_Z95);
		expect(RUN.summary.bestDrop).toMatchObject({ name: RING.name, value: 767.5 });
		expect(RUN.summary.bestDrop?.pct).toBeCloseTo((17.5 / DROPS_CURRENT_DPS) * 100);
		expect(RUN.summary.farmFirst).toEqual({ label: names.npc(WARP_SPLINTER), detail: names.zone(BOTANICA), upgrades: 3, total: 4 });
	});

	it('names the upgrade with the largest gain as the best drop, on the best boss’s card', () => {
		// The ring ranks higher by its average, but its paired difference is the smaller one.
		const { cards, summary } = runOf(
			rank([
				paired(wearing({ [ItemSlot.ItemSlotFinger1]: RING }), 770, { pairedDiffToBaseline: 4 }),
				paired(wearing({ [ItemSlot.ItemSlotWaist]: BELT }), 765),
			]),
		);
		expect([summary.bestDrop?.name, summary.farmFirst?.label]).toEqual([BELT.name, names.npc(FREYWINN)]);
		expect(cards.map(entry => entry.key)).toEqual([FREYWINN_KEY, WARP_SPLINTER_KEY]);
	});

	it('takes the card to farm first from the Recommended order, not the card with the best gain', () => {
		// The cloak and the chest are 0.5 DPS apart, inside the unpaired error of two rows at ±1.41. Freywinn drops the
		// cloak and the belt, Sarannis the chest alone, so Sarannis's card gains more per drop.
		const { cards, summary } = runOf(
			rank([
				paired(wearing({ [ItemSlot.ItemSlotBack]: CLOAK }), 770),
				paired(wearing({ [ItemSlot.ItemSlotChest]: CHEST }), 769.5),
				paired(wearing({ [ItemSlot.ItemSlotWaist]: BELT }), 740),
			]),
		);
		expect(cards.map(entry => entry.key)).toEqual([FREYWINN_KEY, SARANNIS_KEY]);
		expect(summary.farmFirst?.label).toBe(names.npc(SARANNIS));
	});

	// `count` items of `boss` the database lists and the run never simmed.
	const unsimmed = (firstId: number, count: number, boss: number) =>
		Array.from({ length: count }, (_, index) => item(firstId + index, ItemType.ItemTypeLegs, [dropSource(BOTANICA, boss)]));

	it('spreads a tied drop card’s upgrades over every item the database lists for the source, not over the items the run simmed', () => {
		// The belt, the cloak and the chest sit within 0.5 DPS, inside the unpaired error of two rows at ±1.41. Sarannis
		// upgrades with 1 of 1 simmed item and Freywinn with 2 of 3, but the database lists 10 items for Sarannis and 19
		// for Freywinn: Freywinn gains (8 + 7.9) / 19 a drop and Sarannis 7.5 / 10.
		const legs = item(301, ItemType.ItemTypeLegs, [dropSource(BOTANICA, FREYWINN)]);
		const db = dropsDb([...ITEMS.values(), legs, ...unsimmed(310, 9, SARANNIS), ...unsimmed(320, 16, FREYWINN)]);
		const { cards, summary } = runOf(
			rank([
				paired(wearing({ [ItemSlot.ItemSlotWaist]: BELT }), 758),
				paired(wearing({ [ItemSlot.ItemSlotBack]: CLOAK }), 757.9),
				paired(wearing({ [ItemSlot.ItemSlotChest]: CHEST }), 757.5),
				paired(wearing({ [ItemSlot.ItemSlotLegs]: legs }), 740),
			]),
			{ db },
		);
		expect(cards.map(entry => [entry.key, entry.upgrades, entry.total, entry.lootTable])).toEqual([
			[FREYWINN_KEY, 2, 3, 19],
			[SARANNIS_KEY, 1, 1, 10],
		]);
		expect(dropsOrderedGroups(cards, 'recommended', DROPS_ITERATIONS, null, PrecisionMetric.PrecisionMetricDps).map(entry => entry.key)).toEqual([
			FREYWINN_KEY,
			SARANNIS_KEY,
		]);
		expect(summary.farmFirst).toMatchObject({ label: names.npc(FREYWINN), upgrades: 2, total: 3 });
	});

	it('counts a tied quest card’s best upgrade whole, as the player picks its reward, against a drop card’s gain per drop', () => {
		// The belt, the cloak and the quest reward sit within 0.5 DPS. Freywinn upgrades with both its simmed items but
		// drops 4, so it gains (8 + 7.8) / 4 a drop, below the reward's 7.5. Five rewards of the quest leave that 7.5 whole.
		const quest = `quest:${BOTANICA}`;
		const reward = (id: number) =>
			item(id, ItemType.ItemTypeFeet, [
				UIItemSource.create({ source: { oneofKind: 'quest', quest: { id: 1, name: 'q', faction: Faction.Unknown, zoneId: BOTANICA } } }),
			]);
		const boots = reward(330);
		const db = dropsDb([...ITEMS.values(), boots, ...[331, 332, 333, 334].map(reward), ...unsimmed(340, 2, FREYWINN)]);
		const { cards, summary } = runOf(
			rank([
				paired(wearing({ [ItemSlot.ItemSlotWaist]: BELT }), 758),
				paired(wearing({ [ItemSlot.ItemSlotBack]: CLOAK }), 757.8),
				paired(wearing({ [ItemSlot.ItemSlotFeet]: boots }), 757.5),
			]),
			{ runSources: new Set([FREYWINN_KEY, quest]), db },
		);
		expect(dropsOrderedGroups(cards, 'recommended', DROPS_ITERATIONS, null, PrecisionMetric.PrecisionMetricDps).map(entry => entry.key)).toEqual([
			quest,
			FREYWINN_KEY,
		]);
		expect(summary.farmFirst?.label).toBe(names.zone(BOTANICA));
	});

	it('names no best drop or card to farm first when nothing upgrades', () => {
		const { cards, summary } = runOf(rank([paired(wearing({ [ItemSlot.ItemSlotChest]: CHEST }), 752, {}, 1.5), paired(TWO_HANDER_GEAR, 740)]));
		expect(cards.map(entry => entry.upgrades)).toEqual([0, 0]);
		expect([summary.bestDrop, summary.farmFirst]).toEqual([null, null]);
	});
});

describe('dropsRunGroups', () => {
	it('resolves items through the faction filter but not the phase filter', () => {
		const quest = (faction: Faction) => UIItemSource.create({ source: { oneofKind: 'quest', quest: { id: 1, name: 'q', faction, zoneId: BOTANICA } } });
		const hordeOnly = makeUIItem({ id: 201, factionRestriction: UIItem_FactionRestriction.HORDE_ONLY, sources: [dropSource(BOTANICA, WARP_SPLINTER)] });
		const mixed = makeUIItem({ id: 202, sources: [quest(Faction.Horde), dropSource(BOTANICA, WARP_SPLINTER)] });
		const later = makeUIItem({ id: 203, phase: 6, sources: [dropSource(BOTANICA, WARP_SPLINTER)] });
		const results = rank([hordeOnly, mixed, later].map(entry => paired(wearing({ [ItemSlot.ItemSlotWaist]: entry }), 760)));

		const run = runOf(results, {
			runSources: new Set([WARP_SPLINTER_KEY, `quest:${BOTANICA}`]),
			db: dropsDb([...ITEMS.values(), hordeOnly, mixed, later]),
		});

		// The Horde-only item reaches no card, and the mixed one only through its drop.
		expect(run.cards.map(entry => entry.key)).toEqual([WARP_SPLINTER_KEY]);
		expect(card(WARP_SPLINTER_KEY, run).strip.map(entry => entry.itemId)).toEqual([mixed.id, later.id, WORN_GLOVES.id]);
	});

	it('names an item of a combined set the database does not hold by its id', () => {
		const set: BulkDropsCombined = { itemIds: [THORN.id, 999], leftOutIds: [RING.id], gain: 19, margin: 1.9, baselineAvg: 760 };
		const { combined } = card(WARP_SPLINTER_KEY, runOf(RESULTS, { combined: new Map([[WARP_SPLINTER_KEY, set]]) }));
		expect(combined).toMatchObject({ items: [THORN.name, '#999'], leftOut: [RING.name] });
	});
});

describe('dropsRunGroups with a random-suffix item worn with another suffix', () => {
	const results = rank([paired(SUFFIX_ROW_GEAR, 765)], SUFFIX_GEAR);
	const run = runOf(results, { db: dropsDb([...ITEMS.values(), SUFFIX_RING]) });
	const [row] = run.items.map(entry => entry.best);

	it('reads the row’s new item in the slot it sits in, not the worn copy’s', () => {
		expect(run.rowDetails.get(row)).toMatchObject({ newItem: SUFFIX_ROW_GEAR.getEquippedItem(ItemSlot.ItemSlotFinger2), slot: ItemSlot.ItemSlotFinger2 });
	});

	it('shows the item once on its card, named with the suffix the run simmed', () => {
		expect(card(WARP_SPLINTER_KEY, run).strip.map(entry => [entry.itemId, entry.name, entry.randomSuffix])).toEqual([
			[SUFFIX_RING.id, 'Band of the Monkey', MONKEY],
			[WORN_GLOVES.id, WORN_GLOVES.name, null],
		]);
		expect(card(WARP_SPLINTER_KEY, run).total).toBe(2);
		expect(run.summary.bestDrop?.name).toBe('Band of the Monkey');
	});
});

describe('dropsRunGroups rowDetails', () => {
	it('finds a row’s new item, the slot it sits in, and the run’s sources of it', () => {
		const rowOf = (entry: UIItem) => RESULTS.chains.flat().find(row => dropsNewItem(row.gear, wornItemKeys(CURRENT_GEAR))?.id === entry.id)!;
		const [thorn, helm] = [rowOf(THORN), rowOf(HELM)];

		expect(RUN.rowDetails.get(thorn)).toEqual({
			newItem: THORN_GEAR.getEquippedItem(ItemSlot.ItemSlotMainHand),
			slot: ItemSlot.ItemSlotMainHand,
			sources: [names.npc(WARP_SPLINTER), names.npc(IRON_HAND)],
		});
		expect(RUN.rowDetails.get(helm)!.sources).toEqual([]);
		expect(RUN.rowDetails.get(CURRENT)).toEqual({ newItem: null, slot: undefined, sources: [] });
	});
});

describe('dropsRunGroups combined', () => {
	const combinedOf = (set: BulkDropsCombined) => card(WARP_SPLINTER_KEY, runOf(RESULTS, { combined: new Map([[WARP_SPLINTER_KEY, set]]) })).combined;

	it('shows a set’s DPS on the current gear’s and its gain and margin in % of its own baseline, naming its items', () => {
		const view = combinedOf({ itemIds: [THORN.id, RING.id], leftOutIds: [GLOVES.id], gain: 19, margin: 1.9, baselineAvg: 760 });

		expect(view).toMatchObject({ value: DROPS_CURRENT_DPS + 19, proven: true, items: [THORN.name, RING.name], leftOut: [GLOVES.name] });
		expect(view?.pct).toBeCloseTo(2.5);
		expect(view?.marginPct).toBeCloseTo(0.25);
		expect(card(FREYWINN_KEY).combined).toBeNull();
	});

	it('reads a gain over a baseline of 0 DPS as 0%', () => {
		expect(combinedOf({ itemIds: [THORN.id], leftOutIds: [], gain: 19, margin: 1.9, baselineAvg: 0 })).toMatchObject({ pct: 0, marginPct: 0 });
	});
});

describe('dropsOrders', () => {
	it('offers Combined gain only on a run with combined results', () => {
		expect(dropsOrders(false)).toEqual(['recommended', 'gain', 'upgrades', 'zone']);
		expect(dropsOrders(true)).toEqual(['recommended', 'gain', 'upgrades', 'zone', 'combined']);
	});
});

describe('dropsOrderedGroups', () => {
	// A drop's card in the zone `detail` whose items gain `gains` over the current gear, whose first `upgrades` items
	// upgrade, and whose source drops no other item. With no backend rank, two cards' best rows compare unpaired at ±1 DPS.
	const card = (name: string, detail: string, gains: number[], upgrades: number, extra: Partial<TopGearResult> = {}): DropsSourceGroup => ({
		key: `drop:${name}`,
		label: { label: name, detail },
		items: gains.map((gain, index) => ({
			itemId: index,
			best: paired(CURRENT_GEAR, DROPS_CURRENT_DPS + gain, index === 0 ? extra : {}) as BulkRankedResult,
			upgradeRows: [],
			upgrade: index < upgrades,
			gain,
			diff: gain,
		})),
		wornIds: [],
		upgrades,
		total: gains.length,
		lootTable: gains.length,
	});
	// A is 0.5 DPS above B, inside the error. B upgrades with both its items and A with one of three, so B gains more per
	// drop. C is 10 DPS below both.
	const A = card('A', 'The Mechanar', [20, -5, -8], 1);
	const B = card('B', 'The Botanica', [19.5, 3], 2);
	const C = card('C', 'The Botanica', [10, 9, 8], 3);
	const D = card('D', 'Shadow Labyrinth', [-2], 0);
	// In `dropsRunGroups`' order.
	const GROUPS = [A, B, C, D];
	const keys = (groups: DropsSourceGroup[]) => groups.map(group => group.label.label);
	const order = (
		value: Parameters<typeof dropsOrderedGroups>[1],
		combined: ReadonlyMap<string, BulkDropsCombined> | null = null,
		metric = PrecisionMetric.PrecisionMetricDps,
	) => keys(dropsOrderedGroups(GROUPS, value, DROPS_ITERATIONS, combined, metric));

	it('Recommended breaks a tie between two best upgrades by gain per drop, and keeps cards with no upgrade last', () => {
		expect(order('recommended')).toEqual(['B', 'A', 'C', 'D']);
	});

	it('Recommended keeps best gain first between cards that do not tie, whatever their gain per drop', () => {
		// 10 DPS apart. The first gains 0.4 a drop over its 50 items, the second 10 over its 3.
		const rare = { ...card('R', 'The Mechanar', [20], 1), lootTable: 50 };
		const common = card('M', 'The Mechanar', [10, 10, 10], 3);
		expect(keys(dropsOrderedGroups([common, rare], 'recommended', DROPS_ITERATIONS, null, PrecisionMetric.PrecisionMetricDps))).toEqual(['R', 'M']);
	});

	it('Recommended keeps the gain order where the tie groups tell the two apart', () => {
		const first = card('A', 'The Mechanar', [20, -5, -8], 1, { tieGroup: 1 });
		const second = card('B', 'The Botanica', [19.5, 3], 2, { tieGroup: 2 });
		expect(keys(dropsOrderedGroups([first, second, C, D], 'recommended', DROPS_ITERATIONS, null, PrecisionMetric.PrecisionMetricDps))).toEqual([
			'A',
			'B',
			'C',
			'D',
		]);
	});

	it('Recommended ties each card with the card leading its run, so a card passes only the cards within the error of its gain', () => {
		// 2 DPS apart, inside the error of two rows at ±1, 4 DPS apart outside it. The last card gains the most per drop.
		const steps = [20, 18, 16, 14].map((gain, index) => card(`S${index}`, 'The Mechanar', index === 3 ? [gain] : [gain, -1, -2], 1));
		expect(keys(dropsOrderedGroups(steps, 'recommended', DROPS_ITERATIONS, null, PrecisionMetric.PrecisionMetricDps))).toEqual(['S0', 'S1', 'S3', 'S2']);
	});

	it('Biggest upgrade goes by best gain alone', () => {
		expect(order('gain')).toEqual(['A', 'B', 'C', 'D']);
	});

	it('Most upgrades goes by upgrade count, then share', () => {
		const half = card('E', 'Shadow Labyrinth', [15, 14, -1, -2], 2);
		expect(keys(dropsOrderedGroups([A, B, C, half, D], 'upgrades', DROPS_ITERATIONS, null, PrecisionMetric.PrecisionMetricDps))).toEqual([
			'C',
			'B',
			'E',
			'A',
			'D',
		]);
	});

	it('Zone goes by the zone, Recommended within one', () => {
		expect(order('zone')).toEqual(['D', 'B', 'C', 'A']);
	});

	it('Combined gain puts the cards with one first, largest first, and the rest after by best gain', () => {
		const combined = (gain: number): BulkDropsCombined => ({ itemIds: [], leftOutIds: [], gain, margin: 1, baselineAvg: DROPS_CURRENT_DPS });
		expect(
			order(
				'combined',
				new Map([
					[C.key, combined(30)],
					[B.key, combined(25)],
				]),
			),
		).toEqual(['C', 'B', 'A', 'D']);
	});

	it('Combined gain counts a set the stat constraints left out as none', () => {
		const set: BulkDropsCombined = { itemIds: [], leftOutIds: [], gain: -5, margin: 1, baselineAvg: DROPS_CURRENT_DPS };
		const failed: BulkDropsCombined = { ...set, gain: 0, margin: 0, baselineAvg: 0, failsConstraints: true };
		expect(
			order(
				'combined',
				new Map([
					[A.key, failed],
					[C.key, set],
				]),
			),
		).toEqual(['C', 'A', 'B', 'D']);
	});

	it('Combined gain puts a proven set above a larger one within its margin, as a single upgrade must clear it', () => {
		const combined = (gain: number, margin: number): BulkDropsCombined => ({ itemIds: [], leftOutIds: [], gain, margin, baselineAvg: DROPS_CURRENT_DPS });
		expect(
			order(
				'combined',
				new Map([
					[C.key, combined(30, 40)],
					[B.key, combined(25, 5)],
				]),
			),
		).toEqual(['B', 'C', 'A', 'D']);
	});

	it('Combined gain on DTPS puts the largest drop first and leaves a rise unproven', () => {
		const combined = (gain: number): BulkDropsCombined => ({ itemIds: [], leftOutIds: [], gain, margin: 1, baselineAvg: DROPS_CURRENT_DPS });
		expect(
			order(
				'combined',
				new Map([
					[B.key, combined(30)],
					[D.key, combined(-25)],
					[C.key, combined(-30)],
				]),
				PrecisionMetric.PrecisionMetricDtps,
			),
		).toEqual(['C', 'D', 'B', 'A']);
	});

	it('returns a copy and leaves the groups in their order', () => {
		dropsOrderedGroups(GROUPS, 'upgrades', DROPS_ITERATIONS, null, PrecisionMetric.PrecisionMetricDps);
		expect(keys(GROUPS)).toEqual(['A', 'B', 'C', 'D']);
	});
});

describe('dropsStale', () => {
	const specs = (...ids: number[]) => ids.map(id => ItemSpec.create({ id }));
	const SELECTED = specs(THORN.id, GLOVES.id);
	const RUN = { selected: SELECTED, key: 'run' };
	const now = (selected: readonly ItemSpec[], metric = PrecisionMetric.PrecisionMetricDps, key: string | null = 'run') => ({ selected, metric, key });

	it('reads as the run’s while the worn gear, the selection, the metric and the request’s key are the run’s', () => {
		expect(dropsStale(RESULTS, CURRENT_GEAR, RUN, now(SELECTED))).toBeNull();
	});

	it('reads as a gear change once the worn gear differs, whatever the selection, the metric and the key', () => {
		expect(dropsStale(RESULTS, THORN_GEAR, RUN, now(specs(GLOVES.id), PrecisionMetric.PrecisionMetricTps, 'other'))).toEqual({ kind: 'gear' });
		expect(dropsStale(RESULTS, wearing({ [ItemSlot.ItemSlotHands]: null }), RUN, now(SELECTED))).toEqual({ kind: 'gear' });
	});

	it('counts the selection of the run and of now once they differ under the run’s gear, whatever the metric and the key', () => {
		expect(dropsStale(RESULTS, CURRENT_GEAR, RUN, now([...SELECTED, ...specs(RING.id)]))).toEqual({ kind: 'selection', from: 2, to: 3 });
		expect(dropsStale(RESULTS, CURRENT_GEAR, RUN, now(specs(THORN.id, RING.id), PrecisionMetric.PrecisionMetricTps, 'other'))).toEqual({
			kind: 'selection',
			from: 2,
			to: 2,
		});
	});

	it('reads as a selection change once a selected item would be sent with another random suffix', () => {
		const run = { selected: [ItemSpec.create({ id: SUFFIX_RING.id, randomSuffix: BEAR.id })], key: 'run' };
		expect(dropsStale(RESULTS, CURRENT_GEAR, run, now([ItemSpec.create({ id: SUFFIX_RING.id, randomSuffix: MONKEY.id })]))).toEqual({
			kind: 'selection',
			from: 1,
			to: 1,
		});
	});

	it('reads as a metric change once a run now would rank on another metric than the results’ under the run’s gear and selection, whatever the key', () => {
		expect(dropsStale(RESULTS, CURRENT_GEAR, RUN, now(SELECTED, PrecisionMetric.PrecisionMetricTmi, 'other'))).toEqual({ kind: 'metric' });
		expect(
			dropsStale({ ...RESULTS, metric: PrecisionMetric.PrecisionMetricTmi }, CURRENT_GEAR, RUN, now(SELECTED, PrecisionMetric.PrecisionMetricTmi)),
		).toBeNull();
	});

	it('reads as a setup change once the request’s key differs under the run’s gear, selection and metric, and not while either key is missing', () => {
		expect(dropsStale(RESULTS, CURRENT_GEAR, RUN, now(SELECTED, PrecisionMetric.PrecisionMetricDps, 'other'))).toEqual({ kind: 'setup' });
		expect(dropsStale(RESULTS, CURRENT_GEAR, RUN, now(SELECTED, PrecisionMetric.PrecisionMetricDps, null))).toBeNull();
		expect(dropsStale(RESULTS, CURRENT_GEAR, { ...RUN, key: null }, now(SELECTED, PrecisionMetric.PrecisionMetricDps, 'other'))).toBeNull();
	});
});
