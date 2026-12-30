import { ItemSlot, PseudoStat, Spec, Stat } from '@generated/proto/common';
import { UIEnchant as Enchant } from '@generated/proto/ui';
import { describe, expect, it, vi } from 'vitest';

import { Stats } from '../proto/stats';
import { Player } from './player';

vi.mock('@sim/workers/worker_pool', async () => (await import('@testing/sim/worker_pool')).idleWorkerPool());

const weights = Stats.fromMap(
	{ [Stat.StatStrength]: 2 },
	{ [PseudoStat.PseudoStatMainHandDps]: 10, [PseudoStat.PseudoStatOffHandDps]: 4, [PseudoStat.PseudoStatRangedDps]: 3 },
);

const enchantEP = (enchant: Enchant, slot: ItemSlot, weaponSpeed: number, epWeights = weights) => {
	const player = Object.assign(Object.create(Player.prototype), {
		enchantEPCache: new Map(),
		getEpWeights: () => epWeights,
		getSpec: () => Spec.SpecHunter,
	}) as Player<any>;
	return player.computeEnchantEP(enchant, player.computeWeaponDamageEP(slot, weaponSpeed));
};

describe('Player.computeEnchantEP', () => {
	const striking = Enchant.create({ effectId: 1897, weaponDamage: 5 });

	it.each([
		['main hand', ItemSlot.ItemSlotMainHand, 10],
		['off hand', ItemSlot.ItemSlotOffHand, 4],
		['ranged', ItemSlot.ItemSlotRanged, 3],
	])('values flat weapon damage as the DPS it adds to the %s weapon at its speed', (_name, slot, weight) => {
		expect(enchantEP(striking, slot, 2.5)).toBeCloseTo((5 / 2.5) * weight);
	});

	it('adds the damage of each hit at the hand average hit weight', () => {
		const hitWeights = weights.withPseudoStat(PseudoStat.PseudoStatMainHandAverageHit, 3);
		expect(enchantEP(striking, ItemSlot.ItemSlotMainHand, 2.5, hitWeights)).toBeCloseTo((5 / 2.5) * 10 + 5 * 3);
	});

	it('adds the weapon damage on top of the stats', () => {
		const enchant = Enchant.create({ effectId: 2, weaponDamage: 5, stats: new Stats().withStat(Stat.StatStrength, 3).asProtoArray() });
		expect(enchantEP(enchant, ItemSlot.ItemSlotMainHand, 2.5)).toBeCloseTo(3 * 2 + (5 / 2.5) * 10);
	});

	it('gives weapon damage nothing without a weapon to read the speed off', () => {
		expect(enchantEP(striking, ItemSlot.ItemSlotMainHand, 0)).toBe(0);
	});
});
