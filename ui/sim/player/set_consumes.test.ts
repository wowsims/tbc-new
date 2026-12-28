import { ConsumesSpec, ItemSlot, ItemType, WeaponType } from '@generated/proto/common';
import { UIItem as Item } from '@generated/proto/ui';
import { expect, it } from 'vitest';

import { EquippedItem } from '../proto/equipped_item';
import { Gear } from '../proto/gear';
import { ADAMANTITE_SHARPENING_STONE_ID, ADAMANTITE_WEIGHTSTONE_ID } from '../proto/utils';
import { Player } from './player';

// The settings put a stone back that was picked for the weapon before the shield.
it('fits the Adamantite stone to the weapon in the hand', () => {
	const mace = new EquippedItem({ item: Item.create({ id: 1, type: ItemType.ItemTypeWeapon, weaponType: WeaponType.WeaponTypeMace }) });
	let stored = ConsumesSpec.create();
	Player.prototype.setConsumes.call(
		{
			slice: () => ({ consumables: stored }),
			getGear: () => new Gear({ [ItemSlot.ItemSlotOffHand]: mace }),
			patch: (_field: string, consumes: ConsumesSpec) => (stored = consumes),
		} as unknown as Player<any>,
		ConsumesSpec.create({ ohImbueId: ADAMANTITE_SHARPENING_STONE_ID }),
	);
	expect(stored.ohImbueId).toBe(ADAMANTITE_WEIGHTSTONE_ID);
});
