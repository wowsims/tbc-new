import { ItemSlot, Spec, TristateEffect } from '@generated/proto/common';
import { ShamanImbue } from '@generated/proto/shaman';
import type { Player } from '@sim/player/player';
import { expect, it } from 'vitest';

import { offersMHImbue, offersOHImbue } from './consumables';

const { NoImbue, WindfuryWeapon } = ShamanImbue;

const offered = (spec: Spec, imbueMh: ShamanImbue, imbueOh: ShamanImbue) => {
	const player = {
		getSpec: () => spec,
		getSpecOptions: () => ({ classOptions: { imbueMh }, imbueOh }),
		getParty: () => ({ getBuffs: () => ({ windfuryTotem: TristateEffect.TristateEffectMissing }) }),
		getGear: () => ({ getEquippedItem: (slot: ItemSlot) => (slot === ItemSlot.ItemSlotOffHand ? { item: { weaponSpeed: 2.6 } } : null) }),
	} as unknown as Player<any>;
	return [offersMHImbue(player), offersOHImbue(player)];
};

// A weapon holds one temporary enchant.
it("offers no stone for a weapon with the enhancement shaman's own imbue", () => {
	expect(offered(Spec.SpecEnhancementShaman, NoImbue, NoImbue)).toEqual([true, true]);
	expect(offered(Spec.SpecEnhancementShaman, WindfuryWeapon, NoImbue)).toEqual([false, true]);
	expect(offered(Spec.SpecEnhancementShaman, NoImbue, WindfuryWeapon)).toEqual([true, false]);
	expect(offered(Spec.SpecEnhancementShaman, WindfuryWeapon, WindfuryWeapon)).toEqual([false, false]);
});

// The sim gives an elemental shaman no imbue of its own, so its oil stays.
it('offers an elemental shaman an oil whatever its options name', () => {
	expect(offered(Spec.SpecElementalShaman, WindfuryWeapon, NoImbue)).toEqual([true, true]);
});
