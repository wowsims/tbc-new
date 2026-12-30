import { Stat } from '@generated/proto/common';
import { Stats } from '@sim/proto/stats';
import { consumableOrderOf, orderedByEp } from '@sim/settings/consumables';
import type { SpecDefinition } from '@sim/spec_config';
import { makeIndividualSim } from '@testing/sim/individual_sim';
import { loadRealDatabase } from '@testing/sim/real_database';
import { expect, it, vi } from 'vitest';

import balance from './druid/balance/spec';
import feralBear from './druid/feralbear/spec';
import protectionPaladin from './paladin/protection/spec';
import rogue from './rogue/dps/spec';
import protectionWarrior from './warrior/protection/spec';

vi.mock('@sim/workers/worker_pool', async () => (await import('@testing/sim/worker_pool')).idleWorkerPool());

const MAJOR_ARMOR = 2662; // 120 armor
const GREATER_AGILITY = 368; // 12 agility

const setup = async (config: SpecDefinition<any>) => {
	const db = await loadRealDatabase();
	const { player } = await makeIndividualSim({ spec: config.spec, config });
	player.setTalentsString(config.defaults.talents.talentsString);
	player.setEpWeights(config.defaults.epWeights);
	return { db, player, epOf: (effectId: number) => player.computeEnchantEP(db.getEnchantsByEffectId(effectId)[0]) };
};

it('rates the armor of an enchant below agility for a bear, and again after a talent change', async () => {
	const { player, epOf } = await setup(feralBear);

	expect(epOf(MAJOR_ARMOR)).toBeCloseTo((120 * 0.135) / 5.5);
	expect(epOf(MAJOR_ARMOR)).toBeLessThan(epOf(GREATER_AGILITY));

	player.setTalentsString('');
	expect(epOf(MAJOR_ARMOR)).toBeCloseTo((120 * 0.135) / 5);
});

it("orders a bear's armor elixir by the armor it gives, and again after a talent change", async () => {
	const [SUPERIOR_DEFENSE, IRONSKIN] = [13445, 32068]; // 450 armor, 30 resilience
	const { db, player } = await setup(feralBear);
	const ordered = () => orderedByEp([SUPERIOR_DEFENSE, IRONSKIN], id => db.getConsumable(id)!, consumableOrderOf(player));

	expect(ordered()).toEqual([IRONSKIN, SUPERIOR_DEFENSE]);

	// Without Thick Hide item armor counts less, and the armor of an elixir is worth more of it.
	player.setTalentsString('');
	expect(ordered()).toEqual([SUPERIOR_DEFENSE, IRONSKIN]);
});

it.each<[string, SpecDefinition<any>, number]>([
	['a warrior with 5 points in Toughness', protectionWarrior, 1.1],
	['a paladin with 5 points in Toughness', protectionPaladin, 1.1],
	['a druid in Moonkin Form', balance, 5],
	['a rogue, whose items keep their armor', rogue, 1],
])('rates the armor of an enchant as it counts for %s', async (_name, config, factor) => {
	const { player, epOf } = await setup(config);
	player.setEpWeights(Stats.fromMap({ [Stat.StatBonusArmor]: 0.1 }));

	expect(epOf(MAJOR_ARMOR)).toBeCloseTo(12 / factor);
});
