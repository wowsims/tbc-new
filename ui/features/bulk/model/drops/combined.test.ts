import { PrecisionMetric } from '@generated/proto/api';
import { Faction, GemColor, HandType, ItemSlot, ItemType } from '@generated/proto/common';
import { UIGem, type UIItem, type UIItemSource } from '@generated/proto/ui';
import type { TopGearResult } from '@sim/bulk/types';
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
	dropSource,
	FREYWINN,
	IRON_HAND,
	MECHANAR,
	SARANNIS,
	WARP_SPLINTER,
	wearingFrom,
} from '@testing/storybook/fixtures/bulk-drops';
import { makeUIItem } from '@testing/storybook/fixtures/protos';
import { describe, expect, it } from 'vitest';

import { rankEncounterResults } from '../results/results';
import type { CoreBulkSimResult } from '../run/core_sim';
import { dropsCombinedCandidates, dropsCombinedGains, type DropsCombinedSet, dropsCombinedSets } from './combined';

const WARP_SPLINTER_KEY = `drop:${BOTANICA}:${WARP_SPLINTER}`;
const IRON_HAND_KEY = `drop:${MECHANAR}:${IRON_HAND}`;
const FREYWINN_KEY = `drop:${BOTANICA}:${FREYWINN}`;
const SARANNIS_KEY = `drop:${BOTANICA}:${SARANNIS}`;

const item = (id: number, type: ItemType, sources: UIItemSource[], fields: Partial<UIItem> = {}) =>
	makeUIItem({ id, name: `Item ${id}`, type, handType: HandType.HandTypeUnknown, sources, ...fields });

const warpSplinter = [dropSource(BOTANICA, WARP_SPLINTER)];
const WORN_MAIN_HAND = item(1, ItemType.ItemTypeWeapon, [], { handType: HandType.HandTypeOneHand });
const WORN_OFF_HAND = item(2, ItemType.ItemTypeWeapon, [], { handType: HandType.HandTypeOneHand });
const WORN_RING_1 = item(3, ItemType.ItemTypeFinger, []);
const WORN_RING_2 = item(4, ItemType.ItemTypeFinger, []);
const RING = item(101, ItemType.ItemTypeFinger, warpSplinter);
const OTHER_RING = item(102, ItemType.ItemTypeFinger, warpSplinter);
const FELSTRIKER = item(103, ItemType.ItemTypeWeapon, [...warpSplinter, dropSource(MECHANAR, IRON_HAND)], { handType: HandType.HandTypeOneHand });
const TWO_HANDER = item(104, ItemType.ItemTypeWeapon, [...warpSplinter, dropSource(MECHANAR, IRON_HAND)], { handType: HandType.HandTypeTwoHand });
const GLOVES = item(105, ItemType.ItemTypeHands, warpSplinter);
const TRINKET = item(106, ItemType.ItemTypeTrinket, warpSplinter, { limitCategory: 7 });
const SAME_CATEGORY_TRINKET = item(107, ItemType.ItemTypeTrinket, warpSplinter, { limitCategory: 7 });
const LOSING_CHEST = item(108, ItemType.ItemTypeChest, warpSplinter);
const BELT = item(109, ItemType.ItemTypeWaist, [dropSource(BOTANICA, FREYWINN)]);
const sarannis = [dropSource(BOTANICA, SARANNIS)];
const oneOf = { limitCategory: 8 };
const FIRST_OF_CATEGORY = item(110, ItemType.ItemTypeHead, sarannis, oneOf);
const SECOND_OF_CATEGORY = item(111, ItemType.ItemTypeShoulder, sarannis, oneOf);
const OUTSIDE_CATEGORY = item(112, ItemType.ItemTypeChest, sarannis);
const ITEMS = [
	WORN_MAIN_HAND,
	WORN_OFF_HAND,
	WORN_RING_1,
	WORN_RING_2,
	RING,
	OTHER_RING,
	FELSTRIKER,
	TWO_HANDER,
	GLOVES,
	TRINKET,
	SAME_CATEGORY_TRINKET,
	LOSING_CHEST,
	BELT,
	FIRST_OF_CATEGORY,
	SECOND_OF_CATEGORY,
	OUTSIDE_CATEGORY,
];

const DB = dropsDbFixture(ITEMS);

const CURRENT_GEAR = wearingFrom(new Gear({}))({
	[ItemSlot.ItemSlotMainHand]: WORN_MAIN_HAND,
	[ItemSlot.ItemSlotOffHand]: WORN_OFF_HAND,
	[ItemSlot.ItemSlotFinger1]: WORN_RING_1,
	[ItemSlot.ItemSlotFinger2]: WORN_RING_2,
});
const wearing = wearingFrom(CURRENT_GEAR);
const row = (gear: Gear, gain: number): TopGearResult => ({
	gear,
	dpsMetrics: dropsMetrics(DROPS_CURRENT_DPS + gain),
	pairedErrorToBaseline: 1,
	pairedDiffToBaseline: gain,
});

const resultsOf = (rows: TopGearResult[]) =>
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
		CURRENT_GEAR,
		0,
		PrecisionMetric.PrecisionMetricDps,
	);

// Warp Splinter drops every candidate but the belt. Felstriker moves the worn main hand across, and the two trinkets share a limit category.
const RESULTS = resultsOf([
	row(wearing({ [ItemSlot.ItemSlotFinger1]: RING }), 20),
	row(wearing({ [ItemSlot.ItemSlotFinger2]: RING }), 18),
	row(wearing({ [ItemSlot.ItemSlotMainHand]: FELSTRIKER, [ItemSlot.ItemSlotOffHand]: WORN_MAIN_HAND }), 15),
	row(wearing({ [ItemSlot.ItemSlotFinger1]: OTHER_RING }), 12),
	row(wearing({ [ItemSlot.ItemSlotFinger2]: OTHER_RING }), 11),
	row(wearing({ [ItemSlot.ItemSlotHands]: GLOVES }), 10),
	row(wearing({ [ItemSlot.ItemSlotMainHand]: TWO_HANDER, [ItemSlot.ItemSlotOffHand]: null }), 8),
	row(wearing({ [ItemSlot.ItemSlotTrinket1]: TRINKET }), 6),
	row(wearing({ [ItemSlot.ItemSlotTrinket2]: SAME_CATEGORY_TRINKET }), 5),
	row(wearing({ [ItemSlot.ItemSlotWaist]: BELT }), 9),
	row(wearing({ [ItemSlot.ItemSlotChest]: LOSING_CHEST }), -4),
]);
const SETS = dropsCombinedSets(DB, RESULTS, [WARP_SPLINTER_KEY, IRON_HAND_KEY, FREYWINN_KEY], Faction.Alliance, PrecisionMetric.PrecisionMetricDps);

const ids = (gear: Gear) =>
	Object.fromEntries(gear.getItemSlots().flatMap(slot => (gear.getEquippedItem(slot) ? [[slot, gear.getEquippedItem(slot)!.id]] : [])));

describe('dropsCombinedSets', () => {
	it('wears a card’s upgrades together, largest gain first, leaving out what a slot or limit category conflict keeps out', () => {
		const set = SETS.get(WARP_SPLINTER_KEY)!;
		expect(set.itemIds).toEqual([RING.id, FELSTRIKER.id, OTHER_RING.id, GLOVES.id, TRINKET.id]);
		expect(set.leftOutIds).toEqual([TWO_HANDER.id, SAME_CATEGORY_TRINKET.id]);
		// The second ring takes the slot the first left free, and Felstriker brings the worn main hand into the off hand.
		expect(ids(set.gear)).toEqual({
			[ItemSlot.ItemSlotMainHand]: FELSTRIKER.id,
			[ItemSlot.ItemSlotOffHand]: WORN_MAIN_HAND.id,
			[ItemSlot.ItemSlotFinger1]: RING.id,
			[ItemSlot.ItemSlotFinger2]: OTHER_RING.id,
			[ItemSlot.ItemSlotHands]: GLOVES.id,
			[ItemSlot.ItemSlotTrinket1]: TRINKET.id,
		});
	});

	it('sims no set for a card whose upgrades all want the same hands, nor for a card with one upgrade', () => {
		expect([...SETS.keys()]).toEqual([WARP_SPLINTER_KEY]);
	});

	it('wears one item of a limit category', () => {
		const results = resultsOf([
			row(wearing({ [ItemSlot.ItemSlotHead]: FIRST_OF_CATEGORY }), 30),
			row(wearing({ [ItemSlot.ItemSlotShoulder]: SECOND_OF_CATEGORY }), 25),
			row(wearing({ [ItemSlot.ItemSlotChest]: OUTSIDE_CATEGORY }), 20),
		]);
		const set = dropsCombinedSets(DB, results, [SARANNIS_KEY], Faction.Alliance, PrecisionMetric.PrecisionMetricDps).get(SARANNIS_KEY)!;
		expect(set.itemIds).toEqual([FIRST_OF_CATEGORY.id, OUTSIDE_CATEGORY.id]);
		expect(set.leftOutIds).toEqual([SECOND_OF_CATEGORY.id]);
	});
});

describe('dropsCombinedGains', () => {
	const COMBINED_BASELINE = 700;
	const RED = UIGem.create({ id: 1, color: GemColor.GemColorRed });
	const BLUE = UIGem.create({ id: 2, color: GemColor.GemColorBlue });
	const SOCKETED_RING: UIItem = { ...RING, gemSockets: [GemColor.GemColorRed] };
	const gemmed = (gear: Gear, gem: UIGem) =>
		new Gear({
			...gear.asMap(),
			[ItemSlot.ItemSlotFinger1]: new EquippedItem({ item: SOCKETED_RING, gems: [gem] }),
		});
	const setOf = (gear: Gear): DropsCombinedSet => ({ gear, itemIds: [RING.id, GLOVES.id], leftOutIds: [BELT.id] });
	const resultOf = (rows: TopGearResult[], skippedByConstraints = 0): CoreBulkSimResult => ({
		referenceDpsMetrics: dropsMetrics(COMBINED_BASELINE),
		baseline: null,
		topGearResults: rows,
		skippedByConstraints,
		checkedByConstraints: 2,
		iterations: DROPS_ITERATIONS,
		metrics: {},
	});
	const RING_AND_GLOVES = wearing({ [ItemSlot.ItemSlotFinger1]: RING, [ItemSlot.ItemSlotHands]: GLOVES });
	const RING_AND_BELT = wearing({ [ItemSlot.ItemSlotFinger1]: RING, [ItemSlot.ItemSlotWaist]: BELT });

	it('finds a set’s gain by its candidate, whatever gems the sim returns it in', () => {
		const sets = new Map([
			['a', setOf(gemmed(RING_AND_GLOVES, RED))],
			['b', setOf(gemmed(RING_AND_BELT, RED))],
		]);
		expect(dropsCombinedCandidates(sets)).toHaveLength(2);
		// The gem optimizer gemmed both anew, and the ranking put the second first.
		const gains = dropsCombinedGains(
			sets,
			resultOf([
				{ ...row(gemmed(RING_AND_BELT, BLUE), 40), candidateIndex: 1 },
				{ ...row(gemmed(RING_AND_GLOVES, BLUE), 30), candidateIndex: 0 },
			]),
			CURRENT_GEAR,
		);
		expect([...gains].map(([key, { gain, baselineAvg, failsConstraints }]) => [key, gain, baselineAvg, failsConstraints])).toEqual([
			['a', 30, COMBINED_BASELINE, undefined],
			['b', 40, COMBINED_BASELINE, undefined],
		]);
		expect(gains.get('a')!.margin).toBeCloseTo(ROUND_Z95);
	});

	it('sends two cards’ sets in the same items as one candidate, as the request drops the second, and reads it for both', () => {
		const sets = new Map([
			['a', setOf(gemmed(RING_AND_GLOVES, RED))],
			['b', setOf(gemmed(RING_AND_GLOVES, BLUE))],
			['c', setOf(gemmed(RING_AND_BELT, RED))],
		]);
		expect(dropsCombinedCandidates(sets)).toHaveLength(2);
		const gains = dropsCombinedGains(
			sets,
			resultOf([
				{ ...row(RING_AND_GLOVES, 30), candidateIndex: 0 },
				{ ...row(RING_AND_BELT, 20), candidateIndex: 1 },
			]),
			CURRENT_GEAR,
		);
		expect([...gains.values()].map(({ gain }) => gain)).toEqual([30, 30, 20]);
	});

	it('shows no gain for a set the stat constraints left out, and nothing for one the sim did not return for another reason', () => {
		const sets = new Map([
			['a', setOf(RING_AND_GLOVES)],
			['b', setOf(RING_AND_BELT)],
		]);
		const rows = [{ ...row(RING_AND_BELT, 20), candidateIndex: 1 }];
		expect(dropsCombinedGains(sets, resultOf(rows, 1), CURRENT_GEAR).get('a')).toEqual({
			itemIds: [RING.id, GLOVES.id],
			leftOutIds: [BELT.id],
			gain: 0,
			margin: 0,
			baselineAvg: 0,
			failsConstraints: true,
		});
		expect([...dropsCombinedGains(sets, resultOf(rows), CURRENT_GEAR).keys()]).toEqual(['b']);
	});
});
