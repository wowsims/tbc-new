import { APLRotation } from '@generated/proto/apl';
import { ConsumesSpec, Debuffs, EquipmentSpec, IndividualBuffs, ItemSlot, PartyBuffs, RaidBuffs, ShattrathFaction, Spec } from '@generated/proto/common';
import { SavedTalents } from '@generated/proto/ui';
import { Stats } from '@sim/proto/stats';
import { makeIndividualSim, serveDatabase } from '@testing/sim/individual_sim';
import { swapSet, SWORD, weaponsDatabase } from '@testing/sim/weapons';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { applyIndividualDefaults, type DefaultsHost } from './apply_defaults';

vi.mock('@sim/workers/worker_pool', async () => (await import('@testing/sim/worker_pool')).idleWorkerPool());

beforeAll(() => serveDatabase(weaponsDatabase()));

// A page whose defaults are empty, and its Restore Defaults.
const setup = async () => {
	const defaults = {
		gear: EquipmentSpec.create(),
		consumables: ConsumesSpec.create(),
		talents: SavedTalents.create(),
		specOptions: {},
		individualBuffs: IndividualBuffs.create(),
		partyBuffs: PartyBuffs.create(),
		raidBuffs: RaidBuffs.create(),
		debuffs: Debuffs.create(),
		epWeights: new Stats(),
	};
	const config = { autoRotation: () => APLRotation.create(), epStats: [], presets: { epWeights: [] }, defaults };
	const { sim, host, player } = await makeIndividualSim({ spec: Spec.SpecDpsWarrior, config });
	const stub = { applyDefaults: () => {} };
	const defaultsHost = Object.assign(host, { statWeightActionSettings: stub, statSweepSettings: stub }) as unknown as DefaultsHost<any>;
	return { sim, player, restoreDefaults: () => applyIndividualDefaults(defaultsHost) };
};

describe('Restore Defaults', () => {
	it('turns the item swap off with an empty swap set where the spec has none', async () => {
		const { sim, player, restoreDefaults } = await setup();
		player.itemSwapSettings.setItemSwapSettings(true, sim.db.lookupItemSwap(swapSet({ mainHand: SWORD })));
		expect(player.itemSwapSettings.getItem(ItemSlot.ItemSlotMainHand)?.item.id).toBe(SWORD);

		restoreDefaults();

		expect(player.itemSwapSettings.getEnableItemSwap()).toBe(false);
		expect(player.itemSwapSettings.getItem(ItemSlot.ItemSlotMainHand)).toBeNull();
	});

	it('goes back to the Aldor', async () => {
		const { player, restoreDefaults } = await setup();
		player.setShattFaction(ShattrathFaction.ShattrathFactionScryer);

		restoreDefaults();

		expect(player.getShattFaction()).toBe(ShattrathFaction.ShattrathFactionAldor);
	});
});
