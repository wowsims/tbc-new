import { iconEnumValues, offeredIconEnumValues } from '@features/inputs/icon_input_values';
import { type ConsumeConfig, type ConsumeConfigs, consumeConfigs } from '@features/settings/components/ConsumesPicker/utils';
import { consumableFilterScope } from '@features/settings/model/consumables';
import { withSelection } from '@features/stat-filters/model/stat_filters';
import { ConsumableType, type ConsumesSpec, Profession } from '@generated/proto/common';
import { Database } from '@sim/proto/database';
import { orderedExtraIds } from '@sim/settings/migrate_consumes';
import type { SpecDefinition } from '@sim/spec_config';
import { makeIndividualSim } from '@testing/sim/individual_sim';
import { loadRealDatabase } from '@testing/sim/real_database';
import { beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('@sim/workers/worker_pool', async () => (await import('@testing/sim/worker_pool')).idleWorkerPool());

const modules = import.meta.glob<{ default: SpecDefinition<any> }>('./*/*/spec.ts');

beforeAll(async () => {
	await loadRealDatabase();
}, 60_000);

type PickName = { [K in keyof ConsumeConfigs]: ConsumeConfigs[K] extends ConsumeConfig ? K : never }[keyof ConsumeConfigs];
const NAMES: Array<PickName> = [
	'offensivePotion',
	'defensivePotion',
	'resourcePotion',
	'conjured',
	'flask',
	'battleElixir',
	'guardianElixir',
	'food',
	'explosive',
	'mhImbue',
	'ohImbue',
	'drums',
	'petFood',
];

const setup = async (load: () => Promise<{ default: SpecDefinition<any> }>) => {
	const config = (await load()).default;
	const { sim, player } = await makeIndividualSim({ spec: config.spec, config });
	const configs = consumeConfigs(player, Database.getSync());
	const offered = (name: PickName) =>
		iconEnumValues(configs[name], player)
			.filter(({ value, showWhen }) => value !== 0 && (!showWhen || showWhen(player)))
			.map(({ value }) => value);
	const extras = () => [
		...configs.scrolls.flatMap(config => offeredIconEnumValues(config, player).map(({ value }) => value)),
		...[...configs.explosiveExtras, ...configs.miscellaneous].filter(({ showWhen }) => showWhen!(player)).map(({ consumable }) => consumable.id),
	];
	return { config, sim, player, configs, offered, extras, scope: consumableFilterScope(player, Database.getSync()) };
};

const PRESETS = import.meta.glob<{ DefaultConsumables?: ConsumesSpec }>('./*/*/presets.ts');

describe.each(Object.entries(modules))('%s', (path, load) => {
	it('offers the same while the filter is unset, set to its defaults, and after a reset', async () => {
		const { sim, offered, scope } = await setup(load);
		const all = () => Object.fromEntries(NAMES.map(name => [name, offered(name)]));
		const unset = all();

		sim.setFilters(withSelection(sim.getFilters(), 'consumables', scope.defaults));
		expect(all()).toEqual(unset);

		sim.setFilters(withSelection(sim.getFilters(), 'consumables', undefined));
		expect(all()).toEqual(unset);
	});

	it("offers the spec's default consumables, none of them as kept", async () => {
		const { player, sim, configs, extras } = await setup(load);
		const defaults = (await PRESETS[path.replace('spec.ts', 'presets.ts')]()).DefaultConsumables!;
		sim.applyDefaults(false, false);
		player.setProfession1(Profession.Engineering);
		player.setConsumes(defaults);
		const consumes = player.getConsumes();

		const kept = NAMES.filter(name => configs[name].keptBy!(player, configs[name].getValue(player)));
		expect(kept).toEqual([]);
		expect(extras()).toEqual(expect.arrayContaining(consumes.extraIds));
		const { potions, conjuredItems } = player.getConsumes(true);
		expect(potions).toEqual(expect.arrayContaining([consumes.offensivePotId, consumes.defensivePotId, consumes.resourcePotId].filter(Boolean)));
		expect(conjuredItems).toEqual(expect.arrayContaining([consumes.conjuredId].filter(Boolean)));
	});

	it('offers no less, and every flask, with all stats on', async () => {
		const { sim, offered, scope } = await setup(load);
		const before = NAMES.map(name => offered(name));

		sim.setFilters(withSelection(sim.getFilters(), 'consumables', scope.universe));
		NAMES.forEach((name, index) => expect(offered(name)).toEqual(expect.arrayContaining(before[index])));
		expect(offered('flask')).toHaveLength(
			Database.getSync()
				.getConsumablesByType(ConsumableType.ConsumableTypeFlask)
				.filter(({ lvl }) => lvl >= 50).length,
		);
	});
});

// Turning a default off and on again leaves the ids in this order, which a preset has to hold to stay marked as active.
it('lists the extra ids of every preset in the order the pickers keep', async () => {
	const builds = import.meta.glob<{ player?: { consumables?: { extraIds?: Array<number> } } }>('./**/builds/**/*.build.json', {
		eager: true,
		import: 'default',
	});
	const presets = await Promise.all(Object.entries(PRESETS).map(async ([path, load]) => [path, (await load()).DefaultConsumables?.extraIds] as const));
	const listed = [...presets, ...Object.entries(builds).map(([path, build]) => [path, build.player?.consumables?.extraIds] as const)].filter(
		([, ids]) => ids?.length,
	);
	expect(listed.length).toBeGreaterThan(30);
	for (const [path, ids] of listed) expect(ids, path).toEqual(orderedExtraIds(ids!));
});

it('offers a rejuvenation potion as the resource pick to a class with mana alone', async () => {
	const SUPER_REJUVENATION = 22850;
	for (const [path, offers] of [
		['./rogue/dps/spec.ts', false],
		['./warrior/protection/spec.ts', false],
		['./paladin/protection/spec.ts', true],
	] as const) {
		const { offered } = await setup(modules[path]);
		expect(offered('resourcePotion').includes(SUPER_REJUVENATION), path).toBe(offers);
		expect(offered('defensivePotion'), path).toContain(SUPER_REJUVENATION);
	}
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
