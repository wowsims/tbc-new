import { Class, Spec } from '@generated/proto/common';
import type { Player } from '@sim/player/player';

// Whether a list offers an action or value kind: the `includeIf` conditions of the kind tables.
type Offers = (player: Player<any>, isPrepull: boolean) => boolean;

export const inCombat: Offers = (_player, isPrepull) => !isPrepull;
export const onlyPrepull: Offers = (_player, isPrepull) => isPrepull;

export const inCombatFor =
	(offers: (player: Player<any>) => boolean): Offers =>
	(player, isPrepull) =>
		!isPrepull && offers(player);

export const hasManaInCombat = inCombatFor(player => ![Class.ClassRogue, Class.ClassWarrior].includes(player.getClass()));
export const isWarlockInCombat = inCombatFor(player => player.getSpec() === Spec.SpecWarlock);

const isFeral = (player: Player<any>) => [Spec.SpecFeralCatDruid, Spec.SpecFeralBearDruid].includes(player.getSpec());

// These read the spec before the list. The VS Code panel's stand-in player has no spec, and the panel offers a kind
// whose condition throws, so its pre-pull list offers them too.
export const hasRageInCombat: Offers = (player, isPrepull) => (isFeral(player) || player.getClass() === Class.ClassWarrior) && !isPrepull;
export const hasEnergyInCombat: Offers = (player, isPrepull) => (isFeral(player) || player.getClass() === Class.ClassRogue) && !isPrepull;
export const usesAutoAttacksInCombat: Offers = (player, isPrepull) =>
	![Spec.SpecBalanceDruid, Spec.SpecElementalShaman].includes(player.getSpec()) &&
	![Class.ClassMage, Class.ClassPriest, Class.ClassWarlock].includes(player.getClass()) &&
	!isPrepull;
