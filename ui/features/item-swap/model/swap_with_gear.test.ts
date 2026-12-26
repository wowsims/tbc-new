import { ConsumesSpec, GemColor, HandType, ItemSlot, ItemType, Spec } from '@generated/proto/common';
import { EnhancementShaman_Options, ShamanImbue } from '@generated/proto/shaman';
import { UIGem, UIItem } from '@generated/proto/ui';
import type { Player } from '@sim/player/player';
import { EquippedItem } from '@sim/proto/equipped_item';
import { Gear, ItemSwapGear } from '@sim/proto/gear';
import { ADAMANTITE_SHARPENING_STONE_ID, ADAMANTITE_WEIGHTSTONE_ID } from '@sim/proto/utils';
import { makeIndividualSim, serveDatabase } from '@testing/sim/individual_sim';
import { MACE, swapSet, swapWeaponIds, SWORD, weaponsDatabase } from '@testing/sim/weapons';
import { makeEquipmentSpec } from '@testing/storybook/fixtures/protos';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { swapWithGear } from './swap_with_gear';

vi.mock('@sim/workers/worker_pool', async () => (await import('@testing/sim/worker_pool')).idleWorkerPool());

beforeAll(() => serveDatabase(weaponsDatabase()));

const WEAPON_SLOTS = [ItemSlot.ItemSlotMainHand, ItemSlot.ItemSlotOffHand];

const swordAndMaceWithSwapMace = async () => {
	const { sim, player } = await makeIndividualSim();
	player.setGear(sim.db.lookupEquipmentSpec(makeEquipmentSpec({ [ItemSlot.ItemSlotMainHand]: { id: SWORD }, [ItemSlot.ItemSlotOffHand]: { id: MACE } })));
	player.itemSwapSettings.setItemSwapSettings(true, sim.db.lookupItemSwap(swapSet({ mainHand: MACE })));
	return { player, wornIds: () => WEAPON_SLOTS.map(slot => player.getEquippedItem(slot)?.item.id) };
};

describe('swapWithGear', () => {
	it('exchanges the items of the given slots with the swap set, an empty slot included', async () => {
		const { player, wornIds } = await swordAndMaceWithSwapMace();

		swapWithGear(player, WEAPON_SLOTS);

		expect(wornIds()).toEqual([MACE, undefined]);
		expect(swapWeaponIds(player)).toEqual([SWORD, MACE]);
	});

	it('leaves a slot it was not given', async () => {
		const { player, wornIds } = await swordAndMaceWithSwapMace();

		swapWithGear(player, [ItemSlot.ItemSlotMainHand]);

		expect(wornIds()).toEqual([MACE, MACE]);
		expect(swapWeaponIds(player)).toEqual([SWORD, undefined]);
	});

	// The sim's own swap leaves the other slots alone too.
	it("leaves the gem of a worn item that a swap weapon's unique gem matches, and swaps back to where it was", async () => {
		const { player } = await makeIndividualSim();
		const uniqueGem = UIGem.create({ id: 9, unique: true, color: GemColor.GemColorRed });
		const socketed = (id: number, type: ItemType) =>
			new EquippedItem({
				item: UIItem.create({ id, type, handType: HandType.HandTypeOneHand, gemSockets: [GemColor.GemColorRed], scalingOptions: { 0: { ilvl: 60 } } }),
				gems: [uniqueGem],
			});
		player.setGear(
			new Gear({
				[ItemSlot.ItemSlotHead]: socketed(3, ItemType.ItemTypeHead),
				[ItemSlot.ItemSlotOffHand]: socketed(4, ItemType.ItemTypeWeapon).removeAllGems(),
			}),
		);
		player.itemSwapSettings.setItemSwapSettings(true, new ItemSwapGear({ [ItemSlot.ItemSlotMainHand]: socketed(5, ItemType.ItemTypeWeapon) }));
		const itemsOf = (gear: Gear | ItemSwapGear) =>
			[ItemSlot.ItemSlotHead, ...WEAPON_SLOTS].map(slot => [gear.getEquippedItem(slot)?.id, gear.getEquippedItem(slot)?.gems[0]?.id]);
		const sets = () => [itemsOf(player.getGear()), itemsOf(player.itemSwapSettings.getGear())];
		const before = sets();
		const none = [undefined, undefined];

		swapWithGear(player, WEAPON_SLOTS);
		expect(sets()).toEqual([
			[[3, 9], [5, 9], none],
			[none, none, [4, undefined]],
		]);

		swapWithGear(player, WEAPON_SLOTS);
		expect(sets()).toEqual(before);
	});

	it('moves each stone with its weapon, also to a hand the other set leaves empty', async () => {
		const { player } = await swordAndMaceWithSwapMace();
		const stones = () => {
			const { mhImbueId, ohImbueId, swapMhImbueId, swapOhImbueId } = player.getConsumes();
			return [mhImbueId, ohImbueId, swapMhImbueId, swapOhImbueId];
		};
		player.setConsumes(ConsumesSpec.create({ mhImbueId: ADAMANTITE_SHARPENING_STONE_ID, ohImbueId: ADAMANTITE_WEIGHTSTONE_ID, foodId: 9 }));

		swapWithGear(player, WEAPON_SLOTS);
		expect(stones()).toEqual([0, 0, ADAMANTITE_SHARPENING_STONE_ID, ADAMANTITE_WEIGHTSTONE_ID]);
		expect(player.getConsumes().foodId).toBe(9);

		swapWithGear(player, [ItemSlot.ItemSlotMainHand]);
		expect(stones()).toEqual([ADAMANTITE_SHARPENING_STONE_ID, 0, 0, ADAMANTITE_WEIGHTSTONE_ID]);
	});

	it("moves the enhancement shaman's imbues with their weapons too, so a stone does not end up under one", async () => {
		const { sim, player } = await makeIndividualSim({ spec: Spec.SpecEnhancementShaman });
		player.itemSwapSettings.setItemSwapSettings(true, sim.db.lookupItemSwap(swapSet({ mainHand: MACE })));
		const shaman = player as Player<Spec.SpecEnhancementShaman>;
		const { NoImbue, WindfuryWeapon, FlametongueWeapon } = ShamanImbue;
		const imbues = () => {
			const { classOptions, imbueOh, imbueOhSwap } = shaman.getSpecOptions();
			return [classOptions?.imbueMh, imbueOh, classOptions?.imbueMhSwap, imbueOhSwap];
		};
		shaman.setSpecOptions(EnhancementShaman_Options.create({ classOptions: { imbueMh: WindfuryWeapon }, imbueOh: FlametongueWeapon }));
		player.setConsumes(ConsumesSpec.create({ swapMhImbueId: ADAMANTITE_WEIGHTSTONE_ID }));

		swapWithGear(player, WEAPON_SLOTS);
		expect(imbues()).toEqual([NoImbue, NoImbue, WindfuryWeapon, FlametongueWeapon]);
		expect(player.getConsumes()).toMatchObject({ mhImbueId: ADAMANTITE_WEIGHTSTONE_ID, swapMhImbueId: 0 });

		swapWithGear(player, [ItemSlot.ItemSlotOffHand]);
		expect(imbues()).toEqual([NoImbue, FlametongueWeapon, WindfuryWeapon, NoImbue]);
	});
});
