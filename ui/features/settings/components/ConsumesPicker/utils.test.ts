import { iconEnumPickerShown, iconEnumValues } from '@features/inputs/components/ConnectedIconEnumPicker/utils';
import * as ConsumablesInputs from '@features/settings/model/consumables';
import { withSelection } from '@features/stat-filters/model/stat_filters';
import { APLRotation } from '@generated/proto/apl';
import { ConsumableType, ConsumesSpec, ItemSlot, PartyBuffs, PotionClass, Profession, Spec, Stat, TristateEffect, WeaponType } from '@generated/proto/common';
import { Consumable } from '@generated/proto/db';
import { EnhancementShaman_Options, ShamanImbue } from '@generated/proto/shaman';
import { UIDatabase, UIItem } from '@generated/proto/ui';
import type { Player } from '@sim/player/player';
import { EquippedItem } from '@sim/proto/equipped_item';
import { Gear, ItemSwapGear } from '@sim/proto/gear';
import { Stats, UnitStat } from '@sim/proto/stats';
import { ADAMANTITE_SHARPENING_STONE_ID, ADAMANTITE_WEIGHTSTONE_ID } from '@sim/proto/utils';
import { makeIndividualSim, serveDatabase } from '@testing/sim/individual_sim';
import { beforeAll, describe, expect, it, vi } from 'vitest';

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
	Consumable.create({ id, name: `item ${id}`, type, potionClasses, stats: Array.from({ length: 42 }, (_, stat) => (granted.includes(stat) ? 20 : 0)) });

const CONSUMABLES = [
	consumable(HASTE_POTION, ConsumableType.ConsumableTypePotion, [Stat.StatStrength], [PotionClass.PotionClassOffensive]),
	consumable(MIGHTY_RAGE, ConsumableType.ConsumableTypePotion, [Stat.StatStrength], [PotionClass.PotionClassOffensive, PotionClass.PotionClassResource]),
	consumable(IRONSHIELD, ConsumableType.ConsumableTypePotion, [Stat.StatStrength], [PotionClass.PotionClassDefensive]),
	consumable(FLASK_OF_RELENTLESS_ASSAULT, ConsumableType.ConsumableTypeFlask, [Stat.StatStrength]),
	consumable(FLASK_OF_FORTIFICATION, ConsumableType.ConsumableTypeFlask, [Stat.StatDefenseRating]),
	consumable(ELIXIR_OF_MAJOR_STRENGTH, ConsumableType.ConsumableTypeBattleElixir, [Stat.StatStrength]),
	consumable(ELIXIR_OF_MAJOR_DEFENSE, ConsumableType.ConsumableTypeGuardianElixir, [Stat.StatStrength]),
	consumable(ROASTED_CLEFTHOOF, ConsumableType.ConsumableTypeFood, [Stat.StatStrength]),
	consumable(KIBLERS_BITS, ConsumableType.ConsumableTypePetFood, [Stat.StatStrength]),
];

beforeAll(() => serveDatabase(UIDatabase.create({ consumables: CONSUMABLES })));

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
			[Spec.SpecDpsWarrior, [HASTE_POTION, MIGHTY_RAGE]],
			[Spec.SpecFeralBearDruid, [HASTE_POTION, MIGHTY_RAGE]],
		] as const) {
			const { player, configs } = await setup(spec);
			expect(offered(configs.offensivePotion, player)).toEqual(potions);
		}
	});

	it('binds each picker to its own consumables field', async () => {
		const { player, configs } = await setup();
		const fields: Array<[keyof ConsumeConfigs, keyof ConsumesSpec]> = [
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
		expect(offered(configs.food, player)).toEqual([ROASTED_CLEFTHOOF]);
		expect(offered(configs.petFood, player)).toEqual([KIBLERS_BITS]);
	});

	it('offers a potion in the picker of each of its classes', async () => {
		const { player, configs } = await setup();
		expect(offered(configs.offensivePotion, player)).toEqual([HASTE_POTION, MIGHTY_RAGE]);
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
		const shown = (name: keyof ConsumeConfigs, { player, configs } = warrior) => configs[name].showWhen!(player);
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
		const POISONS = [21927, 22054, 22055];
		const inHands = (mainHand?: WeaponType, offHand?: WeaponType) => {
			player.setGear(new Gear(weapons(mainHand, offHand)));
			return [offered(configs.mhImbue, player), offered(configs.ohImbue, player)];
		};

		expect(inHands(WeaponType.WeaponTypeSword, WeaponType.WeaponTypeMace)).toEqual([
			[ADAMANTITE_SHARPENING_STONE_ID, CONSECRATED_STONE, ...POISONS],
			[ADAMANTITE_WEIGHTSTONE_ID, CONSECRATED_STONE, ...POISONS],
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
		for (const config of Object.values(configs)) {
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
		const { player, showStats } = await setup();
		const { ScrollAgi, ScrollStr } = ConsumablesInputs;
		player.setEpWeights(new Stats().withStat(Stat.StatStrength, 1));
		expect([ScrollAgi, ScrollStr].map(scroll => scroll.showWhen(player))).toEqual([false, true]);

		showStats([Stat.StatAgility]);
		expect([ScrollAgi, ScrollStr].map(scroll => scroll.showWhen(player))).toEqual([true, false]);

		ScrollStr.setValue(player, true);
		expect(player.getConsumes()).toEqual(ConsumesSpec.create({ extraIds: [27503] }));
		expect(ScrollStr.showWhen(player)).toBe(true);
		expect(ScrollStr.keptBy(player, true)).toBe(true);
		expect(ScrollAgi.keptBy(player, true)).toBe(false);
	});
});
