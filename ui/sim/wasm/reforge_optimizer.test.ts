import { Player, Raid, ReforgeOptimizeRequest } from '@generated/proto/api';
import { ConsumesSpec, EquipmentSpec } from '@generated/proto/common';
import { describe, expect, it, vi } from 'vitest';

import { ADAMANTITE_SHARPENING_STONE_ID, ADAMANTITE_WEIGHTSTONE_ID, adjustWeaponImbueId } from '../proto/utils';
import { makeReforgeRequest } from './reforge_optimizer';

const MACE = 100;
vi.mock('../proto/database', () => ({
	Database: {
		getSync: () => ({
			lookupEquipmentSpec: (gear: EquipmentSpec) => ({
				adjustImbues: (consumes: ConsumesSpec) => {
					const blunt = gear.items[0].id === MACE;
					return ConsumesSpec.clone({ ...consumes, mhImbueId: adjustWeaponImbueId(consumes.mhImbueId, !blunt, blunt) });
				},
			}),
		}),
	},
}));

describe('makeReforgeRequest', () => {
	it("solves a candidate with the stone that fits its weapon, and leaves the base raid's alone", () => {
		const raid = Raid.create({
			parties: [{ players: [Player.create({ consumables: ConsumesSpec.create({ mhImbueId: ADAMANTITE_SHARPENING_STONE_ID }) })] }],
		});
		const request = makeReforgeRequest(raid, ReforgeOptimizeRequest.create(), EquipmentSpec.create({ items: [{ id: MACE }] }), true);

		expect(request?.raid?.parties[0].players[0].consumables?.mhImbueId).toBe(ADAMANTITE_WEIGHTSTONE_ID);
		expect(raid.parties[0].players[0].consumables?.mhImbueId).toBe(ADAMANTITE_SHARPENING_STONE_ID);
	});
});
