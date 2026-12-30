import { describe, expect, it, vi } from 'vitest';

import {
	bonusOf,
	brk,
	bsvDps,
	completeRanking,
	expectNear,
	FLOOR,
	futB,
	MALORNE,
	NEUTRAL_HANDS_LEGS,
	NORDRASSIL,
	runMalorneOverThunderheart2pc,
	runScenario,
	setPool,
	sortedIds,
	TH_HANDS_LEGS,
	thRow,
	THUNDERHEART_2PC_BONUS,
	THUNDERHEART_4PC_BONUS,
	withSetValues,
} from '../testing/set_bonus_scenario';
import { rankableSetPotential, setPotentialCredit } from './engine/set-potential';
import { applyView } from './engine/view';

vi.mock('@sim/proto/database', importOriginal => import('../testing/database_mock').then(m => m.withTestDatabase(importOriginal)));

const TH2_BREAK = { setId: 676, threshold: 2, dps: 50 };

describe('commit breaks per future', () => {
	it('a Malorne head/shoulder/chest row is not charged the Thunderheart 2pc its 2pc does not need', async () => {
		const on = await runMalorneOverThunderheart2pc({
			676: { b2: THUNDERHEART_2PC_BONUS, b4: THUNDERHEART_4PC_BONUS },
			640: { b2: 40, b4: 0 },
		});
		const r = on.ranking;
		expectNear(r.baseline.dps, 3250, 0.5);
		expectNear(bsvDps(r, 676, 2)!, 50, 0.5);
		expect(sortedIds(bonusOf(r, 640, 2)?.addedPieceIds)).toEqual([29096, 29098]);
		expect(sortedIds(bonusOf(r, 640, 4)?.addedPieceIds)).toEqual([29096, 29097, 29098, 29100]);
		for (const id of [MALORNE.chest, MALORNE.head, MALORNE.shoulder]) {
			const row = thRow(r, id);
			expectNear(row.deltaDps, 100, 0.5);
			expect(row.setContext?.singleBreaks ?? []).toEqual([]);
			expect((row.setContext?.futureBonuses ?? []).map(futB)).toEqual([
				{ threshold: 2, piecesNeeded: 2, breaks: [] },
				{ threshold: 3, piecesNeeded: 3, breaks: [] },
				{ threshold: 4, piecesNeeded: 4, breaks: [] },
				{ threshold: 5, piecesNeeded: 5, breaks: [] },
			]);
			expectNear(rankableSetPotential(row, FLOOR), 140, 0.5);
		}
		for (const id of [MALORNE.hands, MALORNE.legs]) {
			const row = thRow(r, id);
			expectNear(row.deltaDps, -50, 0.5);
			expect((row.setContext?.singleBreaks ?? []).map(brk)).toEqual([TH2_BREAK]);
			expect((row.setContext?.futureBonuses ?? []).map(f => [f.threshold, (f.breaks ?? []).map(brk)])).toEqual([
				[2, [TH2_BREAK]],
				[3, []],
				[4, []],
				[5, []],
			]);
			expectNear(rankableSetPotential(row, FLOOR), 140, 0.5);
		}
		const top3 = applyView(completeRanking(r), { withSetPotential: true })
			.rows.slice(0, 3)
			.map(row => row.itemId);
		expect(sortedIds(top3)).toEqual([29096, 29098, 29100]);
	});

	it('a real 4pc worth less than the break it needs', async () => {
		const on = await runMalorneOverThunderheart2pc({
			676: { b2: THUNDERHEART_2PC_BONUS, b4: THUNDERHEART_4PC_BONUS },
			640: { b2: 40, b4: 30 },
		});
		const chest = thRow(on.ranking, MALORNE.chest);
		expect((chest.setContext?.futureBonuses ?? []).map(futB)).toEqual([
			{ threshold: 2, piecesNeeded: 2, breaks: [] },
			{ threshold: 3, piecesNeeded: 3, breaks: [] },
			{ threshold: 4, piecesNeeded: 4, breaks: [TH2_BREAK] },
			{ threshold: 5, piecesNeeded: 5, breaks: [] },
		]);
		const ctx = chest.setContext;
		expectNear(setPotentialCredit(ctx, FLOOR), 220, 0.5);
		expectNear(rankableSetPotential(chest, FLOOR), 220, 0.5);
	});

	it('a Nordrassil row whose only bonus needs the Thunderheart 2pc break gets ON = OFF', async () => {
		const { ranking: r } = await runScenario({
			worn: TH_HANDS_LEGS,
			pool: [...setPool(NORDRASSIL), ...NEUTRAL_HANDS_LEGS],
			itemValue: withSetValues(Object.values(NORDRASSIL)),
		});
		for (const id of [NORDRASSIL.chest, NORDRASSIL.head, NORDRASSIL.shoulder]) {
			const row = thRow(r, id);
			expectNear(row.deltaDps, 100, 0.5);
			expect((row.setContext?.futureBonuses ?? []).map(futB)).toEqual([
				{ threshold: 2, piecesNeeded: 2, breaks: [] },
				{ threshold: 3, piecesNeeded: 3, breaks: [] },
				{ threshold: 4, piecesNeeded: 4, breaks: [] },
				{ threshold: 5, piecesNeeded: 5, breaks: [] },
			]);
			expect(rankableSetPotential(row, FLOOR)).toBe(0);
		}
	});
});
