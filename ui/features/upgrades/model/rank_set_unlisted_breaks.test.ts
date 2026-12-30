import { describe, expect, it, vi } from 'vitest';

import {
	brk,
	bsvDps,
	CRYPTSTALKER,
	expectNear,
	FLOOR,
	futB,
	MALORNE,
	NEUTRAL,
	PRIMAL_INTENT,
	PURSUIT,
	runScenario,
	type ScenarioRanking,
	type ScenarioRow,
	SET_BONUSES,
	setPool,
	thRow,
	THUNDERHEART,
	WASTEWALKER,
	withSetValues,
	wornGear,
} from '../testing/set_bonus_scenario';
import { rankableSetPotential, setPotentialBreakdown } from './engine/set-potential';

vi.mock('@sim/proto/database', importOriginal => import('../testing/database_mock').then(m => m.withTestDatabase(importOriginal)));

const wornSetCountsOf = (ranking: ScenarioRanking, setId: number) =>
	(ranking.wornSetLadder ?? []).filter(e => e.setId === setId).map(e => [e.count, e.dps === undefined ? undefined : Math.round(e.dps), e.counted]);

const futureBreaks = (row: ScenarioRow) => (row.setContext?.futureBonuses ?? []).map(f => [f.threshold, (f.breaks ?? []).map(b => [b.setId, b.threshold])]);

describe('set breaks with no list', () => {
	it('a worn bonus from a set no hand-kept table lists is measured and charged', async () => {
		const { ranking: r } = await runScenario({
			worn: wornGear(WASTEWALKER),
			pool: setPool({
				shoulder: MALORNE.shoulder,
				chest: MALORNE.chest,
				hands: MALORNE.hands,
				legs: MALORNE.legs,
			}),
			itemValue: withSetValues(Object.values(MALORNE)),
			setBonuses: { ...SET_BONUSES, 659: { b2: 30, b4: 20 } },
		});
		expectNear(r.baseline.dps, 3050, 0.5);
		expect(wornSetCountsOf(r, 659)).toEqual([
			[2, 30, true],
			[3, 0, false],
			[4, 20, true],
		]);
		expectNear(bsvDps(r, 659, 4)!, 20, 0.5);
		expectNear(bsvDps(r, 659, 2)!, 30, 0.5);
		expect(bsvDps(r, 659, 3)).toBeUndefined();
		const mantle = thRow(r, MALORNE.shoulder);
		expectNear(mantle.deltaDps, 80, 0.5);
		expect((mantle.setContext?.singleBreaks ?? []).map(brk)).toEqual([{ setId: 659, threshold: 4, dps: 20 }]);
		expect((mantle.setContext?.futureBonuses ?? []).map(futB)).toEqual([
			{
				threshold: 2,
				piecesNeeded: 2,
				breaks: [{ setId: 659, threshold: 4, dps: 20 }],
			},
			{ threshold: 3, piecesNeeded: 3, breaks: [] },
			{
				threshold: 4,
				piecesNeeded: 4,
				breaks: [
					{ setId: 659, threshold: 4, dps: 20 },
					{ setId: 659, threshold: 2, dps: 30 },
				],
			},
		]);
		const credit = rankableSetPotential(mantle, FLOOR);
		expect(credit).toBeCloseTo(380, 9);
		const outcomes = setPotentialBreakdown(mantle.setContext, FLOOR).terms;
		expect(outcomes.map(t => [t.threshold, t.isCredited])).toEqual([
			[2, false],
			[4, true],
		]);
		expect(outcomes[1]!.broken.map(b => [b.setId, b.threshold])).toEqual([
			[659, 4],
			[659, 2],
		]);
		expect(mantle.deltaDps + credit).toBeCloseTo(460, 9);
	});

	it('a set whose only bonus needs 3 pieces is measured and charged', async () => {
		const { ranking: r } = await runScenario({
			worn: wornGear(PRIMAL_INTENT),
			pool: [
				{ itemId: THUNDERHEART.chest, slot: 'chest' },
				{ itemId: NEUTRAL.chest[0], slot: 'chest' },
			],
			setBonuses: { ...SET_BONUSES, 619: { b2: 0, b3: 25, b4: 0 } },
		});
		expectNear(r.baseline.dps, 3025, 0.5);
		expect(wornSetCountsOf(r, 619)).toEqual([
			[2, 0, false],
			[3, 25, true],
		]);
		expectNear(bsvDps(r, 619, 3)!, 25, 0.5);
		const chest = thRow(r, THUNDERHEART.chest);
		expectNear(chest.deltaDps, 75, 0.5);
		expect((chest.setContext?.singleBreaks ?? []).map(brk)).toEqual([{ setId: 619, threshold: 3, dps: 25 }]);
		expectNear(thRow(r, NEUTRAL.chest[0]).deltaDps, 95, 0.5);
	});

	it('a set piece with its own id-keyed effect adds nothing to the charged break', async () => {
		const { ranking: r } = await runScenario({
			worn: wornGear(PURSUIT),
			pool: [
				{ itemId: THUNDERHEART.chest, slot: 'chest' },
				{ itemId: NEUTRAL.chest[0], slot: 'chest' },
			],
			setBonuses: { ...SET_BONUSES, 586: { b2: 40, b4: 0 } },
			idEffects: new Map([[PURSUIT.hands, 15]]),
		});
		expectNear(r.baseline.dps, 3055, 0.5);
		expect(wornSetCountsOf(r, 586)).toEqual([[2, 40, true]]);
		expectNear(bsvDps(r, 586, 2)!, 40, 0.5);
		const chest = thRow(r, THUNDERHEART.chest);
		expectNear(chest.deltaDps, 60, 0.5);
		expect((chest.setContext?.singleBreaks ?? []).map(brk)).toEqual([{ setId: 586, threshold: 2, dps: 40 }]);
	});

	it('a set with bonuses above 4 pieces is measured at every worn count', async () => {
		const candidates = [THUNDERHEART.shoulder, THUNDERHEART.chest, THUNDERHEART.hands, THUNDERHEART.legs];
		const { ranking: r } = await runScenario({
			worn: wornGear(CRYPTSTALKER),
			pool: [
				{ itemId: THUNDERHEART.shoulder, slot: 'shoulder' },
				{ itemId: THUNDERHEART.chest, slot: 'chest' },
				{ itemId: THUNDERHEART.hands, slot: 'hands' },
				{ itemId: THUNDERHEART.legs, slot: 'legs' },
			],
			setBonuses: {
				...SET_BONUSES,
				530: { b2: 10, b4: 20, b6: 30, b8: 40 },
			},
		});
		expectNear(r.baseline.dps, 3100, 0.5);
		expect(wornSetCountsOf(r, 530)).toEqual([
			[2, 10, true],
			[3, 0, false],
			[4, 20, true],
			[5, 0, false],
			[6, 30, true],
			[7, 0, false],
			[8, 40, true],
		]);
		for (const id of candidates) {
			const row = thRow(r, id);
			expectNear(row.deltaDps, 60, 0.5);
			expect((row.setContext?.singleBreaks ?? []).map(brk)).toEqual([{ setId: 530, threshold: 8, dps: 40 }]);
			expect(futureBreaks(row)).toEqual([
				[2, [[530, 8]]],
				[3, []],
				[
					4,
					[
						[530, 8],
						[530, 6],
					],
				],
			]);
		}
	});
});
