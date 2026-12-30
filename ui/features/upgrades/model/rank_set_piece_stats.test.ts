import { describe, expect, it, vi } from 'vitest';

import {
	bonusOf,
	bsvDps,
	FLOOR,
	MALORNE,
	runMalorneOverThunderheart2pc,
	sortedIds,
	thRow,
	THUNDERHEART_2PC_BONUS,
	THUNDERHEART_4PC_BONUS,
} from '../testing/set_bonus_scenario';
import { rankableSetPotential, setPotentialBreakdown } from './engine/set-potential';

vi.mock('@sim/proto/database', importOriginal => import('../testing/database_mock').then(m => m.withTestDatabase(importOriginal)));

describe("other set pieces' own stats", () => {
	it("each added piece's ON figure equals the added pieces' DPS gain", async () => {
		const on = await runMalorneOverThunderheart2pc({
			676: { b2: THUNDERHEART_2PC_BONUS, b4: THUNDERHEART_4PC_BONUS },
			640: { b2: 40, b4: 30 },
		});
		const r = on.ranking;
		const p4 = bonusOf(r, 640, 4);
		expect(sortedIds(p4?.addedPieceIds)).toEqual([29096, 29097, 29098, 29100]);
		for (const id of p4!.addedPieceIds!) {
			const row = thRow(r, id);
			expect(row.deltaDps + rankableSetPotential(row, FLOOR)).toBeCloseTo(320, 9);
		}
	});

	it("a worn bonus within the noise is not a break; the pieces' own stats still hold it", async () => {
		const on = await runMalorneOverThunderheart2pc({
			676: { b2: 2, b4: THUNDERHEART_4PC_BONUS },
			640: { b2: 40, b4: 30 },
		});
		const r = on.ranking;
		const th2 = (r.wornSetLadder ?? []).find(e => e.setId === 676 && e.count === 2);
		expect(th2?.dps).toBeCloseTo(2, 9);
		expect(th2?.counted).toBe(false);
		expect(bsvDps(r, 676, 2)).toBeUndefined();
		const chest = thRow(r, MALORNE.chest);
		const f4 = (chest.setContext?.futureBonuses ?? []).find(f => f.threshold === 4);
		expect((f4?.pieces ?? []).map(p => p.itemId)).toEqual([MALORNE.head, MALORNE.shoulder, MALORNE.hands]);
		expect(f4?.breaks ?? []).toEqual([]);
		expect(f4?.bonusGearDps).toBeCloseTo(368, 9);
		const res = setPotentialBreakdown(chest.setContext, FLOOR);
		expect(res.creditedThreshold).toBe(4);
		expect(res.terms.flatMap(t => t.broken)).toEqual([]);
		expect(rankableSetPotential(chest, FLOOR)).toBeCloseTo(268, 9);
		expect(chest.deltaDps + rankableSetPotential(chest, FLOOR)).toBeCloseTo(368, 9);
	});
});
