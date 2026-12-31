import { ItemSlot, Stat } from '@generated/proto/common';
import { UIEnchant } from '@generated/proto/ui';
import { EquippedItem } from '@sim/proto/equipped_item';
import { Stats, UnitStat } from '@sim/proto/stats';
import { makeIndividualSim, serveDatabase } from '@testing/sim/individual_sim';
import { makeUIItem } from '@testing/storybook/fixtures/protos';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { isEnchantRelevantFor } from './enchant_relevance';

vi.mock('@sim/workers/worker_pool', async () => (await import('@testing/sim/worker_pool')).idleWorkerPool());

const statEnchant = (effectId: number, ...stats: Stat[]) =>
	UIEnchant.create({ effectId, stats: Stats.fromMap(Object.fromEntries(stats.map(stat => [stat, 3]))).asProtoArray() });

const spec = (epStats: Stat[], displayed: Stat[] = []) => ({ epStats, displayStats: displayed.map(UnitStat.fromStat) });
const melee = spec([Stat.StatStrength, Stat.StatAttackPower, Stat.StatStamina]);
const caster = spec([Stat.StatIntellect, Stat.StatSpellDamage]);

describe('isEnchantRelevantFor', () => {
	it('keeps an enchant granting a stat the spec weighs and drops one granting only stats it does not', () => {
		expect(isEnchantRelevantFor(statEnchant(1, Stat.StatStrength), melee)).toBe(true);
		expect(isEnchantRelevantFor(statEnchant(2, Stat.StatIntellect), melee)).toBe(false);
		expect(isEnchantRelevantFor(statEnchant(3, Stat.StatIntellect, Stat.StatStrength), melee)).toBe(true);
	});

	it('keeps an enchant that lists no stat, as a proc does', () => {
		expect(isEnchantRelevantFor(statEnchant(2673), caster)).toBe(true);
	});

	it('keeps stamina and health for a spec that weighs neither', () => {
		expect(isEnchantRelevantFor(statEnchant(2940, Stat.StatStamina), caster)).toBe(true);
		expect(isEnchantRelevantFor(statEnchant(2659, Stat.StatHealth), caster)).toBe(true);
	});

	it('keeps flat damage for a spec that weighs attack power', () => {
		expect(isEnchantRelevantFor(statEnchant(2929, Stat.StatPhysicalDamage), melee)).toBe(true);
		expect(isEnchantRelevantFor(statEnchant(2929, Stat.StatPhysicalDamage), caster)).toBe(false);
		const striking = UIEnchant.create({ effectId: 1897, weaponDamage: 5 });
		expect(isEnchantRelevantFor(striking, melee)).toBe(true);
		expect(isEnchantRelevantFor(striking, caster)).toBe(false);
	});

	it('keeps a resistance for a spec that weighs stamina or shows that resistance', () => {
		const fire = statEnchant(2619, Stat.StatFireResistance);
		expect(isEnchantRelevantFor(fire, melee)).toBe(true);
		expect(isEnchantRelevantFor(fire, caster)).toBe(false);
		expect(isEnchantRelevantFor(fire, spec(caster.epStats, [Stat.StatFireResistance]))).toBe(true);
	});
});

describe('Player.filterEnchantData', () => {
	beforeAll(() => serveDatabase());

	it('hides an enchant worth nothing to the spec, but for the one worn, until all are shown', async () => {
		const { sim, player } = await makeIndividualSim({ config: { autoRotation: () => undefined, ...melee, presets: { epWeights: [] } } });
		const strength = statEnchant(1, Stat.StatStrength);
		const intellect = statEnchant(2, Stat.StatIntellect);
		const item = makeUIItem();
		const listed = (worn: UIEnchant | null) =>
			player
				.filterEnchantData(
					[strength, intellect].map(enchant => ({ ...enchant, type: item.type })),
					enchant => enchant,
					ItemSlot.ItemSlotMainHand,
					new EquippedItem({ item, enchant: worn }),
				)
				.map(enchant => enchant.effectId);

		expect(listed(null)).toEqual([1]);
		expect(listed(intellect)).toEqual([1, 2]);
		sim.setFilters({ ...sim.getFilters(), showAllEnchants: true });
		expect(listed(null)).toEqual([1, 2]);
	});
});
