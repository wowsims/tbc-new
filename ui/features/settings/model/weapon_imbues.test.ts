import { Spec, TristateEffect } from '@generated/proto/common';
import { ShamanImbue } from '@generated/proto/shaman';
import type { Player } from '@sim/player/player';
import { expect, it } from 'vitest';

import { offersMHImbue, offersOHImbue } from './consumables';

const { NoImbue, WindfuryWeapon } = ShamanImbue;

const offered = (spec: Spec, imbueMh: ShamanImbue, imbueOh: ShamanImbue, weapons = [true, true]) => {
	const player = {
		getSpec: () => spec,
		getSpecOptions: () => ({ classOptions: { imbueMh }, imbueOh }),
		getParty: () => ({ getBuffs: () => ({ windfuryTotem: TristateEffect.TristateEffectMissing }) }),
		getGear: () => ({ hasMHWeapon: () => weapons[0], hasOHWeapon: () => weapons[1] }),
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

// A field that stays in view behind a shield would clear the stone in place of putting it aside.
it('offers nothing for a hand without a weapon', () => {
	expect(offered(Spec.SpecEnhancementShaman, NoImbue, NoImbue, [true, false])).toEqual([true, false]);
	expect(offered(Spec.SpecEnhancementShaman, NoImbue, NoImbue, [false, false])).toEqual([false, false]);
});
