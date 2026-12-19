import { describe, expect, it, vi } from 'vitest';

import {
	bonusGearSimCount,
	CHEST_SLOT,
	COPY_OFFSET,
	FLOOR,
	futureOf,
	HANDS_SLOT,
	LEGS_SLOT,
	runScenario,
	type Scenario,
	setSkipLines,
	simFailedLine,
	thRow,
	THUNDERHEART,
	withValues,
	wornGear,
} from '../testing/set_bonus_scenario';
import { rankableSetPotential, setCreditUnmeasured } from './engine/set-potential';

vi.mock('@sim/proto/database', importOriginal => import('../testing/database_mock').then(m => m.withTestDatabase(importOriginal)));

const PARTNER_CHOICE_SCENARIO: Scenario = {
	worn: wornGear({}),
	pool: [
		{ itemId: THUNDERHEART.chest, slot: 'chest' },
		{ itemId: THUNDERHEART.hands, slot: 'hands' },
		{ itemId: THUNDERHEART.legs, slot: 'legs' },
	],
	itemValue: withValues([[THUNDERHEART.chest, 110]]),
	interactions: [{ ids: [THUNDERHEART.hands, THUNDERHEART.legs], dps: 20 }],
};

describe('the close-calls partner rule', () => {
	it('two partner sets within the margin are both simmed, and the better sim wins', async () => {
		const run = await runScenario(PARTNER_CHOICE_SCENARIO);
		const r = run.ranking;
		const hands = thRow(r, THUNDERHEART.hands);
		expect(futureOf(hands, 2)?.pieces?.map(p => p.itemId)).toEqual([THUNDERHEART.legs]);
		expect(futureOf(hands, 2)?.bonusGearDps).toBeCloseTo(270, 9);
		expect(rankableSetPotential(hands, FLOOR)).toBeCloseTo(170, 9);
		expect(futureOf(thRow(r, THUNDERHEART.chest), 2)?.pieces?.map(p => p.itemId)).toEqual([THUNDERHEART.hands]);
		const thIds = new Set<number>(Object.values(THUNDERHEART));
		const pairSims = run.calls
			.filter(ids => !ids.some(id => id >= COPY_OFFSET))
			.map(ids => ids.filter(id => thIds.has(id)))
			.filter(ids => ids.length >= 2);
		expect(pairSims).toEqual([
			[THUNDERHEART.chest, THUNDERHEART.legs],
			[THUNDERHEART.hands, THUNDERHEART.legs],
			[THUNDERHEART.chest, THUNDERHEART.hands],
		]);
		expect(bonusGearSimCount(run)).toBe(3);
	});

	it('only a set within 31.87 of the best estimate is simmed', async () => {
		const handsPieces = async (legs: number) => {
			const { ranking } = await runScenario({
				...PARTNER_CHOICE_SCENARIO,
				itemValue: withValues([
					[THUNDERHEART.chest, 110],
					[THUNDERHEART.legs, legs],
				]),
				interactions: [{ ids: [THUNDERHEART.hands, THUNDERHEART.legs], dps: 40 }],
			});
			const f = futureOf(thRow(ranking, THUNDERHEART.hands), 2);
			return [f?.pieces?.map(p => p.itemId), f?.bonusGearDps];
		};
		expect(await handsPieces(79)).toEqual([[THUNDERHEART.legs], 269]);
		expect(await handsPieces(78)).toEqual([[THUNDERHEART.chest], 260]);
	});

	it('a candidate whose sim fails is skipped; when every one fails, the sum-of-singles choice stands', async () => {
		const realTh = (ids: readonly number[]) => [CHEST_SLOT, HANDS_SLOT, LEGS_SLOT].map(slot => ids[slot]!).filter(id => id !== 0 && id < COPY_OFFSET);
		const isGear = (ids: readonly number[], want: readonly number[]) => JSON.stringify(realTh(ids)) === JSON.stringify(want);
		const one = await runScenario({
			...PARTNER_CHOICE_SCENARIO,
			failWhen: ids => isGear(ids, [THUNDERHEART.hands, THUNDERHEART.legs]),
		});
		const oneHands = thRow(one.ranking, THUNDERHEART.hands);
		expect(futureOf(oneHands, 2)?.pieces?.map(p => p.itemId)).toEqual([THUNDERHEART.chest]);
		expect(futureOf(oneHands, 2)?.bonusGearDps).toBeCloseTo(260, 9);
		expect(setSkipLines(one.ranking)).toEqual([simFailedLine(3)]);
		const both = await runScenario({
			...PARTNER_CHOICE_SCENARIO,
			failWhen: ids => isGear(ids, [THUNDERHEART.hands, THUNDERHEART.legs]) || isGear(ids, [THUNDERHEART.chest, THUNDERHEART.hands]),
		});
		const bothHands = thRow(both.ranking, THUNDERHEART.hands);
		expect(futureOf(bothHands, 2)?.pieces?.map(p => p.itemId)).toEqual([THUNDERHEART.chest]);
		expect(futureOf(bothHands, 2)?.bonusGearDps).toBeUndefined();
		expect(setCreditUnmeasured(bothHands.setContext)).toBe(true);
		expect(setSkipLines(both.ranking)).toContainEqual(simFailedLine(2, true));
	});
});
