import { describe, expect, it, vi } from 'vitest';

import {
	bonusGearSimCount,
	bonusOf,
	brk,
	CHEST_SLOT,
	COPY_OFFSET,
	CRYPTSTALKER,
	CRYSTALFORGE,
	FLOOR,
	futureOf,
	HANDS_SLOT,
	idsOf,
	JUSTICAR,
	LEGS_SLOT,
	MALORNE,
	MALORNE_SHOULDER_CHEST_SCENARIO,
	PRIMAL_INTENT,
	runScenario,
	type Scenario,
	type ScenarioRow,
	SET_BONUSES,
	SET_KEPT_OFFSET,
	setPool,
	setSkipLines,
	SHOULDER_SLOT,
	simFailedLine,
	sortedIds,
	TH_FOUR,
	TH_FOUR_INTERACTION_SCENARIO,
	TH_FOUR_POOL,
	thRow,
	THUNDERHEART,
	WASTEWALKER,
	withValues,
	wornGear,
} from '../testing/set_bonus_scenario';
import { MemoryStore } from './engine/seams/store';
import {
	canBeCredited,
	crossingLabelCount,
	rankableSetPotential,
	setBonusSubLine,
	setCreditUnmeasured,
	setPotentialBreakdown,
	setPotentialIncrements,
} from './engine/set-potential';
import { SIM_ORDER } from './engine/slots';

vi.mock('@sim/proto/database', importOriginal => import('../testing/database_mock').then(m => m.withTestDatabase(importOriginal)));

function termsOf(row: Pick<ScenarioRow, 'setContext'>) {
	return setPotentialBreakdown(row.setContext, FLOOR).terms;
}

function incrementsOf(row: Pick<ScenarioRow, 'setContext'>) {
	return setPotentialIncrements(row.setContext, FLOOR)?.map(s => [
		s.threshold,
		s.pieces.map(p => p.itemId),
		Number(s.dps.toFixed(9)),
		s.isCredited,
		s.broken.map(b => [b.setId, b.threshold]),
	]);
}

const WRIST_SLOT = SIM_ORDER.indexOf('wrist');

describe('set rows valued by simmed gear', () => {
	it('a bonus that measures 0 on identical gear although its pieces combine earns nothing', async () => {
		const scenario: Scenario = {
			worn: wornGear({}),
			pool: setPool(JUSTICAR),
			itemValue: withValues(Object.values(JUSTICAR).map(id => [id, -30] as const)),
			setBonuses: { ...SET_BONUSES, 626: { b2: 0, b4: 0 } },
			interactions: [{ ids: Object.values(JUSTICAR), dps: 17 }],
		};
		const on = await runScenario(scenario);
		for (const t of [2, 3, 4]) {
			const b = bonusOf(on.ranking, 626, t);
			expect(b?.sameGearDps).toBe(0);
			expect(b?.belowNoise).toBe(true);
		}
		const justicarIds = new Set<number>(Object.values(JUSTICAR));
		expect(on.calls.filter(ids => !ids.some(id => id >= COPY_OFFSET) && ids.filter(id => justicarIds.has(id)).length >= 2)).toEqual([]);
		expect(bonusGearSimCount(on)).toBe(0);
		for (const id of Object.values(JUSTICAR)) {
			expect(rankableSetPotential(thRow(on.ranking, id), FLOOR)).toBe(0);
		}
	});

	it("a row inside the 4-piece group is credited from its credited gear's sim, interaction included", async () => {
		const { ranking: r } = await runScenario(TH_FOUR_INTERACTION_SCENARIO);
		expect(bonusOf(r, 676, 2)?.sameGearDps).toBeCloseTo(50, 9);
		expect(bonusOf(r, 676, 4)?.sameGearDps).toBeCloseTo(80, 9);
		expect(bonusOf(r, 676, 3)?.belowNoise).toBe(true);
		const hands = thRow(r, THUNDERHEART.hands);
		expect(hands.setContext?.singleDeltaDps).toBeCloseTo(100, 9);
		expect(futureOf(hands, 4)?.bonusGearDps).toBeCloseTo(490, 9);
		expect(futureOf(hands, 3)?.belowNoise).toBe(true);
		expect(setCreditUnmeasured(hands.setContext)).toBe(false);
		const credit = rankableSetPotential(hands, FLOOR);
		expect(credit).toBeCloseTo(390, 9);
		expect(hands.deltaDps + credit).toBeCloseTo(490, 9);
		expect(termsOf(hands).map(t => [t.threshold, t.isCredited])).toEqual([
			[2, false],
			[4, true],
		]);
		expect(incrementsOf(hands)).toEqual([
			[2, [THUNDERHEART.chest], 150, false, []],
			[4, [THUNDERHEART.shoulder, THUNDERHEART.legs], 240, true, []],
		]);
		for (const id of TH_FOUR) {
			const row = thRow(r, id);
			const c = rankableSetPotential(row, FLOOR);
			const credited = termsOf(row).find(t => t.isCredited)!;
			expect(row.deltaDps + c).toBeCloseTo(credited.bonusGearDps, 6);
		}
	});

	it('a row whose 4pc does not pay is credited at the 2pc', async () => {
		const { ranking: r } = await runScenario({
			...TH_FOUR_INTERACTION_SCENARIO,
			setBonuses: { ...SET_BONUSES, 676: { b2: 50, b4: 10 } },
			itemValue: withValues([
				[THUNDERHEART.shoulder, -40],
				[THUNDERHEART.legs, -40],
			]),
		});
		const hands = thRow(r, THUNDERHEART.hands);
		expect(termsOf(hands).map(t => [t.threshold, t.isCredited])).toEqual([
			[2, true],
			[4, false],
		]);
		const credit = rankableSetPotential(hands, FLOOR);
		expect(hands.deltaDps + credit).toBeCloseTo(250, 9);
		expect(futureOf(hands, 2)?.pieces?.map(p => p.itemId)).toEqual([THUNDERHEART.chest]);
		expect(incrementsOf(hands)).toEqual([[2, [THUNDERHEART.chest], 150, true, []]]);
	});

	it('a row in the 4-piece group only keeps its own break and is credited from its credited gear', async () => {
		const { ranking: r } = await runScenario({
			worn: wornGear({ hands: MALORNE.hands, legs: MALORNE.legs }),
			pool: TH_FOUR_POOL,
		});
		expect(sortedIds(bonusOf(r, 676, 2)?.addedPieceIds)).toEqual([THUNDERHEART.chest, THUNDERHEART.shoulder]);
		const hands = thRow(r, THUNDERHEART.hands);
		expect((hands.setContext?.singleBreaks ?? []).map(brk)).toEqual([{ setId: 640, threshold: 2, dps: 40 }]);
		const credit = rankableSetPotential(hands, FLOOR);
		expect(credit).toBeCloseTo(430, 9);
		expect(hands.deltaDps + credit).toBeCloseTo(490, 9);
		expect(termsOf(hands).find(t => t.isCredited)?.threshold).toBe(4);
	});

	it('a row outside the groups moves one for one with its own value', async () => {
		const on = async (v: number) => {
			const { ranking } = await runScenario({
				...TH_FOUR_INTERACTION_SCENARIO,
				pool: [...TH_FOUR_POOL, { itemId: THUNDERHEART.wrist, slot: 'wrist' }],
				itemValue: withValues([[THUNDERHEART.wrist, v]]),
			});
			const row = thRow(ranking, THUNDERHEART.wrist);
			return row.deltaDps + rankableSetPotential(row, FLOOR);
		};
		const at10 = await on(10);
		expect(at10).toBeCloseTo(440, 9);
		expect((await on(35)) - at10).toBeCloseTo(25, 9);
	});

	it("a failed check sim makes the set's rows unmeasured; a failed bonus-gear sim, only its row", async () => {
		const base: Scenario = {
			worn: wornGear({}),
			pool: TH_FOUR_POOL,
		};
		const failedCheck = await runScenario({
			...base,
			failWhen: ids => ids.includes(COPY_OFFSET + THUNDERHEART.shoulder),
		});
		expect(bonusOf(failedCheck.ranking, 676, 4)?.unmeasured).toBe('sim-failed');
		expect(bonusOf(failedCheck.ranking, 676, 4)?.sameGearDps).toBeUndefined();
		expect(setSkipLines(failedCheck.ranking)).toEqual([simFailedLine(4)]);
		for (const id of TH_FOUR) {
			const row = thRow(failedCheck.ranking, id);
			expect(setCreditUnmeasured(row.setContext)).toBe(true);
			expect(rankableSetPotential(row, FLOOR)).toBe(0);
			expect(setBonusSubLine(row.setContext, true)).toBe('not_counted');
		}
		const thSlots = [SHOULDER_SLOT, CHEST_SLOT, HANDS_SLOT, LEGS_SLOT];
		const bonusGearFail = await runScenario({
			...base,
			failWhen: ids => ids[SHOULDER_SLOT] === THUNDERHEART.shoulder && thSlots.filter(slot => ids[slot] !== 0).length === 2,
		});
		const pauldrons = thRow(bonusGearFail.ranking, THUNDERHEART.shoulder);
		expect(futureOf(pauldrons, 2)?.bonusGearDps).toBeUndefined();
		const bonusGearLines = setSkipLines(bonusGearFail.ranking);
		expect(bonusGearLines).toContainEqual(simFailedLine(2, true));
		expect(new Set(bonusGearLines.map(l => `${l.field}|${l.detail}`)).size).toBe(bonusGearLines.length);
		expect(rankableSetPotential(pauldrons, FLOOR)).toBe(0);
		expect(setCreditUnmeasured(pauldrons.setContext)).toBe(true);
		for (const id of [THUNDERHEART.chest, THUNDERHEART.hands, THUNDERHEART.legs]) {
			expect(rankableSetPotential(thRow(bonusGearFail.ranking, id), FLOOR)).toBeCloseTo(430, 9);
		}
	});

	it('a count with no bonus runs its two check sims on its added pieces and nothing else, and no row counts it as a set-bonus term', async () => {
		const { ranking: r, calls } = await runScenario({
			worn: wornGear({ hands: MALORNE.hands, legs: MALORNE.legs }),
			pool: [...TH_FOUR_POOL, { itemId: THUNDERHEART.wrist, slot: 'wrist' }],
		});
		const three = bonusOf(r, 676, 3);
		expect(three?.sameGearDps).toBe(0);
		expect(three?.belowNoise).toBe(true);
		expect(sortedIds(three?.addedPieceIds)).toEqual([THUNDERHEART.chest, THUNDERHEART.shoulder, THUNDERHEART.wrist]);
		const onThreeGear = (ids: readonly number[]) =>
			ids[CHEST_SLOT] === THUNDERHEART.chest &&
			ids[WRIST_SLOT] === THUNDERHEART.wrist &&
			ids[HANDS_SLOT] === MALORNE.hands &&
			ids[LEGS_SLOT] === MALORNE.legs;
		const threeGear = calls.filter(onThreeGear);
		expect(
			threeGear
				.map(ids => ids[SHOULDER_SLOT]!)
				.filter(id => id >= COPY_OFFSET)
				.sort((a, b) => a - b),
		).toEqual([COPY_OFFSET + THUNDERHEART.shoulder, SET_KEPT_OFFSET + THUNDERHEART.shoulder]);
		expect(threeGear.filter(ids => ids[SHOULDER_SLOT] === THUNDERHEART.shoulder)).toEqual([]);
		for (const id of [THUNDERHEART.shoulder, THUNDERHEART.chest, THUNDERHEART.wrist, THUNDERHEART.hands]) {
			const row = thRow(r, id);
			expect(termsOf(row).map(t => t.threshold)).toEqual([2, 4]);
		}
	});

	it('a set whose only bonus needs 3 pieces can be credited', async () => {
		const { ranking: r } = await runScenario({
			worn: wornGear({}),
			pool: setPool(PRIMAL_INTENT),
			itemValue: withValues(Object.values(PRIMAL_INTENT).map(id => [id, 100] as const)),
			setBonuses: { ...SET_BONUSES, 619: { b2: 0, b3: 25, b4: 0 } },
		});
		const chest = thRow(r, PRIMAL_INTENT.chest);
		expect(futureOf(chest, 2)?.belowNoise).toBe(true);
		expect(canBeCredited(futureOf(chest, 3)!, FLOOR)).toBe(true);
		expect(futureOf(chest, 3)?.bonusGearDps).toBeCloseTo(325, 9);
		expect(termsOf(chest).find(t => t.isCredited)?.threshold).toBe(3);
		expect(rankableSetPotential(chest, FLOOR)).toBeCloseTo(225, 9);
	});

	it("a failed crossing check sim leaves the check not cleared and shows the sim's error", async () => {
		const { ranking } = await runScenario({
			worn: wornGear({ chest: CRYSTALFORGE.chest }),
			pool: [
				{ itemId: CRYSTALFORGE.hands, slot: 'hands' },
				{ itemId: CRYSTALFORGE.legs, slot: 'legs' },
			],
			itemValue: withValues(Object.values(CRYSTALFORGE).map(id => [id, 100] as const)),
			setBonuses: { ...SET_BONUSES, 629: { b2: 30, b4: 0 } },
			failWhen: ids => ids.includes(COPY_OFFSET + CRYSTALFORGE.chest) && ids.includes(CRYSTALFORGE.hands) && !ids.includes(CRYSTALFORGE.legs),
		});
		expect(ranking.crossingChecks).toEqual([{ setId: 629, count: 2, itemId: CRYSTALFORGE.hands, cleared: false }]);
		expect(setSkipLines(ranking)).toEqual([simFailedLine(2)]);
	});

	it("one added piece crosses a bonus only when that count's crossing check clears", async () => {
		const crystalforge = (b2: number) =>
			runScenario({
				worn: wornGear({ chest: CRYSTALFORGE.chest }),
				pool: [
					{ itemId: CRYSTALFORGE.hands, slot: 'hands' },
					{ itemId: CRYSTALFORGE.legs, slot: 'legs' },
				],
				itemValue: withValues(Object.values(CRYSTALFORGE).map(id => [id, 100] as const)),
				setBonuses: { ...SET_BONUSES, 629: { b2, b4: 0 } },
			});
		const yes = (await crystalforge(30)).ranking;
		expect(yes.crossingChecks).toEqual([
			{
				setId: 629,
				count: 2,
				itemId: CRYSTALFORGE.hands,
				dps: 30,
				se: expect.any(Number),
				cleared: true,
			},
		]);
		const hands = thRow(yes, CRYSTALFORGE.hands);
		expect(hands.setContext?.crossesThreshold).toBe(true);
		expect(crossingLabelCount(hands.setContext)).toBe(2);
		const no = (await crystalforge(0)).ranking;
		expect(no.crossingChecks?.map(g => [g.count, g.dps, g.cleared])).toEqual([[2, 0, false]]);
		const handsNo = thRow(no, CRYSTALFORGE.hands);
		expect(handsNo.setContext?.crossesThreshold).toBe(false);
		expect(crossingLabelCount(handsNo.setContext)).toBeNull();

		const { ranking: pi } = await runScenario({
			worn: wornGear({
				chest: PRIMAL_INTENT.chest,
				wrist: PRIMAL_INTENT.wrist,
			}),
			pool: [{ itemId: PRIMAL_INTENT.waist, slot: 'waist' }],
			itemValue: withValues(Object.values(PRIMAL_INTENT).map(id => [id, 100] as const)),
			setBonuses: { ...SET_BONUSES, 619: { b2: 0, b3: 25, b4: 0 } },
		});
		const waist = thRow(pi, PRIMAL_INTENT.waist);
		expect(waist.setContext?.crossesThreshold).toBe(true);
		expect(crossingLabelCount(waist.setContext)).toBe(3);
	});

	it('a set with bonuses above 4 pieces gets every count, and a row can be credited at 8', async () => {
		const { ranking: r } = await runScenario({
			worn: wornGear({}),
			pool: setPool(CRYPTSTALKER),
			itemValue: withValues(Object.values(CRYPTSTALKER).map(id => [id, 100] as const)),
			setBonuses: { ...SET_BONUSES, 530: { b2: 10, b4: 20, b6: 30, b8: 40 } },
		});
		expect((r.setBonuses ?? []).filter(b => b.setId === 530).map(b => [b.threshold, b.belowNoise ?? false, b.sameGearDps])).toEqual([
			[2, false, 10],
			[3, true, 0],
			[4, false, 20],
			[5, true, 0],
			[6, false, 30],
			[7, true, 0],
			[8, false, 40],
		]);
		const hands = thRow(r, CRYPTSTALKER.hands);
		expect(termsOf(hands).find(t => t.isCredited)?.threshold).toBe(8);
		expect(rankableSetPotential(hands, FLOOR)).toBeCloseTo(800, 9);
	});

	it('two partners that share a worn-bonus loss pair best with each other', async () => {
		const { ranking } = await runScenario(MALORNE_SHOULDER_CHEST_SCENARIO);
		const pauldrons = thRow(ranking, THUNDERHEART.shoulder);
		expect(pauldrons.deltaDps).toBeCloseTo(-82, 9);
		expect(futureOf(pauldrons, 2)?.pieces?.map(p => p.itemId)).toEqual([THUNDERHEART.chest]);
		expect(futureOf(pauldrons, 2)?.bonusGearDps).toBeCloseTo(-20, 9);
		expect(incrementsOf(thRow(ranking, THUNDERHEART.hands))).toEqual([
			[2, [THUNDERHEART.legs], 38, false, []],
			[4, [THUNDERHEART.shoulder, THUNDERHEART.chest], 10, true, [[640, 2]]],
		]);
	});

	it('a partner set that loses a worn bonus no single swap loses is charged for it', async () => {
		const scenario: Scenario = {
			worn: wornGear({
				shoulder: WASTEWALKER.shoulder,
				chest: WASTEWALKER.chest,
				hands: WASTEWALKER.hands,
			}),
			pool: [
				{ itemId: THUNDERHEART.shoulder, slot: 'shoulder' },
				{ itemId: THUNDERHEART.chest, slot: 'chest' },
				{ itemId: THUNDERHEART.wrist, slot: 'wrist' },
				{ itemId: THUNDERHEART.waist, slot: 'waist' },
				{ itemId: THUNDERHEART.legs, slot: 'legs' },
			],
			setBonuses: { ...SET_BONUSES, 659: { b2: 30, b4: 0 } },
			itemValue: withValues([
				[THUNDERHEART.shoulder, 110],
				[THUNDERHEART.chest, 110],
			]),
		};
		const legs = thRow((await runScenario(scenario)).ranking, THUNDERHEART.legs);
		expect(futureOf(legs, 4)?.pieces?.map(p => p.itemId)).toEqual([THUNDERHEART.chest, THUNDERHEART.wrist, THUNDERHEART.waist]);
		expect(futureOf(legs, 4)?.breaks ?? []).toEqual([]);
		expect(futureOf(legs, 4)?.bonusGearDps).toBeCloseTo(540, 9);
	});

	it('the partner rule is close-calls, sims each close partner set once, and sims none again on a second run', async () => {
		const store = new MemoryStore();
		const first = await runScenario({ ...MALORNE_SHOULDER_CHEST_SCENARIO, store });
		const again = await runScenario({ ...MALORNE_SHOULDER_CHEST_SCENARIO, store });
		expect(again.runCount).toBe(0);
		for (const partner of [
			{ chest: THUNDERHEART.chest },
			{ chest: MALORNE.chest, hands: THUNDERHEART.hands },
			{ chest: MALORNE.chest, legs: THUNDERHEART.legs },
		]) {
			const gear = JSON.stringify(idsOf({ shoulder: THUNDERHEART.shoulder, ...partner }));
			expect(first.calls.filter(ids => JSON.stringify(ids) === gear)).toHaveLength(1);
		}
	});

	it('partner sets that do not nest are each valued by their own total', async () => {
		const { ranking: r } = await runScenario({
			worn: wornGear(PRIMAL_INTENT),
			pool: [
				{ itemId: THUNDERHEART.chest, slot: 'chest' },
				{ itemId: THUNDERHEART.wrist, slot: 'wrist' },
				{ itemId: THUNDERHEART.hands, slot: 'hands' },
				{ itemId: THUNDERHEART.waist, slot: 'waist' },
				{ itemId: THUNDERHEART.legs, slot: 'legs' },
			],
			setBonuses: { ...SET_BONUSES, 619: { b2: 50, b3: 30, b4: 0 } },
			itemValue: withValues([
				[THUNDERHEART.chest, 120],
				[THUNDERHEART.wrist, 120],
				[THUNDERHEART.waist, 120],
				[THUNDERHEART.hands, 110],
			]),
		});
		const legs = thRow(r, THUNDERHEART.legs);
		const terms = termsOf(legs);
		expect(terms.map(t => [t.threshold, t.pieces.map(p => p.itemId)])).toEqual([
			[2, [THUNDERHEART.hands]],
			[4, [THUNDERHEART.chest, THUNDERHEART.wrist, THUNDERHEART.waist]],
		]);
		expect(terms.map(t => t.bonusGearDps)).toEqual([260, 510]);
		expect(terms.map(t => t.isCredited)).toEqual([false, true]);
		expect(rankableSetPotential(legs, FLOOR)).toBeCloseTo(510 - 100, 9);
		expect(setPotentialIncrements(legs.setContext, FLOOR)).toBeNull();
	});
});
