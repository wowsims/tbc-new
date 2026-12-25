import { ItemSlot, MobType, Stat, Target } from '@generated/proto/common';
import { UIEnchant as Enchant, UIItem as Item } from '@generated/proto/ui';
import { describe, expect, it, vi } from 'vitest';

import { Stats } from '../proto/stats';
import { createSimStore, patchSlice } from '../state/sim_store';
import { Player } from './player';

vi.mock('@sim/workers/worker_pool', async () => (await import('@testing/sim/worker_pool')).idleWorkerPool());

const undead = Target.create({ mobType: MobType.MobTypeUndead });
const demon = Target.create({ mobType: MobType.MobTypeDemon });
const beast = Target.create({ mobType: MobType.MobTypeBeast });
const elemental = Target.create({ mobType: MobType.MobTypeElemental });
const noType = Target.create();

// A player of the weights, and what sets the targets it fights.
const setup = (weights: Partial<Record<Stat, number>>) => {
	const store = createSimStore();
	const player = Object.assign(Object.create(Player.prototype), {
		sim: { store },
		itemEPCache: Array.from({ length: ItemSlot.ItemSlotRanged + 1 }, () => new Map<string, number>()),
		enchantEPCache: new Map(),
		getEpWeights: () => Stats.fromMap(weights),
	}) as Player<any>;
	return { player, fight: (...targets: Array<Target>) => patchSlice(store, 'encounter', { targets }) };
};

describe('Player.computeItemEP on an item with stats against a mob type', () => {
	const ring = Item.create({
		id: 90010,
		scalingOptions: {
			0: {
				stats: { [Stat.StatAttackPower]: 15 },
				mobTypeStats: [
					{ mobTypes: [MobType.MobTypeUndead], stats: { [Stat.StatAttackPower]: 81 } },
					{ mobTypes: [MobType.MobTypeDemon], stats: { [Stat.StatAttackPower]: 60 } },
				],
			},
		},
	});
	const setupRing = (weight = 1) => {
		const { player, fight } = setup({ [Stat.StatAttackPower]: weight });
		return (...targets: Array<Target>) => {
			fight(...targets);
			return player.computeItemEP(ring, ItemSlot.ItemSlotFinger1);
		};
	};

	it.each<[string, Array<Target>, number]>([
		['a mob type the item does not name', [beast], 15],
		['a target without a type', [noType], 15],
		['no target', [], 15],
		['one matching target of two, in full', [beast, undead], 15 + 81],
		['targets of both mob types, at the better one', [demon, undead], 15 + 81],
	])('prices %s', (_name, targets, ep) => {
		expect(setupRing()(...targets)).toBe(ep);
	});

	it('counts the stats against a matching mob type at a negative weight too', () => {
		expect(setupRing(-1)(undead)).toBe(-96);
	});

	it('prices the item again after the targets change', () => {
		const epOn = setupRing();
		expect(epOn(undead)).toBe(96);
		expect(epOn(beast)).toBe(15);
		expect(epOn(demon)).toBe(75);
	});
});

describe('Player.computeEnchantEP on a slayer enchant', () => {
	it.each<[string, number, Array<Target>, number]>([
		['Lesser Beastslayer against a beast', 853, [beast], 6],
		['Lesser Beastslayer against a demon', 853, [demon], 0],
		['Lesser Beastslayer against a target without a type', 853, [noType], 0],
		['Lesser Elemental Slayer against an elemental', 854, [elemental], 6],
	])('prices %s', (_name, effectId, targets, damage) => {
		const { player, fight } = setup({ [Stat.StatPhysicalDamage]: 8 });
		fight(...targets);
		expect(player.computeEnchantEP(Enchant.create({ effectId }))).toBe(damage * 8);
	});
});
