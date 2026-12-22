import {
	EnchantType,
	EquipmentSpec,
	ItemRandomSuffix,
	ItemSlot,
	ItemSpec,
	ItemType,
	MobTypeStats,
	ScalingItemProperties,
	Stat,
} from '@generated/proto/common';
import { UIEnchant as Enchant, UIGem as Gem, UIItem as Item } from '@generated/proto/ui';
import { describe, expect, it } from 'vitest';

import { EquippedItem } from './equipped_item';
import { Gear } from './gear';
import { baseIlvl, gearIdentityKey, getReforgeCacheGearKey, getSuggestGemsCacheGearKey, isOffHandOnlyEnchant, itemCarriesStats } from './items';

const gear = (wristGem: number, handsGem: number) => {
	const items = Array.from({ length: 17 }, () => ItemSpec.create());
	items[ItemSlot.ItemSlotWrist] = ItemSpec.create({ id: 28174, gems: [wristGem] });
	items[ItemSlot.ItemSlotHands] = ItemSpec.create({ id: 32278, gems: [handsGem] });
	return EquipmentSpec.create({ items });
};

describe('getSuggestGemsCacheGearKey', () => {
	it('tells two orders of the same gems apart, which the shared key does not', () => {
		expect(getReforgeCacheGearKey(gear(24027, 24028))).toBe(getReforgeCacheGearKey(gear(24028, 24027)));
		expect(getSuggestGemsCacheGearKey(gear(24027, 24028))).not.toBe(getSuggestGemsCacheGearKey(gear(24028, 24027)));
		expect(getSuggestGemsCacheGearKey(gear(24027, 24028))).toBe(getSuggestGemsCacheGearKey(gear(24027, 24028)));
	});

	it('tells two rings worn the other way round apart', () => {
		const rings = (first: number, second: number) => {
			const items = Array.from({ length: 17 }, () => ItemSpec.create());
			items[ItemSlot.ItemSlotFinger1] = ItemSpec.create({ id: first, gems: [24027] });
			items[ItemSlot.ItemSlotFinger2] = ItemSpec.create({ id: second, gems: [24028] });
			return EquipmentSpec.create({ items });
		};
		expect(getSuggestGemsCacheGearKey(rings(1, 2))).not.toBe(getSuggestGemsCacheGearKey(rings(2, 1)));
	});
});

describe('gearIdentityKey', () => {
	const wearing = (enchantId: number, gemId: number) =>
		new Gear({
			[ItemSlot.ItemSlotHands]: new EquippedItem({
				item: Item.create({ id: 1, type: ItemType.ItemTypeHands, gemSockets: [2] }),
				enchant: Enchant.create({ effectId: enchantId, type: ItemType.ItemTypeHands }),
				gems: [Gem.create({ id: gemId })],
			}),
		});

	it('tells gear apart by its items, enchants and gems', () => {
		expect(gearIdentityKey(wearing(5, 7))).toBe(gearIdentityKey(wearing(5, 7)));
		expect(gearIdentityKey(wearing(5, 7))).not.toBe(gearIdentityKey(wearing(6, 7)));
		expect(gearIdentityKey(wearing(5, 7))).not.toBe(gearIdentityKey(wearing(5, 8)));
	});
});

describe('baseIlvl', () => {
	it('reads scaling option 0, and the item level without one', () => {
		expect(baseIlvl(Item.create({ ilvl: 540, scalingOptions: { 0: ScalingItemProperties.create({ ilvl: 490 }) } }))).toBe(490);
		expect(baseIlvl(Item.create({ ilvl: 540 }))).toBe(540);
	});
});

describe('itemCarriesStats', () => {
	const statArray = (stat: Stat) => Object.assign(new Array<number>(stat + 1).fill(0), { [stat]: 10 });
	const item = Item.create({
		scalingOptions: {
			0: ScalingItemProperties.create({
				stats: { [Stat.StatStamina]: 20, [Stat.StatSpirit]: 0 },
				mobTypeStats: [MobTypeStats.create({ stats: { [Stat.StatAttackPower]: 60 } })],
			}),
		},
		effectStats: [Stat.StatMeleeHasteRating],
	});

	it('counts the stats of the item, those against a mob type and those of its effects', () => {
		expect(itemCarriesStats(item, [], [Stat.StatStamina, Stat.StatAttackPower, Stat.StatMeleeHasteRating])).toBe(true);
		expect(itemCarriesStats(item, [], [Stat.StatStamina, Stat.StatIntellect])).toBe(false);
		expect(itemCarriesStats(item, [], [Stat.StatSpirit])).toBe(false);
	});

	it('counts a random suffix only when one suffix brings all the missing stats', () => {
		const suffix = (stat: Stat) => ItemRandomSuffix.create({ stats: statArray(stat) });
		const suffixes = [suffix(Stat.StatAgility), suffix(Stat.StatIntellect)];
		expect(itemCarriesStats(item, suffixes, [Stat.StatStamina, Stat.StatIntellect])).toBe(true);
		expect(itemCarriesStats(item, suffixes, [Stat.StatAgility, Stat.StatIntellect])).toBe(false);
	});
});

describe('isOffHandOnlyEnchant', () => {
	it('is true for the shield and held-in-off-hand enchants', () => {
		expect(isOffHandOnlyEnchant(Enchant.create({ enchantType: EnchantType.EnchantTypeShield }))).toBe(true);
		expect(isOffHandOnlyEnchant(Enchant.create({ enchantType: EnchantType.EnchantTypeOffHand }))).toBe(true);
		expect(isOffHandOnlyEnchant(Enchant.create({ enchantType: EnchantType.EnchantTypeTwoHand }))).toBe(false);
	});
});
