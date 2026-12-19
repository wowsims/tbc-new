import { describe, expect, it, vi } from 'vitest';

import {
	composedRequest,
	COPY_OFFSET,
	equippedIds,
	HANDS_SLOT,
	ITEM_VALUE,
	ITERATIONS,
	LEGS_SLOT,
	modelDps,
	NEUTRAL,
	SET_BONUSES,
	SET_KEPT_OFFSET,
	SIM_VERSION,
	THUNDERHEART,
} from '../../testing/set_bonus_scenario';
import { getItem } from './items';
import { type RaidSimRequest, simCacheKey } from './seams/sim-runner';
import { applyCopies, applySetLessCopies, clearsSameGearNoise, measureSameGearBonus, SET_KEPT_ID_OFFSET, SET_LESS_ID_OFFSET } from './set-less-copies';

vi.mock('@sim/proto/database', importOriginal => import('../../testing/database_mock').then(m => m.withTestDatabase(importOriginal)));

describe('clearsSameGearNoise', () => {
	const cutoff = { absDps: 3 };

	it('needs a value above both the cutoff and twice its standard error', () => {
		expect(clearsSameGearNoise(3.5, 2, cutoff)).toBe(false);
		expect(clearsSameGearNoise(4, 2, cutoff)).toBe(false);
		expect(clearsSameGearNoise(4.5, 2, cutoff)).toBe(true);
		expect(clearsSameGearNoise(2.5, 1, cutoff)).toBe(false);
		expect(clearsSameGearNoise(3.5, 1, cutoff)).toBe(true);
	});
});

describe('measureSameGearBonus', () => {
	it('returns the error of a request it cannot build', async () => {
		const runSim = () => Promise.resolve({ dps: 1, se: 0 });
		const request = composedRequest({ hands: THUNDERHEART.hands, legs: THUNDERHEART.legs });
		expect(
			await measureSameGearBonus(runSim, [HANDS_SLOT, LEGS_SLOT], 1, () => Promise.resolve([request, { buildError: 'the off request failed' }])),
		).toEqual({ buildError: 'the off request failed' });
	});
});

function playerDatabase(req: RaidSimRequest): { items: Array<Record<string, unknown>> } | undefined {
	const raid = (req as { raid: { parties: Array<{ players: unknown[] }> } }).raid;
	const player = raid.parties[0]?.players[0] as {
		database?: { items: Array<Record<string, unknown>> };
	};
	return player.database;
}

describe('set-less copies', () => {
	it('a copy swaps the id, keeps the stats and drops the set', () => {
		expect(SET_LESS_ID_OFFSET).toBe(COPY_OFFSET);
		const getSetId = (id: number) => getItem(id)?.setId;

		const plain = composedRequest({
			hands: THUNDERHEART.hands,
			legs: NEUTRAL.legs[0],
		});
		const before = JSON.stringify(plain);
		const copied = applySetLessCopies(plain, [HANDS_SLOT, LEGS_SLOT]);
		expect(JSON.stringify(plain)).toBe(before);
		expect(equippedIds(copied)[HANDS_SLOT]).toBe(COPY_OFFSET + THUNDERHEART.hands);
		expect(equippedIds(copied)[LEGS_SLOT]).toBe(COPY_OFFSET + NEUTRAL.legs[0]);
		expect(playerDatabase(copied)).toBeUndefined();
		const opts = { seed: 11, iterations: ITERATIONS };
		expect(simCacheKey(copied, SIM_VERSION, opts)).not.toBe(simCacheKey(plain, SIM_VERSION, opts));
		const neutralOnly = composedRequest({ legs: NEUTRAL.legs[0] });
		const neutralCopy = applySetLessCopies(neutralOnly, [LEGS_SLOT]);
		expect(modelDps(equippedIds(neutralOnly), getSetId)).toBe(3120);
		expect(modelDps(equippedIds(neutralCopy), getSetId)).toBe(3120);

		const realRow = {
			id: THUNDERHEART.hands,
			name: 'Thunderheart Gauntlets',
			setName: 'Thunderheart Harness',
			setId: 676,
			scalingOptions: { '0': { ilvl: 120 } },
		};
		const withDb = composedRequest({ hands: THUNDERHEART.hands }, { items: [realRow], gems: [] });
		const copiedDb = applySetLessCopies(withDb, [HANDS_SLOT]);
		expect(playerDatabase(copiedDb)?.items).toEqual([
			realRow,
			{
				...realRow,
				id: COPY_OFFSET + THUNDERHEART.hands,
				setName: '',
				setId: 0,
			},
		]);
		expect(playerDatabase(withDb)?.items).toEqual([realRow]);

		expect(SET_KEPT_ID_OFFSET).toBe(SET_KEPT_OFFSET);
		const keptDb = applyCopies(withDb, { setKept: [HANDS_SLOT] });
		expect(equippedIds(keptDb)[HANDS_SLOT]).toBe(SET_KEPT_OFFSET + THUNDERHEART.hands);
		expect(playerDatabase(keptDb)?.items).toEqual([realRow, { ...realRow, id: SET_KEPT_OFFSET + THUNDERHEART.hands }]);
		const both = applyCopies(plain, {
			setLess: [LEGS_SLOT],
			setKept: [HANDS_SLOT],
		});
		expect(equippedIds(both)[HANDS_SLOT]).toBe(SET_KEPT_OFFSET + THUNDERHEART.hands);
		expect(equippedIds(both)[LEGS_SLOT]).toBe(COPY_OFFSET + NEUTRAL.legs[0]);
		expect(playerDatabase(both)).toBeUndefined();
		expect(modelDps(equippedIds(both), getSetId)).toBe(3220);
	});

	it('an interaction term needs every listed id worn; a copy counts as its original', () => {
		const setOf = (id: number) => (id === THUNDERHEART.hands || id === THUNDERHEART.legs ? 676 : undefined);
		const term = [{ ids: [THUNDERHEART.hands, THUNDERHEART.legs], dps: 9 }];
		const dps = (ids: number[]) => modelDps(ids, setOf, ITEM_VALUE, SET_BONUSES, term);
		expect(dps([THUNDERHEART.hands, THUNDERHEART.legs])).toBe(3259);
		expect(dps([THUNDERHEART.hands])).toBe(3100);
		expect(dps([COPY_OFFSET + THUNDERHEART.hands, THUNDERHEART.legs])).toBe(3209);
	});
});
