import { HandType, ItemQuality, ItemType, ScalingItemProperties, WeaponType } from '@generated/proto/common';
import { UIEnchant, UIItem } from '@generated/proto/ui';

/** Thunderfury, with the base scaling entry the database gives every item, at the item's own item level. */
export const makeUIItem = (overrides: Partial<UIItem> = {}): UIItem => {
	const item = UIItem.create({
		id: 19019,
		name: 'Thunderfury, Blessed Blade of the Windseeker',
		icon: 'inv_sword_39',
		type: ItemType.ItemTypeWeapon,
		weaponType: WeaponType.WeaponTypeSword,
		handType: HandType.HandTypeOneHand,
		weaponDamageMin: 44,
		weaponDamageMax: 115,
		weaponSpeed: 1.9,
		ilvl: 80,
		phase: 1,
		quality: ItemQuality.ItemQualityLegendary,
		unique: true,
		...overrides,
	});
	item.scalingOptions = { 0: ScalingItemProperties.create({ ilvl: item.ilvl }), ...item.scalingOptions };
	return item;
};

export const makeUIEnchant = (overrides: Partial<UIEnchant> = {}): UIEnchant =>
	UIEnchant.create({
		effectId: 1900,
		itemId: 16252,
		spellId: 20007,
		name: 'Enchant Weapon - Crusader',
		icon: 'inv_misc_note_01',
		type: ItemType.ItemTypeWeapon,
		quality: ItemQuality.ItemQualityUncommon,
		...overrides,
	});
