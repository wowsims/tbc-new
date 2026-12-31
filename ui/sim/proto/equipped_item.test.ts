import { EnchantType, GemColor, HandType, ItemSlot, ItemType, PseudoStat } from '@generated/proto/common';
import { UIEnchant as Enchant, UIGem as Gem, UIItem as Item } from '@generated/proto/ui';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@i18n/localization', () => ({
	translateStat: (stat: unknown) => String(stat),
	translatePseudoStat: (pseudoStat: unknown) => String(pseudoStat),
}));

import { EquippedItem, getWeaponStatsBySlot } from './equipped_item';

const socketedItem = () =>
	Item.create({
		id: 30107,
		name: 'Vestments of the Sea-Witch',
		type: ItemType.ItemTypeChest,
		gemSockets: [GemColor.GemColorRed],
		scalingOptions: { 0: { ilvl: 141, randPropPoints: 0, weaponDamageMin: 0, weaponDamageMax: 0, stats: [] } },
	});

const gem = (id: number) => Gem.create({ id, color: GemColor.GemColorRed });
const enchant = (effectId: number) => Enchant.create({ effectId, itemId: effectId });

// TBC's signature is equals(other, ignoreEnchants?, ignoreGems?) where MoP's is
// equals(other, ignoreReforge?, ignoreEnchants?, ignoreGems?, ignoreUpgrades?). A call written
// against one silently means something else against the other, so pin the positions.
describe('EquippedItem.equals', () => {
	const base = new EquippedItem({ item: socketedItem(), enchant: enchant(2661), gems: [gem(32196)] });

	it('takes enchants and gems into account by default', () => {
		expect(base.equals(new EquippedItem({ item: socketedItem(), enchant: enchant(2661), gems: [gem(32196)] }))).toBe(true);
		expect(base.equals(new EquippedItem({ item: socketedItem(), enchant: enchant(2669), gems: [gem(32196)] }))).toBe(false);
		expect(base.equals(new EquippedItem({ item: socketedItem(), enchant: enchant(2661), gems: [gem(32215)] }))).toBe(false);
	});

	it('reads the second parameter as ignoreEnchants', () => {
		const otherEnchant = new EquippedItem({ item: socketedItem(), enchant: enchant(2669), gems: [gem(32196)] });
		expect(base.equals(otherEnchant, true)).toBe(true);
		expect(base.equals(otherEnchant, false)).toBe(false);
	});

	it('reads the third parameter as ignoreGems, and the second does not cover gems', () => {
		const otherGem = new EquippedItem({ item: socketedItem(), enchant: enchant(2661), gems: [gem(32215)] });
		expect(base.equals(otherGem, true)).toBe(false);
		expect(base.equals(otherGem, false, true)).toBe(true);
	});

	it('ignores both when both flags are set', () => {
		const other = new EquippedItem({ item: socketedItem(), enchant: enchant(2669), gems: [gem(32215)] });
		expect(base.equals(other, true, true)).toBe(true);
	});
});

// An effect id can have a two-hand row and a one-hand row (963), and only one of them fits an item.
describe('EquippedItem.withItem', () => {
	const weapon = (handType: HandType) => Item.create({ id: 1, type: ItemType.ItemTypeWeapon, handType, scalingOptions: { 0: { ilvl: 100 } } });
	const twoHandRow = Enchant.create({ effectId: 963, spellId: 13937, type: ItemType.ItemTypeWeapon, enchantType: EnchantType.EnchantTypeTwoHand });
	const weaponRow = Enchant.create({ effectId: 963, spellId: 13943, type: ItemType.ItemTypeWeapon });
	const worn = new EquippedItem({ item: weapon(HandType.HandTypeTwoHand), enchant: twoHandRow });

	it('takes the row of the worn enchant’s effect that fits the new item', () => {
		expect(worn.withItem(weapon(HandType.HandTypeOneHand), [twoHandRow, weaponRow]).enchant?.spellId).toBe(13943);
	});

	it('keeps the worn row while it fits, and drops the enchant when no row does', () => {
		expect(worn.withItem(weapon(HandType.HandTypeTwoHand), [weaponRow, twoHandRow]).enchant?.spellId).toBe(13937);
		expect(worn.withItem(weapon(HandType.HandTypeOneHand), [twoHandRow]).enchant).toBeNull();
	});
});

describe('getWeaponStatsBySlot', () => {
	const weapon = (weaponSpeed: number) =>
		Item.create({ id: 1, type: ItemType.ItemTypeWeapon, weaponSpeed, scalingOptions: { 0: { weaponDamageMin: 150, weaponDamageMax: 250 } } });

	it('gives a melee weapon its DPS, its average hit and its speed in seconds', () => {
		const stats = getWeaponStatsBySlot(weapon(2.5), ItemSlot.ItemSlotOffHand, 0);
		expect(stats.getPseudoStat(PseudoStat.PseudoStatOffHandDps)).toBeCloseTo(80);
		expect(stats.getPseudoStat(PseudoStat.PseudoStatOffHandAverageHit)).toBeCloseTo(200);
		expect(stats.getPseudoStat(PseudoStat.PseudoStatOffHandWeaponSpeed)).toBeCloseTo(2.5);
	});

	it('counts a ranged weapon speed in attacks per second', () => {
		expect(getWeaponStatsBySlot(weapon(2.5), ItemSlot.ItemSlotRanged, 0).getPseudoStat(PseudoStat.PseudoStatRangedAttacksPerSecond)).toBeCloseTo(0.4);
	});

	it('gives nothing to an item with no weapon speed, such as a shield', () => {
		expect(
			getWeaponStatsBySlot(weapon(0), ItemSlot.ItemSlotOffHand, 0)
				.asProtoArray()
				.every(value => value === 0),
		).toBe(true);
	});
});
