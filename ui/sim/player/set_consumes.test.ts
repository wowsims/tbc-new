import { ConsumesSpec, ItemSlot, WeaponType } from '@generated/proto/common';
import { UIItem as Item } from '@generated/proto/ui';
import { describe, expect, it } from 'vitest';

import { EquippedItem } from '../proto/equipped_item';
import { Gear, ItemSwapGear } from '../proto/gear';
import { ADAMANTITE_SHARPENING_STONE_ID, ADAMANTITE_WEIGHTSTONE_ID } from '../proto/utils';
import { Player } from './player';

// A preset swap loads the gear first and the consumables after it, so a preset whose stones were picked
// for other weapons stored a sharpening stone on a mace; the consumables picker hid it and then zeroed it.
describe('Player.setConsumes', () => {
	it('matches the stones to the weapons they go on, keeps one no weapon takes, and the extra ids in one order', () => {
		const weapon = (weaponType: WeaponType) => new EquippedItem({ item: Item.create({ weaponType }) });
		const gear = new Gear({
			[ItemSlot.ItemSlotMainHand]: weapon(WeaponType.WeaponTypeSword),
			[ItemSlot.ItemSlotOffHand]: weapon(WeaponType.WeaponTypeMace),
		});
		const swapGear = new ItemSwapGear({
			[ItemSlot.ItemSlotMainHand]: weapon(WeaponType.WeaponTypeStaff),
			[ItemSlot.ItemSlotOffHand]: weapon(WeaponType.WeaponTypeShield),
		});
		let storedConsumes = ConsumesSpec.create();
		const player = {
			slice: () => ({ consumables: storedConsumes }),
			getGear: () => gear,
			itemSwapSettings: { getGear: () => swapGear },
			patch: (_field: string, consumes: ConsumesSpec) => {
				storedConsumes = consumes;
			},
		} as unknown as Player<any>;

		Player.prototype.setConsumes.call(
			player,
			ConsumesSpec.create({
				mhImbueId: ADAMANTITE_WEIGHTSTONE_ID,
				ohImbueId: ADAMANTITE_SHARPENING_STONE_ID,
				swapMhImbueId: ADAMANTITE_SHARPENING_STONE_ID,
				swapOhImbueId: ADAMANTITE_SHARPENING_STONE_ID,
				extraIds: [23827, 10309, 10310, 27498],
			}),
		);

		expect([storedConsumes.mhImbueId, storedConsumes.ohImbueId, storedConsumes.swapMhImbueId, storedConsumes.swapOhImbueId]).toEqual([
			ADAMANTITE_SHARPENING_STONE_ID,
			ADAMANTITE_WEIGHTSTONE_ID,
			ADAMANTITE_WEIGHTSTONE_ID,
			ADAMANTITE_SHARPENING_STONE_ID,
		]);
		// A hand-written import lists them in any order.
		expect(storedConsumes.extraIds).toEqual([27498, 23827, 10310, 10309]);
	});
});
