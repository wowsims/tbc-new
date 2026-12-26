import { APLRotation, APLRotation_Type } from '@generated/proto/apl';
import { ActionID, EquipmentSpec, HandType, ItemQuality, ItemSlot, ItemSpec, ItemType, ScalingItemProperties, WeaponType } from '@generated/proto/common';
import { UIEnchant, UIItem } from '@generated/proto/ui';

// Ids are real rows of the TBC item database, so a story that loads tooltips shows the right one.

/** A head (Warbringer Battle-Helm with its two gems) and a main hand (Spiteblade with Mongoose). Every other slot is empty. */
export const makeEquipmentSpec = (
	items: Partial<Record<ItemSlot, Partial<ItemSpec>>> = {
		[ItemSlot.ItemSlotHead]: { id: 29021, gems: [32409, 24051] },
		[ItemSlot.ItemSlotMainHand]: { id: 28729, enchant: 2673 },
	},
): EquipmentSpec => {
	const slots = Object.keys(items).map(Number);
	const length = slots.length ? Math.max(...slots) + 1 : 0;
	return EquipmentSpec.create({ items: Array.from({ length }, (_, slot) => ItemSpec.create(items[slot as ItemSlot])) });
};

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

const castSpell = (spellId: number) => ({
	hide: false,
	notes: '',
	action: { action: { oneofKind: 'castSpell' as const, castSpell: { spellId: ActionID.create({ rawId: { oneofKind: 'spellId', spellId } }) } } },
});

/** An APL rotation casting Bloodthirst, then Whirlwind, then Heroic Strike. */
export const makeAplRotation = (overrides: Partial<APLRotation> = {}): APLRotation =>
	APLRotation.create({
		type: APLRotation_Type.TypeAPL,
		priorityList: [castSpell(30335), castSpell(1680), castSpell(29707)],
		...overrides,
	});
