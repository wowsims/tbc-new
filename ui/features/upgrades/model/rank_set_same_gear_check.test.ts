import { describe, expect, it, vi } from 'vitest';

import {
	bonusOf,
	COPY_OFFSET,
	HANDS_SLOT,
	LEGS_SLOT,
	type PoolSpec,
	runScenario,
	SET_KEPT_OFFSET,
	sortedIds,
	thRow,
	THUNDERHEART,
	wornGear,
} from '../testing/set_bonus_scenario';

vi.mock('@sim/proto/database', importOriginal => import('../testing/database_mock').then(m => m.withTestDatabase(importOriginal)));

const TH_HANDS_LEGS_POOL: PoolSpec[] = [
	{ itemId: THUNDERHEART.hands, slot: 'hands' },
	{ itemId: THUNDERHEART.legs, slot: 'legs' },
];

describe('the same-gear check', () => {
	it('the 2pc same-gear bonus is the bonus alone, from two sims', async () => {
		const on = await runScenario({
			worn: wornGear({}),
			pool: TH_HANDS_LEGS_POOL,
		});
		const copyCalls = on.calls.filter(ids => ids.some(id => id >= COPY_OFFSET));
		expect(copyCalls).toHaveLength(2);
		expect(copyCalls.map(ids => ids[HANDS_SLOT])).toEqual([SET_KEPT_OFFSET + THUNDERHEART.hands, COPY_OFFSET + THUNDERHEART.hands]);
		for (const ids of copyCalls) {
			expect(ids[LEGS_SLOT]).toBe(THUNDERHEART.legs);
		}
		const addedPieceCalls = on.calls.filter(ids => ids[HANDS_SLOT] === THUNDERHEART.hands && ids[LEGS_SLOT] === THUNDERHEART.legs);
		expect(addedPieceCalls).toHaveLength(1);

		const b2 = bonusOf(on.ranking, 676, 2);
		expect(b2?.sameGearDps).toBeCloseTo(50, 9);
		expect(b2?.sameGearSe).toBeCloseTo(0.6, 9);
		expect(bonusOf(on.ranking, 676, 4)?.sameGearDps).toBeUndefined();
		const futures = thRow(on.ranking, THUNDERHEART.hands).setContext?.futureBonuses ?? [];
		const f2 = futures.find(f => f.threshold === 2);
		expect(f2?.sameGearDps).toBeCloseTo(50, 9);
		expect(f2?.sameGearSe).toBeCloseTo(0.6, 9);
		expect(futures.find(f => f.threshold === 4)?.sameGearDps).toBeUndefined();
	});

	it('the check leaves out stats worth more together', async () => {
		const { ranking } = await runScenario({
			worn: wornGear({}),
			pool: TH_HANDS_LEGS_POOL,
			interactions: [{ ids: [THUNDERHEART.hands, THUNDERHEART.legs], dps: 9 }],
		});
		const b2 = bonusOf(ranking, 676, 2);
		expect(b2?.sameGearDps).toBeCloseTo(50, 9);
	});

	it('a set piece with an id-keyed effect changes no same-gear bonus', async () => {
		const scenario = (pool: PoolSpec[]) =>
			runScenario({
				worn: wornGear({}),
				pool,
				idEffects: new Map([[THUNDERHEART.hands, 15]]),
			});
		const first = await scenario([
			{ itemId: THUNDERHEART.chest, slot: 'chest' },
			{ itemId: THUNDERHEART.hands, slot: 'hands' },
		]);
		const second = await scenario([
			{ itemId: THUNDERHEART.hands, slot: 'hands' },
			{ itemId: THUNDERHEART.legs, slot: 'legs' },
		]);
		expect(sortedIds(bonusOf(first.ranking, 676, 2)?.addedPieceIds)).toEqual([THUNDERHEART.hands, THUNDERHEART.chest]);
		expect(sortedIds(bonusOf(second.ranking, 676, 2)?.addedPieceIds)).toEqual([THUNDERHEART.hands, THUNDERHEART.legs]);
		for (const { ranking } of [first, second]) {
			expect(bonusOf(ranking, 676, 2)?.sameGearDps).toBeCloseTo(50, 9);
		}
	});
});
