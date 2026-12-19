import { describe, expect, it, vi } from 'vitest';

import { HANDS_SLOT, LEGS_SLOT, THUNDERHEART } from '../../testing/set_bonus_scenario';
import type { PoolEntry } from './pool';
import { selectAddedPieces } from './set-value';
import { SIM_ORDER } from './slots';

vi.mock('@sim/proto/database', importOriginal => import('../../testing/database_mock').then(m => m.withTestDatabase(importOriginal)));

describe('selectAddedPieces', () => {
	const entry = ([itemId, slot]: readonly [number, PoolEntry['slot']]): PoolEntry => ({
		itemId,
		name: String(itemId),
		slot,
		phase: 1,
		source: { kind: 'unknown' },
	});
	const slotOf = new Map<number, number>([
		[THUNDERHEART.hands, HANDS_SLOT],
		[THUNDERHEART.legs, LEGS_SLOT],
		[THUNDERHEART.chest, SIM_ORDER.indexOf('chest')],
	]);

	it('adds no piece to a slot that already holds a worn piece of the set, even its best gain', () => {
		const equipment = SIM_ORDER.map((_, i) => ({ id: i === HANDS_SLOT ? THUNDERHEART.hands : 0, gems: [] }));
		const ownDeltas = [THUNDERHEART.hands, THUNDERHEART.legs, THUNDERHEART.chest].map((itemId, i) => ({
			itemId,
			slotIndex: slotOf.get(itemId)!,
			deltaDps: [30, 20, 10][i]!,
			se: 0,
		}));
		const pool = (
			[
				[THUNDERHEART.hands, 'hands'],
				[THUNDERHEART.legs, 'legs'],
				[THUNDERHEART.chest, 'chest'],
			] as const
		).map(entry);
		const result = selectAddedPieces(676, 2, equipment, pool, ownDeltas, e => slotOf.get(e.itemId));
		expect(result).toEqual({ ok: true, piecesWorn: 1, addedPieces: [{ itemId: THUNDERHEART.legs, slotIndex: LEGS_SLOT }] });
		expect(selectAddedPieces(676, 4, equipment, pool, ownDeltas, e => slotOf.get(e.itemId))).toEqual({ ok: false, reason: 'insufficient-pieces' });
	});
});
