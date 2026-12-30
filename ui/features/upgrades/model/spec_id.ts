import { Spec } from '@generated/proto/common';
import type { Player } from '@sim/player/player';

import type { SpecId } from './engine/types';

const SPEC_ID_BY_RANKED_SPEC: Partial<Record<Spec, SpecId>> = {
	[Spec.SpecBalanceDruid]: 'balance',
	[Spec.SpecFeralCatDruid]: 'feral',
	[Spec.SpecHunter]: 'hunter',
	[Spec.SpecMage]: 'mage',
	[Spec.SpecRetributionPaladin]: 'ret',
	[Spec.SpecDpsPriest]: 'shadow',
	[Spec.SpecRogue]: 'rogue',
	[Spec.SpecElementalShaman]: 'ele',
	[Spec.SpecEnhancementShaman]: 'enh',
	[Spec.SpecWarlock]: 'warlock',
	[Spec.SpecDpsWarrior]: 'warrior',
};

const RANKED_SPEC_BY_SPEC_ID = Object.fromEntries(Object.entries(SPEC_ID_BY_RANKED_SPEC).map(([spec, specId]) => [specId, Number(spec)]));

export const specIdFor = (spec: Spec): SpecId | undefined => SPEC_ID_BY_RANKED_SPEC[spec];

export const protoSpecFor = (specId: SpecId): Spec => RANKED_SPEC_BY_SPEC_ID[specId] as Spec;

export const shouldShowUpgradesTab = (player: Player<any>): boolean => specIdFor(player.getSpec()) !== undefined;
