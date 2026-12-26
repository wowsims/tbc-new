import { iconEnumPickerShown, iconEnumValues } from '@features/inputs/icon_input_values';
import type { ConsumeToggle } from '@features/settings/model/consumables';
import { withSelection } from '@features/stat-filters/model/stat_filters';
import { APLRotation } from '@generated/proto/apl';
import {
	Class,
	ConsumableType,
	ConsumesSpec,
	ItemSlot,
	MobType,
	PartyBuffs,
	PotionClass,
	Profession,
	Race,
	Spec,
	Stat,
	Target,
	TristateEffect,
	WeaponType,
} from '@generated/proto/common';
import { Consumable } from '@generated/proto/db';
import { EnhancementShaman_Options, ShamanImbue } from '@generated/proto/shaman';
import { UIDatabase, UIItem } from '@generated/proto/ui';
import type { JsonValue } from '@protobuf-ts/runtime';
import type { Player } from '@sim/player/player';
import { EquippedItem } from '@sim/proto/equipped_item';
import { Gear, ItemSwapGear } from '@sim/proto/gear';
import { Stats, UnitStat } from '@sim/proto/stats';
import { ADAMANTITE_SHARPENING_STONE_ID, ADAMANTITE_WEIGHTSTONE_ID } from '@sim/proto/utils';
import { makeIndividualSim, serveDatabase } from '@testing/sim/individual_sim';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import realDatabase from '../../../../../assets/database/db.json';
import { type ConsumeConfig, type ConsumeConfigs, consumeConfigs } from './utils';

vi.mock('@sim/workers/worker_pool', async () => (await import('@testing/sim/worker_pool')).idleWorkerPool());

const HASTE_POTION = 22838;
const MIGHTY_RAGE = 13442;
const IRONSHIELD = 22849;
const FLASK_OF_RELENTLESS_ASSAULT = 22854;
const FLASK_OF_FORTIFICATION = 22851;
const ELIXIR_OF_MAJOR_STRENGTH = 22824;
const ELIXIR_OF_MAJOR_DEFENSE = 22834;
const ROASTED_CLEFTHOOF = 27658;
const KIBLERS_BITS = 33874;

const consumable = (id: number, type: ConsumableType, granted: Array<Stat>, potionClasses: Array<PotionClass> = []) =>
	Consumable.create({
		id,
		name: `item ${id}`,
		type,
		lvl: 60,
		potionClasses,
		stats: Array.from({ length: 42 }, (_, stat) => (granted.includes(stat) ? 20 : 0)),
	});

const CONSUMABLES = [
	consumable(HASTE_POTION, ConsumableType.ConsumableTypePotion, [Stat.StatStrength], [PotionClass.PotionClassOffensive]),
	{
		...consumable(
			MIGHTY_RAGE,
			ConsumableType.ConsumableTypePotion,
			[Stat.StatStrength],
			[PotionClass.PotionClassOffensive, PotionClass.PotionClassResource],
		),
		classAllowlist: [Class.ClassWarrior],
		// The 45 to 75 rage of the shipped potion.
		effectIds: [696085],
	},
	consumable(IRONSHIELD, ConsumableType.ConsumableTypePotion, [Stat.StatStrength], [PotionClass.PotionClassDefensive]),
	consumable(FLASK_OF_RELENTLESS_ASSAULT, ConsumableType.ConsumableTypeFlask, [Stat.StatStrength]),
	consumable(FLASK_OF_FORTIFICATION, ConsumableType.ConsumableTypeFlask, [Stat.StatDefenseRating]),
	consumable(ELIXIR_OF_MAJOR_STRENGTH, ConsumableType.ConsumableTypeBattleElixir, [Stat.StatStrength]),
	consumable(ELIXIR_OF_MAJOR_DEFENSE, ConsumableType.ConsumableTypeGuardianElixir, [Stat.StatStrength]),
	consumable(ROASTED_CLEFTHOOF, ConsumableType.ConsumableTypeFood, [Stat.StatStrength]),
	{ ...consumable(990001, ConsumableType.ConsumableTypeFood, [Stat.StatStrength]), stats: [25] },
	consumable(KIBLERS_BITS, ConsumableType.ConsumableTypePetFood, [Stat.StatStrength]),
];

// The stones, poisons, conjured items, explosives and scrolls the tests name, as the database ships them.
const SHIPPED = [23529, 28421, 23122, 21927, 22054, 22055, 22522, 22105, 12662, 22788, 22797, 23736, 11566, 10646, 23827, 27498, 27503, 10310, 22710, 5206];
const { consumables, spellEffects } = realDatabase as unknown as { consumables: Array<{ id: number }>; spellEffects: Array<object> };
const shipped = UIDatabase.fromJson({ consumables: consumables.filter(({ id }) => SHIPPED.includes(id)), spellEffects } as unknown as JsonValue);

beforeAll(() => serveDatabase({ ...shipped, consumables: [...CONSUMABLES, ...shipped.consumables] }));

const SPEC = {
	autoRotation: () => APLRotation.create(),
	presets: { epWeights: [] },
	epStats: [Stat.StatStrength],
	displayStats: [] as Array<UnitStat>,
};

const weapons = (mainHand?: WeaponType, offHand?: WeaponType) => {
	const equipped = (weaponType?: WeaponType) =>
		weaponType === undefined ? null : new EquippedItem({ item: UIItem.create({ weaponType, scalingOptions: { 0: { ilvl: 100 } } }) });
	return { [ItemSlot.ItemSlotMainHand]: equipped(mainHand), [ItemSlot.ItemSlotOffHand]: equipped(offHand) };
};

const setup = async (spec = Spec.SpecDpsWarrior, config: Partial<typeof SPEC> = {}) => {
	const { sim, player } = await makeIndividualSim({ spec, config: { ...SPEC, ...config } });
	return {
		player: player as Player<any>,
		configs: consumeConfigs(player, sim.db),
		showStats: (stats: Array<Stat> | undefined) =>
			sim.setFilters(
				withSelection(
					sim.getFilters(),
					'consumables',
					stats?.map(stat => UnitStat.fromStat(stat)),
				),
			),
	};
};

type PickName = { [K in keyof ConsumeConfigs]: ConsumeConfigs[K] extends ConsumeConfig ? K : never }[keyof ConsumeConfigs];

const offeredToggles = (toggles: ReadonlyArray<ConsumeToggle>, player: Player<any>) =>
	toggles.filter(({ showWhen }) => showWhen!(player)).map(({ consumable }) => consumable.id);

const offered = (config: ConsumeConfig, player: Player<any>) =>
	iconEnumValues(config, player)
		.slice(1)
		.filter(entry => !entry.showWhen || entry.showWhen(player))
		.map(entry => entry.value);

describe('consumeConfigs', () => {
	it('offers the Mighty Rage Potion to a warrior and a feral bear druid only', async () => {
		for (const [spec, potions] of [
			[Spec.SpecMage, [HASTE_POTION]],
			[Spec.SpecFeralCatDruid, [HASTE_POTION]],
			[Spec.SpecDpsWarrior, [MIGHTY_RAGE, HASTE_POTION]],
			[Spec.SpecFeralBearDruid, [MIGHTY_RAGE, HASTE_POTION]],
		] as const) {
			const { player, configs } = await setup(spec);
			expect(offered(configs.offensivePotion, player)).toEqual(potions);
		}
	});

	it('binds each picker to its own consumables field', async () => {
		const { player, configs } = await setup();
		const fields: Array<[PickName, keyof ConsumesSpec]> = [
			['offensivePotion', 'offensivePotId'],
			['defensivePotion', 'defensivePotId'],
			['resourcePotion', 'resourcePotId'],
			['conjured', 'conjuredId'],
			['flask', 'flaskId'],
			['battleElixir', 'battleElixirId'],
			['guardianElixir', 'guardianElixirId'],
			['food', 'foodId'],
			['explosive', 'explosiveId'],
			['mhImbue', 'mhImbueId'],
			['ohImbue', 'ohImbueId'],
			['swapMhImbue', 'swapMhImbueId'],
			['swapOhImbue', 'swapOhImbueId'],
			['drums', 'drumsId'],
			['petFood', 'petFoodId'],
		];
		fields.forEach(([name, field], index) => {
			player.setConsumes(ConsumesSpec.create());
			configs[name].setValue(player, index + 1);
			expect(player.getConsumes()).toEqual(ConsumesSpec.create({ [field]: index + 1 }));
			expect(configs[name].getValue(player)).toBe(index + 1);
		});
	});

	it('takes each list from its own consumable type', async () => {
		const { player, configs } = await setup();
		expect(offered(configs.flask, player)).toEqual([FLASK_OF_RELENTLESS_ASSAULT]);
		expect(offered(configs.battleElixir, player)).toEqual([ELIXIR_OF_MAJOR_STRENGTH]);
		expect(offered(configs.guardianElixir, player)).toEqual([ELIXIR_OF_MAJOR_DEFENSE]);
		expect(offered(configs.food, player)).toEqual([990001]);
		expect(offered(configs.petFood, player)).toEqual([KIBLERS_BITS]);
	});

	it('offers a potion in the picker of each of its classes', async () => {
		const { player, configs } = await setup();
		expect(offered(configs.offensivePotion, player)).toEqual([MIGHTY_RAGE, HASTE_POTION]);
		expect(offered(configs.defensivePotion, player)).toEqual([IRONSHIELD]);
		expect(offered(configs.resourcePotion, player)).toEqual([MIGHTY_RAGE]);
	});

	it('clears the elixirs for a flask and the flask for an elixir', async () => {
		const { player, configs } = await setup();
		configs.battleElixir.setValue(player, ELIXIR_OF_MAJOR_STRENGTH);
		configs.guardianElixir.setValue(player, ELIXIR_OF_MAJOR_DEFENSE);
		configs.flask.setValue(player, FLASK_OF_RELENTLESS_ASSAULT);
		expect(player.getConsumes()).toEqual(ConsumesSpec.create({ flaskId: FLASK_OF_RELENTLESS_ASSAULT }));

		configs.guardianElixir.setValue(player, ELIXIR_OF_MAJOR_DEFENSE);
		expect(player.getConsumes()).toEqual(ConsumesSpec.create({ guardianElixirId: ELIXIR_OF_MAJOR_DEFENSE }));
	});

	it('offers drums to a leatherworker, pet food to a spec with a pet, and no main-hand imbue under Windfury Totem', async () => {
		const warrior = await setup();
		const shown = (name: PickName, { player, configs } = warrior) => configs[name].showWhen!(player);
		expect(shown('drums')).toBe(false);
		warrior.player.setProfession1(Profession.Leatherworking);
		expect(shown('drums')).toBe(true);

		expect(shown('petFood')).toBe(false);
		expect(shown('petFood', await setup(Spec.SpecHunter))).toBe(true);

		const rogue = await setup(Spec.SpecRogue);
		rogue.player.setGear(new Gear(weapons(WeaponType.WeaponTypeSword)));
		rogue.player.itemSwapSettings.setItemSwapSettings(true, new ItemSwapGear(weapons(WeaponType.WeaponTypeDagger)));
		expect([shown('mhImbue', rogue), shown('swapMhImbue', rogue)]).toEqual([true, true]);
		rogue.player.getParty()!.setBuffs(PartyBuffs.create({ windfuryTotem: TristateEffect.TristateEffectRegular }));
		expect([shown('mhImbue', rogue), shown('swapMhImbue', rogue)]).toEqual([false, false]);
	});

	it('offers each hand the imbues its weapon takes, and none for a shield, a held item or an empty hand', async () => {
		const { player, configs } = await setup(Spec.SpecRogue, { epStats: [Stat.StatAttackPower] });
		const CONSECRATED_STONE = 23122;
		// Deadly Poison VII, Instant Poison VII and Wound Poison V, by level, as they grant no stat.
		const POISONS = [22054, 21927, 22055];
		const inHands = (mainHand?: WeaponType, offHand?: WeaponType) => {
			player.setGear(new Gear(weapons(mainHand, offHand)));
			return [offered(configs.mhImbue, player), offered(configs.ohImbue, player)];
		};

		expect(inHands(WeaponType.WeaponTypeSword, WeaponType.WeaponTypeMace)).toEqual([
			[...POISONS, ADAMANTITE_SHARPENING_STONE_ID, CONSECRATED_STONE],
			[...POISONS, ADAMANTITE_WEIGHTSTONE_ID, CONSECRATED_STONE],
		]);
		expect(inHands(undefined, WeaponType.WeaponTypeShield)).toEqual([[], []]);
		expect(inHands(undefined, WeaponType.WeaponTypeOffHand)).toEqual([[], []]);
		expect(iconEnumPickerShown(configs.ohImbue, player)).toBe(false);
	});

	it('offers the swap imbues by the swap weapons while item swap is on, and picks them into the swap fields', async () => {
		const { player, configs } = await setup(Spec.SpecDpsWarrior, { epStats: [Stat.StatAttackPower] });
		player.setGear(new Gear(weapons(WeaponType.WeaponTypeMace)));
		player.itemSwapSettings.setItemSwapSettings(false, new ItemSwapGear(weapons(WeaponType.WeaponTypeSword, WeaponType.WeaponTypeShield)));
		expect(iconEnumPickerShown(configs.mhImbue, player)).toBe(true);
		expect(iconEnumPickerShown(configs.swapMhImbue, player)).toBe(false);

		player.itemSwapSettings.setEnableItemSwap(true);
		expect(iconEnumPickerShown(configs.swapMhImbue, player)).toBe(true);
		expect(iconEnumPickerShown(configs.swapOhImbue, player)).toBe(false);
		expect(offered(configs.swapMhImbue, player)).toContain(ADAMANTITE_SHARPENING_STONE_ID);
		expect(offered(configs.swapMhImbue, player)).not.toContain(ADAMANTITE_WEIGHTSTONE_ID);

		configs.swapMhImbue.setValue(player, ADAMANTITE_SHARPENING_STONE_ID);
		expect(player.getConsumes()).toEqual(ConsumesSpec.create({ swapMhImbueId: ADAMANTITE_SHARPENING_STONE_ID }));
	});

	it("offers no stone for a weapon with the enhancement shaman's own imbue, each set by its own imbues", async () => {
		const { player, configs } = await setup(Spec.SpecEnhancementShaman, { epStats: [Stat.StatAttackPower] });
		const maces = weapons(WeaponType.WeaponTypeMace, WeaponType.WeaponTypeMace);
		player.setGear(new Gear(maces));
		player.itemSwapSettings.setItemSwapSettings(true, new ItemSwapGear(maces));
		const shown = (worn: Array<ShamanImbue>, swapped: Array<ShamanImbue>) => {
			const [imbueMh, imbueOh] = worn;
			const [imbueMhSwap, imbueOhSwap] = swapped;
			player.setSpecOptions(EnhancementShaman_Options.create({ classOptions: { imbueMh, imbueMhSwap }, imbueOh, imbueOhSwap }));
			return [configs.mhImbue, configs.ohImbue, configs.swapMhImbue, configs.swapOhImbue].map(config => iconEnumPickerShown(config, player));
		};
		const { NoImbue, WindfuryWeapon } = ShamanImbue;

		expect(shown([NoImbue, NoImbue], [NoImbue, NoImbue])).toEqual([true, true, true, true]);
		expect(shown([WindfuryWeapon, NoImbue], [NoImbue, WindfuryWeapon])).toEqual([false, true, true, false]);
		expect(shown([NoImbue, WindfuryWeapon], [WindfuryWeapon, NoImbue])).toEqual([true, false, false, true]);
	});

	// The sim gives an elemental shaman no imbue of its own, so its oil stays.
	it('offers an elemental shaman an oil whatever its options name', async () => {
		const { player, configs } = await setup(Spec.SpecElementalShaman, { epStats: [Stat.StatSpellDamage] });
		player.setGear(new Gear(weapons(WeaponType.WeaponTypeMace)));
		player.setClassOptions({ ...player.getClassOptions(), imbueMh: ShamanImbue.WindfuryWeapon });
		expect(iconEnumPickerShown(configs.mhImbue, player)).toBe(true);
	});

	// Each option is a wowhead link, whose tooltip already names it.
	it('gives the consumable options their wowhead link and no name tooltip of their own, and keeps the None label', async () => {
		const { player, configs } = await setup();
		for (const config of Object.values(configs).filter((config): config is ConsumeConfig => !Array.isArray(config))) {
			const [none, ...options] = iconEnumValues(config, player);
			expect(none.tooltip).toBeTruthy();
			for (const option of options) {
				expect(option.actionId).toBeDefined();
				expect(option.tooltip).toBeUndefined();
			}
		}
	});
});

describe('the consumables stat filter', () => {
	it("offers the consumables of the shown stats, and the spec's own again once it is unset", async () => {
		const { player, configs, showStats } = await setup();
		showStats([Stat.StatDefenseRating]);
		expect(offered(configs.flask, player)).toEqual([FLASK_OF_FORTIFICATION]);
		expect(offered(configs.food, player)).toEqual([]);

		showStats(undefined);
		expect(offered(configs.flask, player)).toEqual([FLASK_OF_RELENTLESS_ASSAULT]);
	});

	it('keeps offering a picked consumable whose stats are hidden, marked as kept', async () => {
		const { player, configs, showStats } = await setup();
		configs.flask.setValue(player, FLASK_OF_RELENTLESS_ASSAULT);
		expect(configs.flask.keptBy!(player, FLASK_OF_RELENTLESS_ASSAULT)).toBe(false);

		showStats([]);
		expect(offered(configs.flask, player)).toEqual([FLASK_OF_RELENTLESS_ASSAULT]);
		expect(configs.flask.keptBy!(player, FLASK_OF_RELENTLESS_ASSAULT)).toBe(true);
		expect(configs.flask.keptBy!(player, 0)).toBe(false);
	});

	it('leaves a saved id that no list offers set and unmarked', async () => {
		const { player, configs } = await setup();
		player.setConsumes(ConsumesSpec.create({ offensivePotId: 1, explosiveId: 1 }));
		expect(configs.offensivePotion.keptBy!(player, 1)).toBe(false);
		expect(configs.explosive.keptBy!(player, 1)).toBe(false);
		expect(offered(configs.explosive, player)).not.toContain(1);
		expect(player.getConsumes()).toEqual(ConsumesSpec.create({ offensivePotId: 1, explosiveId: 1 }));
	});

	it('leaves a listed option of a stat the spec only displays alone, and moves the ones of its own stats', async () => {
		const MASTER_HEALTHSTONE = 22105;
		const DARK_RUNE = 12662;
		const { player, configs, showStats } = await setup(Spec.SpecMage, {
			epStats: [Stat.StatIntellect],
			displayStats: [UnitStat.fromStat(Stat.StatStamina)],
		});
		expect(offered(configs.conjured, player)).toEqual(expect.arrayContaining([MASTER_HEALTHSTONE, DARK_RUNE]));

		showStats([]);
		expect(offered(configs.conjured, player)).toContain(MASTER_HEALTHSTONE);
		expect(offered(configs.conjured, player)).not.toContain(DARK_RUNE);
	});

	it('moves the scrolls, which follow the EP weights while it is unset', async () => {
		const AGILITY = 27498;
		const STRENGTH = 27503;
		const { player, configs, showStats } = await setup();
		const [strength, agility] = configs.scrolls;
		const offeredScrolls = () => [offered(strength, player), offered(agility, player)];
		player.setEpWeights(new Stats().withStat(Stat.StatStrength, 1));
		expect(offeredScrolls()).toEqual([[STRENGTH], []]);

		showStats([Stat.StatAgility]);
		expect(offeredScrolls()).toEqual([[], [AGILITY]]);

		strength.setValue(player, STRENGTH);
		expect(player.getConsumes()).toEqual(ConsumesSpec.create({ extraIds: [STRENGTH] }));
		expect(offeredScrolls()).toEqual([[STRENGTH], [AGILITY]]);
		expect(strength.keptBy!(player, STRENGTH)).toBe(true);
		expect(agility.keptBy!(player, AGILITY)).toBe(false);
	});
});

describe('the order of a list', () => {
	it("follows the player's EP weights", async () => {
		const ADAMANTITE_STONE_LAST = [23122, ADAMANTITE_SHARPENING_STONE_ID];
		const { player, configs } = await setup(Spec.SpecDpsWarrior, { epStats: [Stat.StatAttackPower] });
		player.setGear(new Gear(weapons(WeaponType.WeaponTypeSword)));
		expect(offered(configs.mhImbue, player)[0]).toBe(ADAMANTITE_SHARPENING_STONE_ID);

		player.sim.encounter.setTargets([Target.create({ mobType: MobType.MobTypeUndead })]);
		player.setEpWeights(new Stats().withStat(Stat.StatAttackPower, 1));
		expect(offered(configs.mhImbue, player)).toEqual(ADAMANTITE_STONE_LAST);
	});
});

// A saved settings entry marks itself active by comparing what the player has with what it holds.
it('leaves the extra ids as they were after a scroll or a sapper is turned off and on again', async () => {
	const { player, configs } = await setup();
	player.setProfession1(Profession.Engineering);
	const extraIds = [27498, 27503, 23827, 10646];
	player.setConsumes(ConsumesSpec.create({ extraIds }));
	for (const scroll of configs.scrolls) {
		const picked = scroll.getValue(player);
		scroll.setValue(player, 0);
		scroll.setValue(player, picked);
		expect(player.getConsumes().extraIds).toEqual(extraIds);
	}
	for (const sapper of configs.explosiveExtras) {
		sapper.setValue(player, false);
		expect(player.getConsumes().extraIds).toHaveLength(3);
		sapper.setValue(player, true);
		expect(player.getConsumes().extraIds).toEqual(extraIds);
	}
});

describe('the minimum levels', () => {
	const STRENGTH_IV = 10310;
	const STRENGTH_V = 27503;

	it('hide what lies below them, and leave a pick in view as kept', async () => {
		const { player, configs } = await setup();
		player.sim.setFilters({ ...player.sim.getFilters(), minConsumableLvl: { [ConsumableType.ConsumableTypeFlask]: 61 } });
		expect(offered(configs.flask, player)).toEqual([]);

		configs.flask.setValue(player, FLASK_OF_RELENTLESS_ASSAULT);
		expect(offered(configs.flask, player)).toEqual([FLASK_OF_RELENTLESS_ASSAULT]);
		expect(configs.flask.keptBy!(player, FLASK_OF_RELENTLESS_ASSAULT)).toBe(true);
	});

	it('show the lower ranks of a scroll once lowered, of which one rank at a time is picked', async () => {
		const { player, configs } = await setup();
		const [strength, agility] = configs.scrolls;
		player.setEpWeights(new Stats().withStat(Stat.StatStrength, 1));
		expect(offered(strength, player)).toEqual([STRENGTH_V]);

		player.sim.setFilters({ ...player.sim.getFilters(), minConsumableLvl: { [ConsumableType.ConsumableTypeScroll]: 1 } });
		expect(offered(strength, player)).toEqual([STRENGTH_V, STRENGTH_IV]);
		agility.setValue(player, 27498);
		strength.setValue(player, STRENGTH_V);
		strength.setValue(player, STRENGTH_IV);
		expect(player.getConsumes().extraIds).toEqual([27498, STRENGTH_IV]);
		strength.setValue(player, 0);
		expect(player.getConsumes().extraIds).toEqual([27498]);
	});
});

describe('the consumables with a rule of their own', () => {
	it('offers the sappers beside the explosive, to an engineer, and Crystal Charge to everyone', async () => {
		const { player, configs } = await setup();
		expect(offered(configs.explosive, player)).toEqual([11566]);
		expect(offeredToggles(configs.explosiveExtras, player)).toEqual([]);

		player.setProfession1(Profession.Engineering);
		expect(offered(configs.explosive, player)).toEqual([23736, 11566]);
		expect(offeredToggles(configs.explosiveExtras, player)).toEqual([10646, 23827]);
	});

	it('offers Nightmare Seed to tanks, whose healthstone comes first, and Flame Cap to everyone', async () => {
		const NIGHTMARE_SEED = 22797;
		const FLAME_CAP = 22788;
		const stamina = { epStats: [Stat.StatStamina] };
		for (const [spec, conjured] of [
			[Spec.SpecProtectionWarrior, [22105, NIGHTMARE_SEED, FLAME_CAP]],
			[Spec.SpecDpsWarrior, [FLAME_CAP, 22105]],
		] as const) {
			const { player, configs } = await setup(spec, stamina);
			expect(offered(configs.conjured, player)).toEqual(conjured);
		}
	});

	it('offers Bloodthistle to a blood elf', async () => {
		const BLOODTHISTLE = 22710;
		const { player, configs } = await setup(Spec.SpecMage);
		player.setEpWeights(new Stats().withStat(Stat.StatSpellDamage, 1));
		player.setRace(Race.RaceGnome);
		expect(offeredToggles(configs.miscellaneous, player)).toEqual([]);
		player.setRace(Race.RaceBloodElf);
		expect(offeredToggles(configs.miscellaneous, player)).toEqual([BLOODTHISTLE]);
	});
});

describe('the food picker', () => {
	const STRONGER = 990001;

	it('hides a food another one beats until the filters show all food', async () => {
		const { player, configs } = await setup();
		expect(offered(configs.food, player)).toEqual([STRONGER]);

		player.sim.setFilters({ ...player.sim.getFilters(), showAllFood: true });
		expect(offered(configs.food, player)).toEqual([ROASTED_CLEFTHOOF, STRONGER]);
	});
});
