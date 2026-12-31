import { ConsumesSpec, ItemSlot, Profession, ShattrathFaction } from '@generated/proto/common';
import { Mage } from '@generated/proto/mage';
import { SavedSettings } from '@generated/proto/ui';
import { DpsWarrior_Options } from '@generated/proto/warrior';
import { fromJsonLenient } from '@sim/proto/lenient_json';
import { ADAMANTITE_SHARPENING_STONE_ID, ADAMANTITE_WEIGHTSTONE_ID } from '@sim/proto/utils';
import { makeIndividualSim, serveDatabase } from '@testing/sim/individual_sim';
import { MACE, swapSet, swapWeaponIds, SWORD, weaponsDatabase } from '@testing/sim/weapons';
import { makeEquipmentSpec } from '@testing/storybook/fixtures/protos';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { applySavedSettings, readSavedSettings } from './saved_settings';

vi.mock('@sim/workers/worker_pool', async () => (await import('@testing/sim/worker_pool')).idleWorkerPool());

beforeAll(() => serveDatabase(weaponsDatabase()));

describe('applySavedSettings', () => {
	it("keeps the swap stones for the entry's swap weapons when the live swap set has none", async () => {
		const { player, host } = await makeIndividualSim();

		applySavedSettings(
			host,
			SavedSettings.create({
				enableItemSwap: true,
				itemSwap: swapSet({ mainHand: SWORD, offHand: MACE }),
				consumables: ConsumesSpec.create({ swapMhImbueId: ADAMANTITE_SHARPENING_STONE_ID, swapOhImbueId: ADAMANTITE_WEIGHTSTONE_ID }),
			}),
		);

		expect(player.itemSwapSettings.getEnableItemSwap()).toBe(true);
		expect(swapWeaponIds(player)).toEqual([SWORD, MACE]);
		expect([player.getConsumes().swapMhImbueId, player.getConsumes().swapOhImbueId]).toEqual([ADAMANTITE_SHARPENING_STONE_ID, ADAMANTITE_WEIGHTSTONE_ID]);
	});

	it("matches each stone to its weapon: the swap hand to the entry's swap weapon, the main hand to the gear", async () => {
		const { sim, player, host } = await makeIndividualSim();
		player.setGear(sim.db.lookupEquipmentSpec(makeEquipmentSpec({ [ItemSlot.ItemSlotMainHand]: { id: MACE } })));
		player.itemSwapSettings.setItemSwapSettings(true, sim.db.lookupItemSwap(swapSet({ mainHand: SWORD })));
		player.setConsumes(ConsumesSpec.create({ mhImbueId: ADAMANTITE_WEIGHTSTONE_ID, swapMhImbueId: ADAMANTITE_SHARPENING_STONE_ID }));

		applySavedSettings(
			host,
			SavedSettings.create({
				enableItemSwap: true,
				itemSwap: swapSet({ mainHand: MACE }),
				consumables: ConsumesSpec.create({ mhImbueId: ADAMANTITE_SHARPENING_STONE_ID, swapMhImbueId: ADAMANTITE_SHARPENING_STONE_ID }),
			}),
		);

		expect(swapWeaponIds(player)).toEqual([MACE, undefined]);
		expect([player.getConsumes().mhImbueId, player.getConsumes().swapMhImbueId]).toEqual([ADAMANTITE_WEIGHTSTONE_ID, ADAMANTITE_WEIGHTSTONE_ID]);
	});

	it('writes nothing for an entry the player has loaded already, so the last result stays up to date', async () => {
		const { sim, host } = await makeIndividualSim();
		const entry = SavedSettings.create({
			enableItemSwap: true,
			itemSwap: swapSet({ mainHand: SWORD }),
			consumables: ConsumesSpec.create({ flaskId: 22854 }),
		});
		applySavedSettings(host, entry);

		const loaded = sim.store.getState();
		applySavedSettings(host, entry);
		expect(sim.store.getState()).toBe(loaded);
	});
});

describe('saved settings professions', () => {
	it('keeps the live slots for an entry with the live professions, and fills them in order for any other', async () => {
		const { player, host } = await makeIndividualSim();
		const slots = () => [player.getProfession1(), player.getProfession2()];
		player.setProfession1(Profession.ProfessionUnknown);
		player.setProfession2(Profession.Engineering);

		applySavedSettings(host, readSavedSettings(host));
		expect(slots()).toEqual([Profession.ProfessionUnknown, Profession.Engineering]);

		applySavedSettings(host, SavedSettings.create({ professions: [Profession.Tailoring] }));
		expect(slots()).toEqual([Profession.Tailoring, Profession.ProfessionUnknown]);
	});
});

it('a saved character keeps its Shattrath faction, and one saved without it is Aldor', async () => {
	const { player, host } = await makeIndividualSim();
	player.setShattFaction(ShattrathFaction.ShattrathFactionScryer);
	const stored = fromJsonLenient(SavedSettings, SavedSettings.toJson(readSavedSettings(host)));

	applySavedSettings(host, SavedSettings.create());
	expect(player.getShattFaction()).toBe(ShattrathFaction.ShattrathFactionAldor);

	applySavedSettings(host, stored);
	expect(player.getShattFaction()).toBe(ShattrathFaction.ShattrathFactionScryer);
});

describe('saved settings spec options', () => {
	const rage = (startingRage: number) => DpsWarrior_Options.create({ classOptions: { startingRage } });

	it('loads the spec options an entry was saved with, through storage', async () => {
		const { player, host } = await makeIndividualSim();
		player.setSpecOptions(rage(50));
		const stored = fromJsonLenient(SavedSettings, SavedSettings.toJson(readSavedSettings(host)));
		player.setSpecOptions(rage(0));

		applySavedSettings(host, stored);

		expect(player.getSpecOptions()).toEqual(rage(50));
	});

	it('keeps the live spec options for an entry saved without them, or with another spec’s', async () => {
		const { player, host } = await makeIndividualSim();
		player.setSpecOptions(rage(50));

		applySavedSettings(host, SavedSettings.create());
		applySavedSettings(host, SavedSettings.create({ spec: { oneofKind: 'mage', mage: Mage.create({ options: {} }) } }));

		expect(player.getSpecOptions()).toEqual(rage(50));
	});

	it('keeps the live class options for an entry whose spec options carry none', async () => {
		const { player, host } = await makeIndividualSim();
		player.setSpecOptions(rage(50));

		applySavedSettings(host, fromJsonLenient(SavedSettings, { dpsWarrior: { options: {} } }));

		expect(player.getSpecOptions()).toEqual(rage(50));
	});
});
