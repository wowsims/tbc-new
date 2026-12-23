import { ConsumesSpec, Stat, TristateEffect } from '@generated/proto/common';
import { describe, expect, it } from 'vitest';

import { ADAMANTITE_SHARPENING_STONE_ID, ADAMANTITE_WEIGHTSTONE_ID } from '../proto/utils';
import { Player } from './player';

const offset = (mhImbueId: number, ohImbueId: number, windfuryTotem = TristateEffect.TristateEffectMissing) =>
	Player.prototype.getRangedImbueStatOffsets
		.call({
			slice: () => ({ consumables: ConsumesSpec.create({ mhImbueId, ohImbueId }) }),
			getParty: () => ({ getBuffs: () => ({ windfuryTotem }) }),
		} as unknown as Player<any>)
		.getStat(Stat.StatMeleeCritRating);

describe('getRangedImbueStatOffsets', () => {
	it('takes the crit rating of a Sharpening Stone out of the ranged rows, and leaves the one of a Weightstone in', () => {
		expect(offset(ADAMANTITE_SHARPENING_STONE_ID, 0)).toBe(-14);
		expect(offset(ADAMANTITE_SHARPENING_STONE_ID, ADAMANTITE_SHARPENING_STONE_ID)).toBe(-28);
		expect(offset(ADAMANTITE_WEIGHTSTONE_ID, ADAMANTITE_WEIGHTSTONE_ID)).toBe(0);
		expect(offset(ADAMANTITE_WEIGHTSTONE_ID, ADAMANTITE_SHARPENING_STONE_ID)).toBe(-14);
	});

	it('leaves out the main hand under Windfury Totem, which replaces its stone', () => {
		expect(offset(ADAMANTITE_SHARPENING_STONE_ID, 0, TristateEffect.TristateEffectRegular)).toBe(0);
	});
});
