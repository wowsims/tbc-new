import { describe, expect, it } from 'vitest';

import { THUNDERHEART } from '../../testing/set_bonus_scenario';
import { CUTOFF } from './cutoff';
import type { Ranking } from './rank-types';
import { applyView } from './view';

describe('applyView', () => {
	it('set credit reorders the rows', () => {
		const ranking = {
			baseline: { dps: 3000 },
			cutoff: { absDps: 3.4, absPct: 0.1 },
			items: [
				{
					itemId: 1,
					deltaDps: 10,
					se: 1,
					seMethod: 'independent',
					bisTags: [],
					belowCutoff: false,
					setContext: {
						setId: 676,
						setName: 'S',
						piecesWornBefore: 0,
						piecesAfterSwap: 1,
						nextThreshold: 4,
						crossesThreshold: false,
						singleDeltaDps: 10,
						futureBonuses: [{ threshold: 4, piecesNeeded: 4, sameGearDps: 200, sameGearSe: 1, bonusGearDps: 210 }],
					},
				},
				{
					itemId: 2,
					deltaDps: 65,
					se: 1,
					seMethod: 'independent',
					bisTags: [],
					belowCutoff: false,
				},
			],
		} as unknown as Ranking;
		const withCredit = applyView(ranking, { withSetPotential: true });
		expect(withCredit.rows.map(r => r.itemId)).toEqual([1, 2]);
		const without = applyView(ranking, { withSetPotential: false });
		expect(without.rows.map(r => r.itemId)).toEqual([2, 1]);
	});
});

describe('set values use the item bar', () => {
	function rankingWith(setContext: object): Ranking {
		return {
			baseline: { dps: 3000 },
			cutoff: CUTOFF,
			items: [
				{
					itemId: 1,
					deltaDps: 0,
					se: 0.1,
					seMethod: 'independent',
					bisTags: [],
					belowCutoff: true,
					setContext,
				},
				{
					itemId: 2,
					deltaDps: 3.2,
					se: 0.1,
					seMethod: 'independent',
					bisTags: [],
					belowCutoff: false,
				},
			],
		} as unknown as Ranking;
	}

	it('a bonus-gear future worth 3.5 on the same gear, se 1, is credited under the 3 DPS bar', () => {
		const ranking = rankingWith({
			setId: 676,
			setName: 'Thunderheart Harness',
			piecesWornBefore: 1,
			singleDeltaDps: 0,
			futureBonuses: [
				{
					threshold: 2,
					piecesNeeded: 1,
					sameGearDps: 3.5,
					sameGearSe: 1,
					bonusGearDps: 3.5,
					pieces: [{ itemId: THUNDERHEART.legs, name: 'Leggings' }],
				},
			],
		});
		const { rows } = applyView(ranking, { withSetPotential: true });
		expect(rows.map(r => [r.itemId, r.belowCutoffInView])).toEqual([
			[1, false],
			[2, false],
		]);
	});
});
