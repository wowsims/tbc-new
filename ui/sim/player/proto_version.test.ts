import { Player as PlayerProto } from '@generated/proto/api';
import { ConsumesSpec } from '@generated/proto/common';
import { describe, expect, it } from 'vitest';

import { CURRENT_API_VERSION } from '../constants/other';
import { Player } from './player';

const swapImbues = (apiVersion: number, enableItemSwap: boolean) => {
	const proto = PlayerProto.create({ apiVersion, enableItemSwap, consumables: ConsumesSpec.create({ mhImbueId: 28017, ohImbueId: 29453 }) });
	Player.updateProtoVersion(proto);
	return [proto.consumables!.swapMhImbueId, proto.consumables!.swapOhImbueId];
};

describe('Player.updateProtoVersion', () => {
	it('gives the swap weapons the stones and oils that counted for both sets before version 16', () => {
		expect(swapImbues(15, true)).toEqual([28017, 29453]);
		expect(swapImbues(15, false)).toEqual([0, 0]);
	});

	it("drops a shaman's own imbues, which the stones' pickers listed before version 16", () => {
		const proto = PlayerProto.create({ apiVersion: 15, enableItemSwap: true, consumables: ConsumesSpec.create({ mhImbueId: 25505, ohImbueId: 29453 }) });
		Player.updateProtoVersion(proto);
		expect(proto.consumables).toEqual(ConsumesSpec.create({ ohImbueId: 29453, swapOhImbueId: 29453 }));
	});

	it('leaves the swap weapons of current settings bare', () => {
		expect(swapImbues(CURRENT_API_VERSION, true)).toEqual([0, 0]);
	});
});
