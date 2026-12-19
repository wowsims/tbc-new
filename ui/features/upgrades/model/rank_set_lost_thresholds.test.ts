import { describe, expect, it, vi } from 'vitest';

import {
	bsvDps,
	expectNear,
	FLOOR,
	fut,
	ITEM_VALUE,
	MALORNE,
	NEUTRAL,
	NEUTRAL_HANDS_LEGS,
	runScenario,
	setPool,
	TH_HANDS_LEGS,
	thRow,
	THUNDERHEART,
	THUNDERHEART_4PC_BONUS,
	withSetValues,
	wornGear,
} from '../testing/set_bonus_scenario';
import { rankableSetPotential } from './engine/set-potential';

vi.mock('@sim/proto/database', importOriginal => import('../testing/database_mock').then(m => m.withTestDatabase(importOriginal)));

describe('every lost set threshold', () => {
	it("the legs row's substituted added pieces break Malorne 2pc, and that break is measured", async () => {
		const itemValue = new Map(ITEM_VALUE);
		for (const id of [THUNDERHEART.wrist, THUNDERHEART.waist, THUNDERHEART.feet]) itemValue.set(id, 150);
		const { ranking: r } = await runScenario({
			worn: wornGear({
				chest: MALORNE.chest,
				hands: MALORNE.hands,
				legs: MALORNE.legs,
			}),
			pool: [
				{ itemId: THUNDERHEART.wrist, slot: 'wrist' },
				{ itemId: THUNDERHEART.waist, slot: 'waist' },
				{ itemId: THUNDERHEART.feet, slot: 'feet' },
				{ itemId: THUNDERHEART.hands, slot: 'hands' },
				{ itemId: THUNDERHEART.legs, slot: 'legs' },
				{ itemId: NEUTRAL.chest[0], slot: 'chest' },
				{ itemId: NEUTRAL.hands[0], slot: 'hands' },
			],
			itemValue,
		});
		const legs = thRow(r, THUNDERHEART.legs);
		expectNear(legs.deltaDps, 100, 0.5);
		expect(legs.setContext?.singleBreaks ?? []).toEqual([]);
		expect((legs.setContext?.futureBonuses ?? []).map(fut)).toEqual([
			{ threshold: 2, piecesNeeded: 2 },
			{ threshold: 3, piecesNeeded: 3 },
			{ threshold: 4, piecesNeeded: 4 },
			{ threshold: 5, piecesNeeded: 5 },
		]);
		expectNear(bsvDps(r, 640, 2)!, 40, 0.5);
		for (const f of legs.setContext?.futureBonuses ?? []) {
			expect(f.breaks ?? []).toEqual([]);
		}
		expectNear(rankableSetPotential(legs, FLOOR), 580, 0.5);
		const measured = (r.brokenSetValues ?? []).filter(b => b.dps !== undefined).length;
		expect(measured).toBe(1);
		for (const [id, credit] of [
			[THUNDERHEART.wrist, 530],
			[THUNDERHEART.waist, 530],
			[THUNDERHEART.feet, 530],
			[THUNDERHEART.hands, 580],
		] as const) {
			const row = thRow(r, id);
			expectNear(rankableSetPotential(row, FLOOR), credit, 0.5);
		}
	});

	it("an owned row's swap adds no piece, so it gets no future credit", async () => {
		const { ranking: r } = await runScenario({
			worn: wornGear({ hands: THUNDERHEART.hands, legs: THUNDERHEART.legs }),
			pool: [
				{ itemId: THUNDERHEART.hands, slot: 'hands' },
				{ itemId: THUNDERHEART.head, slot: 'head' },
				{ itemId: THUNDERHEART.shoulder, slot: 'shoulder' },
				{ itemId: THUNDERHEART.chest, slot: 'chest' },
			],
		});
		expect((r.setBonuses ?? []).filter(b => b.setId === 676 && b.threshold === 2)).toEqual([]);
		const owned = thRow(r, THUNDERHEART.hands);
		expect(owned.owned).toBe(true);
		expect(owned.setContext?.piecesWornBefore).toBe(2);
		expect(owned.setContext?.piecesAfterSwap).toBe(2);
		expect(owned.setContext?.futureBonuses).toBeUndefined();
		expect(rankableSetPotential(owned, FLOOR)).toBe(0);
		const head = thRow(r, THUNDERHEART.head);
		expect((head.setContext?.futureBonuses ?? []).map(fut)).toEqual([
			{ threshold: 4, piecesNeeded: 2 },
			{ threshold: 5, piecesNeeded: 3 },
		]);
		expectNear(rankableSetPotential(head, FLOOR), 180, 0.5);
	});
});

describe('two-sim set values use the item bar', () => {
	it('a worn-set ladder rung worth 3.5, se 0.5, is counted and charged', async () => {
		const { ranking: r } = await runScenario({
			worn: TH_HANDS_LEGS,
			pool: [...setPool(MALORNE), ...NEUTRAL_HANDS_LEGS],
			itemValue: withSetValues(Object.values(MALORNE)),
			setBonuses: { 676: { b2: 3.5, b4: THUNDERHEART_4PC_BONUS }, 640: { b2: 40, b4: 30 } },
			iterations: 7200,
		});
		const th2 = (r.wornSetLadder ?? []).find(e => e.setId === 676 && e.count === 2);
		expect(th2?.dps).toBeCloseTo(3.5, 9);
		expect(th2?.se).toBeCloseTo(0.5, 9);
		expect(th2?.counted).toBe(true);
		expect(bsvDps(r, 676, 2)).toBeCloseTo(3.5, 9);
	});
});
