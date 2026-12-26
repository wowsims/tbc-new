import { Class, ConsumableType, ConsumesSpec, HandType, ItemSlot, MobType, Profession, Race, Spec, Stat, WeaponType } from '@generated/proto/common';
import type { Consumable } from '@generated/proto/db';
import { UIItem } from '@generated/proto/ui';
import type { Player } from '@sim/player/player';
import { loadRealDatabase } from '@testing/sim/real_database';
import { beforeAll, describe, expect, it } from 'vitest';

import type { Database } from '../proto/database';
import { Stats } from '../proto/stats';
import {
	consumableAllowed,
	consumableStats,
	explosiveUsedBeside,
	grantsAnyOf,
	handTakesImbue,
	orderedByEp,
	usableOnUseIds,
	withoutUnfitImbues,
} from './consumables';

let db: Database;
beforeAll(async () => {
	db = await loadRealDatabase();
});
const shipped = (id: number): Consumable => db.getConsumable(id)!;

interface User {
	playerClass: Class;
	spec: Spec;
	race: Race;
	professions: Array<Profession>;
	tank: boolean;
	epStats: Array<Stat>;
}
const user = (options: Partial<User> = {}): Player<any> => {
	const { playerClass, spec, race, professions, tank, epStats } = {
		playerClass: Class.ClassMage,
		spec: Spec.SpecMage,
		race: Race.RaceGnome,
		professions: [],
		tank: false,
		epStats: [],
		...options,
	};
	return {
		getClass: () => playerClass,
		getSpec: () => spec,
		getRace: () => race,
		hasProfession: (profession: Profession) => professions.includes(profession),
		getPlayerSpec: () => ({ isTankSpec: tank }),
		getSpecConfig: () => ({ epStats, displayStats: [] }),
	} as unknown as Player<any>;
};

describe('consumableAllowed', () => {
	it.each<[string, number, Partial<User>, boolean]>([
		['Mighty Rage Potion to a warrior', 13442, { playerClass: Class.ClassWarrior, spec: Spec.SpecDpsWarrior }, true],
		['Mighty Rage Potion to a bear', 13442, { playerClass: Class.ClassDruid, spec: Spec.SpecFeralBearDruid }, true],
		['Mighty Rage Potion to no cat', 13442, { playerClass: Class.ClassDruid, spec: Spec.SpecFeralCatDruid }, false],
		['Thistle Tea to a rogue', 7676, { playerClass: Class.ClassRogue }, true],
		['Thistle Tea to no mage', 7676, {}, false],
		['Bloodthistle to a blood elf', 22710, { race: Race.RaceBloodElf }, true],
		['Bloodthistle to no gnome', 22710, {}, false],
		['Super Sapper Charge to an engineer', 23827, { professions: [Profession.Engineering] }, true],
		['Super Sapper Charge to nobody else', 23827, {}, false],
		['Crystal Charge to everyone', 11566, {}, true],
		['Nightmare Seed to a tank', 22797, { tank: true }, true],
		['Nightmare Seed to nobody else', 22797, {}, false],
	])('gives %s', (_, id, options, allowed) => {
		expect(consumableAllowed(shipped(id), user(options))).toBe(allowed);
	});
});

describe('consumableStats', () => {
	it.each<[string, number, Array<Stat>]>([
		['Super Mana Potion by the stats of a mana bar', 22832, [Stat.StatMana, Stat.StatMP5, Stat.StatIntellect]],
		['Master Healthstone by health and Stamina', 22105, [Stat.StatHealth, Stat.StatStamina]],
		['Superior Wizard Oil by what its enchant grants', 22522, [Stat.StatHealingPower, Stat.StatSpellDamage]],
		['Adamantite Weightstone by attack power', 28421, [Stat.StatAttackPower]],
		['Elixir of Demonslaying by its attack power against demons', 9224, [Stat.StatAttackPower, Stat.StatRangedAttackPower]],
		['Flame Cap by none, for its damage', 22788, []],
		['a sapper by none', 23827, []],
	])('counts %s', (_, id, stats) => {
		const counted = consumableStats(shipped(id), db);
		if (stats.length) expect(counted).toEqual(expect.arrayContaining(stats));
		else expect(counted).toEqual([]);
	});

	it('offers a potion that grants no stat to everyone, and no food without one', () => {
		expect(grantsAnyOf(ConsumableType.ConsumableTypePotion, [], new Set())).toBe(true);
		expect(grantsAnyOf(ConsumableType.ConsumableTypeFood, [], new Set())).toBe(false);
	});

	it('counts a resistance for a spec that weighs Stamina', () => {
		expect(grantsAnyOf(ConsumableType.ConsumableTypeFlask, [Stat.StatFireResistance], new Set([Stat.StatStamina]))).toBe(true);
		expect(grantsAnyOf(ConsumableType.ConsumableTypeFlask, [Stat.StatFireResistance], new Set([Stat.StatStrength]))).toBe(false);
	});
});

describe('handTakesImbue', () => {
	const weapon = (weaponType: WeaponType, handType = HandType.HandTypeOneHand) => UIItem.create({ weaponType, handType });
	const SWORD = weapon(WeaponType.WeaponTypeSword);
	const STAFF = weapon(WeaponType.WeaponTypeStaff, HandType.HandTypeTwoHand);

	it.each<[string, number, UIItem | undefined, boolean]>([
		['a sharpening stone on a sword', 23529, SWORD, true],
		['no sharpening stone on a staff', 23529, STAFF, false],
		['a weightstone on a staff', 28421, STAFF, true],
		['no weightstone on a sword', 28421, SWORD, false],
		['an oil on a sword', 22522, SWORD, true],
		['an oil on a staff', 22522, STAFF, true],
		['no oil on a shield', 22522, weapon(WeaponType.WeaponTypeShield), false],
		['no oil on a held item', 22522, weapon(WeaponType.WeaponTypeOffHand), false],
		['no oil on an empty hand', 22522, undefined, false],
	])('puts %s', (_, id, item, takes) => {
		expect(handTakesImbue(shipped(id), item)).toBe(takes);
	});

	it('decides for each hand on its own which imbues withoutUnfitImbues leaves out', () => {
		const MACE = weapon(WeaponType.WeaponTypeMace);
		const holding = (mainHand: UIItem, offHand: UIItem) =>
			({ getEquippedItem: (slot: ItemSlot) => ({ item: slot === ItemSlot.ItemSlotMainHand ? mainHand : offHand }) }) as never;
		const imbuesOf = (mh: number, oh: number) => {
			const picked = ConsumesSpec.create({ foodId: 9, mhImbueId: mh, ohImbueId: oh, swapMhImbueId: mh, swapOhImbueId: oh });
			const { foodId, mhImbueId, ohImbueId, swapMhImbueId, swapOhImbueId } = withoutUnfitImbues(picked, holding(SWORD, MACE), holding(MACE, SWORD), db);
			return [foodId, mhImbueId, ohImbueId, swapMhImbueId, swapOhImbueId];
		};
		expect(imbuesOf(23529, 28421)).toEqual([9, 23529, 28421, 0, 0]);
		expect(imbuesOf(28421, 23529)).toEqual([9, 0, 0, 28421, 23529]);
	});
});

it('uses a sapper beside the picked explosive, and a bomb in its place', () => {
	expect([23827, 10646, 23736, 11566].map(id => explosiveUsedBeside(shipped(id)))).toEqual([true, true, false, false]);
});

describe('usableOnUseIds', () => {
	it('lists the potions and conjured items a spec can use at its level', () => {
		const warrior = usableOnUseIds(
			user({ playerClass: Class.ClassWarrior, spec: Spec.SpecDpsWarrior, epStats: [Stat.StatStrength, Stat.StatMeleeHasteRating] }),
			db,
		);
		expect(warrior.potions).toEqual(expect.arrayContaining([13442, 22828, 22837, 22838]));
		expect(warrior.potions).not.toContain(22832);
		expect(warrior.conjuredItems).toEqual([22788]);

		const mage = usableOnUseIds(user({ epStats: [Stat.StatIntellect, Stat.StatSpellDamage, Stat.StatMP5] }), db);
		expect(mage.potions).toEqual(expect.arrayContaining([18253, 22832, 22839]));
		// A lesser rank of the same potion.
		expect(mage.potions).not.toContain(13444);
		expect(mage.conjuredItems).toEqual(expect.arrayContaining([12662, 22788, 23334, 23381]));
	});
});

describe('orderedByEp', () => {
	const ELIXIR_OF_MAJOR_AGILITY = 22831;
	const ELIXIR_OF_MAJOR_STRENGTH = 22824;
	const ELIXIR_OF_DEMONSLAYING = 9224;
	const ordered = (ids: Array<number>, weights: Stats, { mobType, tank = false, mana = true }: { mobType?: MobType; tank?: boolean; mana?: boolean } = {}) =>
		orderedByEp(ids.map(shipped), consumable => consumable, { weights, mobType, tank, mana }).map(({ id }) => id);

	it('orders by the EP the stats add, highest first', () => {
		const ids = [ELIXIR_OF_MAJOR_AGILITY, ELIXIR_OF_MAJOR_STRENGTH];
		expect(ordered(ids, new Stats().withStat(Stat.StatStrength, 1))).toEqual([ELIXIR_OF_MAJOR_STRENGTH, ELIXIR_OF_MAJOR_AGILITY]);
		expect(ordered(ids, new Stats().withStat(Stat.StatAgility, 1))).toEqual(ids);
	});

	it('counts attack power against demons while the target is one, and puts one granting nothing last', () => {
		const weights = new Stats().withStat(Stat.StatAttackPower, 1).withStat(Stat.StatStrength, 2);
		const ids = [ELIXIR_OF_DEMONSLAYING, ELIXIR_OF_MAJOR_STRENGTH];
		expect(ordered(ids, weights, { mobType: MobType.MobTypeDemon })).toEqual(ids);
		expect(ordered(ids, weights, { mobType: MobType.MobTypeUndead })).toEqual([ELIXIR_OF_MAJOR_STRENGTH, ELIXIR_OF_DEMONSLAYING]);
	});

	it('puts what fills the power bar first, by the amount, and what does nothing the database states last', () => {
		const [SUPER_MANA, COMBAT_MANA, SUPER_REJUVENATION] = [22832, 31840, 22850];
		const [HASTE_POTION, FIRE_PROTECTION] = [22838, 22841];
		expect(ordered([FIRE_PROTECTION, COMBAT_MANA, SUPER_REJUVENATION, SUPER_MANA, HASTE_POTION], new Stats())).toEqual([
			SUPER_MANA,
			SUPER_REJUVENATION,
			COMBAT_MANA,
			HASTE_POTION,
			FIRE_PROTECTION,
		]);
	});

	it("puts health last, but a tank's healthstone first", () => {
		const [THISTLE_TEA, FLAME_CAP, HEALTHSTONE] = [7676, 22788, 22105];
		const ids = [FLAME_CAP, HEALTHSTONE, THISTLE_TEA];
		expect(ordered(ids, new Stats())).toEqual([THISTLE_TEA, FLAME_CAP, HEALTHSTONE]);
		expect(ordered(ids, new Stats(), { tank: true })).toEqual([HEALTHSTONE, THISTLE_TEA, FLAME_CAP]);
	});

	it('puts the older of two equal potions first', () => {
		const [SUPER_MANA, INJECTOR, AUCHENAI_MANA] = [22832, 23823, 32948];
		expect(ordered([AUCHENAI_MANA, INJECTOR, SUPER_MANA], new Stats())).toEqual([SUPER_MANA, INJECTOR, AUCHENAI_MANA]);
	});

	it("puts a tank's armor potion before those that heal", () => {
		const [IRONSHIELD, SUPER_HEALING, SUPER_REJUVENATION, FIRE_PROTECTION] = [22849, 22829, 22850, 22841];
		const ids = [FIRE_PROTECTION, SUPER_HEALING, SUPER_REJUVENATION, IRONSHIELD];
		const weights = new Stats().withStat(Stat.StatArmor, 1);
		for (const mana of [true, false]) {
			expect(ordered(ids, weights, { tank: true, mana })).toEqual([IRONSHIELD, SUPER_REJUVENATION, SUPER_HEALING, FIRE_PROTECTION]);
		}
	});

	it('takes a rejuvenation potion for a healing one on a class without mana', () => {
		const [HEROIC, SUPER_REJUVENATION] = [22837, 22850];
		const ids = [HEROIC, SUPER_REJUVENATION];
		expect(ordered(ids, new Stats())).toEqual([SUPER_REJUVENATION, HEROIC]);
		expect(ordered(ids, new Stats(), { mana: false })).toEqual(ids);
	});

	it('puts a potion that takes a stat the player weighs after those that take none', () => {
		const [FEL_MANA, SUPER_MANA, COMBAT_MANA] = [31677, 22832, 31840];
		const ids = [COMBAT_MANA, FEL_MANA, SUPER_MANA];
		expect(ordered(ids, new Stats().withStat(Stat.StatSpellDamage, 1))).toEqual([SUPER_MANA, COMBAT_MANA, FEL_MANA]);
		expect(ordered(ids, new Stats().withStat(Stat.StatAgility, 1))).toEqual([FEL_MANA, SUPER_MANA, COMBAT_MANA]);
	});

	it("counts the stats of a stone's enchant", () => {
		const [CONSECRATED, ADAMANTITE] = [23122, 23529];
		expect(ordered([CONSECRATED, ADAMANTITE], new Stats().withStat(Stat.StatMeleeCritRating, 1))).toEqual([ADAMANTITE, CONSECRATED]);
	});
});
