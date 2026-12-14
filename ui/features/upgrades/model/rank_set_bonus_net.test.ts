import { describe, expect, it, vi } from 'vitest';

import {
	brk,
	expectNear,
	FLOOR,
	MALORNE,
	MALORNE_2PC_BONUS,
	MALORNE_GEMS_META_ACTIVE,
	near,
	NEUTRAL,
	runScenario,
	TH_POOL,
	thRow,
	THUNDERHEART,
	wornGear,
} from '../testing/set_bonus_scenario';
import { rankableSetPotential } from './engine/set-potential';

vi.mock('@sim/proto/database', importOriginal => import('../testing/database_mock').then(m => m.withTestDatabase(importOriginal)));

describe('worn set values', () => {
	it('worn 0, no other set — no B sims', async () => {
		const { ranking } = await runScenario({
			worn: wornGear({}),
			pool: TH_POOL,
		});
		expect(ranking.brokenSetValues ?? []).toHaveLength(0);
	});

	it('Malorne 2pc worn in two Thunderheart slots — one B sim, charged to every Thunderheart row', async () => {
		const { ranking } = await runScenario({
			worn: wornGear({ hands: MALORNE.hands, legs: MALORNE.legs }),
			pool: [...TH_POOL, { itemId: NEUTRAL.hands[0], slot: 'hands' }, { itemId: NEUTRAL.legs[0], slot: 'legs' }],
		});
		const bsv = ranking.brokenSetValues ?? [];
		const mal = bsv.filter(b => b.setId === 640 && b.threshold === 2);
		expect(mal).toHaveLength(1);
		expect(mal[0]!.dps).toBeDefined();
		expectNear(mal[0]!.dps!, MALORNE_2PC_BONUS, 0.5);
		for (const row of ranking.items.filter(i => i.setContext?.setId === 676)) {
			const single = row.setContext?.singleBreaks ?? [];
			const future = (row.setContext?.futureBonuses ?? []).flatMap(f => f.breaks ?? []);
			const hasMalorne = [...single, ...future].some(b => b.setId === 640 && near(b.dps ?? -1, MALORNE_2PC_BONUS, 0.5));
			expect(hasMalorne).toBe(true);
		}
	});

	it('worn 1/2/3 futures shrink; worn 3 has none', async () => {
		const worn1 = await runScenario({
			worn: wornGear({ hands: THUNDERHEART.hands }),
			pool: TH_POOL.filter(p => p.slot !== 'hands'),
		});
		const row1 = worn1.ranking.items.find(i => i.setContext?.setId === 676);
		expect(row1?.setContext?.piecesWornBefore).toBe(1);
		const fut1 = row1?.setContext?.futureBonuses ?? [];
		expect(fut1.map(f => [f.threshold, f.belowNoise ?? false])).toEqual([
			[3, true],
			[4, false],
			[5, true],
		]);
		expect(fut1.find(f => f.threshold === 4)?.piecesNeeded).toBe(3);

		const worn3 = await runScenario({
			worn: wornGear({
				hands: THUNDERHEART.hands,
				legs: THUNDERHEART.legs,
				chest: THUNDERHEART.chest,
			}),
			pool: [{ itemId: THUNDERHEART.shoulder, slot: 'shoulder' }],
		});
		const row3 = worn3.ranking.items.find(i => i.setContext?.setId === 676);
		expect(row3?.setContext?.piecesWornBefore).toBe(3);
		expect(row3?.setContext?.futureBonuses ?? []).toHaveLength(0);
		expect(row3?.setContext?.crossesThreshold).toBe(true);
	});

	it('a worn Malorne 2pc that added pieces take from three pieces to one is valued at its model bonus', async () => {
		const { ranking } = await runScenario({
			worn: wornGear(
				{
					hands: MALORNE.hands,
					legs: MALORNE.legs,
					chest: MALORNE.chest,
				},
				MALORNE_GEMS_META_ACTIVE,
			),
			pool: [...TH_POOL, { itemId: NEUTRAL.hands[0], slot: 'hands' }, { itemId: NEUTRAL.legs[0], slot: 'legs' }],
		});
		const bsv = (ranking.brokenSetValues ?? []).filter(b => b.setId === 640 && b.threshold === 2);
		expect(bsv).toHaveLength(1);
		expectNear(bsv[0]!.dps!, MALORNE_2PC_BONUS, 0.5);
	});

	it('no neutral replacement is needed — the ladder measures B on the worn gear', async () => {
		const { ranking } = await runScenario({
			worn: wornGear({ hands: MALORNE.hands, legs: MALORNE.legs }),
			pool: TH_POOL,
		});
		const bsv = (ranking.brokenSetValues ?? []).find(b => b.setId === 640 && b.threshold === 2);
		expect(bsv?.unmeasured).toBeUndefined();
		expectNear(bsv!.dps!, MALORNE_2PC_BONUS, 0.5);
		const hands = thRow(ranking, THUNDERHEART.hands);
		expect((hands.setContext?.singleBreaks ?? []).map(brk)).toEqual([{ setId: 640, threshold: 2, dps: 40 }]);
		expectNear(hands.deltaDps, 60, 0.5);
		expectNear(rankableSetPotential(hands, FLOOR), 430, 0.5);
	});
});
