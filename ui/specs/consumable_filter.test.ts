import { iconEnumValues } from '@features/inputs/components/ConnectedIconEnumPicker/utils';
import { type ConsumeConfigs, consumeConfigs } from '@features/settings/components/ConsumesPicker/utils';
import {
	CONJURED_OPTIONS,
	consumableFilterScope,
	type ConsumableStatOption,
	DRUMS_CONFIG,
	EXPLOSIVE_CONFIG,
	IMBUE_CONFIG_MH,
	IMBUE_CONFIG_OH,
} from '@features/settings/model/consumables';
import { withSelection } from '@features/stat-filters/model/stat_filters';
import { Class, ConsumableType, PotionClass, Spec } from '@generated/proto/common';
import type { Player } from '@sim/player/player';
import { Database } from '@sim/proto/database';
import type { SpecDefinition } from '@sim/spec_config';
import { makeIndividualSim } from '@testing/sim/individual_sim';
import { loadRealDatabase } from '@testing/sim/real_database';
import { beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('@sim/workers/worker_pool', async () => (await import('@testing/sim/worker_pool')).idleWorkerPool());

const modules = import.meta.glob<{ default: SpecDefinition<any> }>('./*/*/spec.ts');

beforeAll(async () => {
	await loadRealDatabase();
}, 60_000);

const DATABASE_LISTS: Partial<Record<keyof ConsumeConfigs, ConsumableType>> = {
	offensivePotion: ConsumableType.ConsumableTypePotion,
	defensivePotion: ConsumableType.ConsumableTypePotion,
	resourcePotion: ConsumableType.ConsumableTypePotion,
	flask: ConsumableType.ConsumableTypeFlask,
	battleElixir: ConsumableType.ConsumableTypeBattleElixir,
	guardianElixir: ConsumableType.ConsumableTypeGuardianElixir,
	food: ConsumableType.ConsumableTypeFood,
	petFood: ConsumableType.ConsumableTypePetFood,
};

const POTION_CLASSES: Partial<Record<keyof ConsumeConfigs, PotionClass>> = {
	offensivePotion: PotionClass.PotionClassOffensive,
	defensivePotion: PotionClass.PotionClassDefensive,
	resourcePotion: PotionClass.PotionClassResource,
};

const HAND_LISTS: Partial<Record<keyof ConsumeConfigs, Array<ConsumableStatOption>>> = {
	conjured: CONJURED_OPTIONS,
	explosive: EXPLOSIVE_CONFIG,
	mhImbue: IMBUE_CONFIG_MH,
	ohImbue: IMBUE_CONFIG_OH,
	drums: DRUMS_CONFIG,
};

// What a spec lists with no filter. The database's consumables go by the stats the spec weighs consumables by, and the
// hand-written lists by the stats it displays, weighs or includes, less those it excludes.
const listedBySpec = (name: keyof ConsumeConfigs, config: SpecDefinition<any>, player: Player<any>): Array<number> => {
	const type = DATABASE_LISTS[name];
	if (type !== undefined) {
		const potionClass = POTION_CLASSES[name];
		const ids = Database.getSync()
			.getConsumablesByTypeAndStats(type, [...(config.consumableStats ?? []), ...config.epStats])
			.filter(({ potionClasses }) => potionClass === undefined || potionClasses.includes(potionClass))
			.map(({ id }) => id);
		return player.getClass() === Class.ClassWarrior || player.getSpec() === Spec.SpecFeralBearDruid ? ids : ids.filter(id => id !== 13442);
	}
	const stats: Array<unknown> = [
		...config.displayStats.filter(stat => stat.hasRootStat()).map(stat => stat.getRootStat()),
		...config.epStats,
		...config.includeBuffDebuffInputs,
	];
	return HAND_LISTS[name]!.filter(
		option =>
			(!option.stats.length || option.stats.some(stat => stats.includes(stat))) &&
			!option.stats.some(stat => config.excludeBuffDebuffInputs.includes(stat)) &&
			(!option.showWhen || option.showWhen(player)),
	).map(option => option.value);
};

const setup = async (load: () => Promise<{ default: SpecDefinition<any> }>) => {
	const config = (await load()).default;
	const { sim, player } = await makeIndividualSim({ spec: config.spec, config });
	const configs = consumeConfigs(player, Database.getSync());
	const offered = (name: keyof ConsumeConfigs) =>
		iconEnumValues(configs[name], player)
			.filter(({ value, showWhen }) => value !== 0 && (!showWhen || showWhen(player)))
			.map(({ value }) => value);
	return { config, sim, player, offered, scope: consumableFilterScope(player, Database.getSync()) };
};

const NAMES = [...Object.keys(DATABASE_LISTS), ...Object.keys(HAND_LISTS)] as Array<keyof ConsumeConfigs>;

describe.each(Object.entries(modules))('%s', (_path, load) => {
	it('offers the consumables the spec lists while the filter is unset, and again after a reset', async () => {
		const { config, sim, player, offered, scope } = await setup(load);
		const listed = Object.fromEntries(NAMES.map(name => [name, listedBySpec(name, config, player)]));
		const all = () => Object.fromEntries(NAMES.map(name => [name, offered(name)]));
		expect(all()).toEqual(listed);

		// The filter set to what it starts with changes nothing either.
		sim.setFilters(withSelection(sim.getFilters(), 'consumables', scope.defaults));
		expect(all()).toEqual(listed);

		sim.setFilters(withSelection(sim.getFilters(), 'consumables', undefined));
		expect(all()).toEqual(listed);
	});

	it('offers no less, and every flask, with all stats on', async () => {
		const { sim, offered, scope } = await setup(load);
		const before = NAMES.map(name => offered(name));

		sim.setFilters(withSelection(sim.getFilters(), 'consumables', scope.universe));
		NAMES.forEach((name, index) => expect(offered(name)).toEqual(expect.arrayContaining(before[index])));
		expect(offered('flask')).toHaveLength(Database.getSync().getConsumablesByType(ConsumableType.ConsumableTypeFlask).length);
	});
});

describe('the flask and elixir pickers', () => {
	it('swap a flask for the elixirs and back, and leave the other alone when set to none', async () => {
		const { player } = await setup(modules['./warrior/dps/spec.ts']);
		const { flask, battleElixir, guardianElixir } = consumeConfigs(player, Database.getSync());
		const picked = () => {
			const { flaskId, battleElixirId, guardianElixirId } = player.getConsumes();
			return [flaskId, battleElixirId, guardianElixirId];
		};
		flask.setValue(player, 0);
		battleElixir.setValue(player, 22831);
		guardianElixir.setValue(player, 9088);
		flask.setValue(player, 0);
		expect(picked()).toEqual([0, 22831, 9088]);

		flask.setValue(player, 22854);
		guardianElixir.setValue(player, 0);
		expect(picked()).toEqual([22854, 0, 0]);

		battleElixir.setValue(player, 22831);
		expect(picked()).toEqual([0, 22831, 0]);
	});
});
