import { iconEnumValues } from '@features/inputs/components/ConnectedIconEnumPicker/utils';
import * as ConsumablesInputs from '@features/settings/model/consumables';
import { withSelection } from '@features/stat-filters/model/stat_filters';
import { APLRotation } from '@generated/proto/apl';
import { ConsumableType, ConsumesSpec, PartyBuffs, Profession, Spec, Stat, TristateEffect } from '@generated/proto/common';
import { Consumable } from '@generated/proto/db';
import { UIDatabase } from '@generated/proto/ui';
import type { Player } from '@sim/player/player';
import { Stats, UnitStat } from '@sim/proto/stats';
import { makeIndividualSim, serveDatabase } from '@testing/sim/individual_sim';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { type ConsumeConfig, type ConsumeConfigs, consumeConfigs } from './utils';

vi.mock('@sim/workers/worker_pool', async () => (await import('@testing/sim/worker_pool')).idleWorkerPool());

const HASTE_POTION = 22838;
const MIGHTY_RAGE = 13442;
const FLASK_OF_RELENTLESS_ASSAULT = 22854;
const FLASK_OF_FORTIFICATION = 22851;
const ELIXIR_OF_MAJOR_STRENGTH = 22824;
const ELIXIR_OF_MAJOR_DEFENSE = 22834;
const ROASTED_CLEFTHOOF = 27658;
const KIBLERS_BITS = 33874;

const consumable = (id: number, type: ConsumableType, granted: Array<Stat>) =>
	Consumable.create({ id, name: `item ${id}`, type, stats: Array.from({ length: 42 }, (_, stat) => (granted.includes(stat) ? 20 : 0)) });

const CONSUMABLES = [
	consumable(HASTE_POTION, ConsumableType.ConsumableTypePotion, [Stat.StatStrength]),
	consumable(MIGHTY_RAGE, ConsumableType.ConsumableTypePotion, [Stat.StatStrength]),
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
			expect(offered(configs.potion, player)).toEqual(potions);
		}
	});

	it('binds each picker to its own consumables field', async () => {
		const { player, configs } = await setup();
		const fields: Array<[keyof ConsumeConfigs, keyof ConsumesSpec]> = [
			['potion', 'potId'],
			['conjured', 'conjuredId'],
			['flask', 'flaskId'],
			['battleElixir', 'battleElixirId'],
			['guardianElixir', 'guardianElixirId'],
			['food', 'foodId'],
			['explosive', 'explosiveId'],
			['mhImbue', 'mhImbueId'],
			['ohImbue', 'ohImbueId'],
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
		expect(shown('mhImbue', rogue)).toBe(true);
		rogue.player.getParty()!.setBuffs(PartyBuffs.create({ windfuryTotem: TristateEffect.TristateEffectRegular }));
		expect(shown('mhImbue', rogue)).toBe(false);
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
		player.setConsumes(ConsumesSpec.create({ potId: 1, explosiveId: 1 }));
		expect(configs.potion.keptBy!(player, 1)).toBe(false);
		expect(configs.explosive.keptBy!(player, 1)).toBe(false);
		expect(offered(configs.explosive, player)).not.toContain(1);
		expect(player.getConsumes()).toEqual(ConsumesSpec.create({ potId: 1, explosiveId: 1 }));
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

		player.setConsumes(ConsumesSpec.create({ scrollStr: true }));
		expect(ScrollStr.showWhen(player)).toBe(true);
		expect(ScrollStr.keptBy(player, true)).toBe(true);
		expect(ScrollAgi.keptBy(player, true)).toBe(false);
	});
});
