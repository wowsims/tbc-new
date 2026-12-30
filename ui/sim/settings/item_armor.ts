import { Spec, Stat } from '@generated/proto/common';
import type { DruidTalents } from '@generated/proto/druid';
import type { PaladinTalents } from '@generated/proto/paladin';
import type { WarriorTalents } from '@generated/proto/warrior';

import type { Player } from '../player/player';
import type { SpecTalents } from '../proto/spec_types';
import type { Stats } from '../proto/stats';

// Dire Bear Form (9635) and Moonkin Form (24905) give 400% more.
const FORM_FACTOR = 5;

const thickHide = ({ thickHide }: DruidTalents) => [1, 1.04, 1.07, 1.1][thickHide];
const toughness = ({ toughness }: PaladinTalents | WarriorTalents) => 1 + 0.02 * toughness;

const itemArmorFactors: { [SpecType in Spec]?: (talents: SpecTalents<SpecType>) => number } = {
	[Spec.SpecBalanceDruid]: talents => (talents.moonkinForm ? FORM_FACTOR : 1) * thickHide(talents),
	[Spec.SpecFeralBearDruid]: talents => FORM_FACTOR * thickHide(talents),
	[Spec.SpecFeralCatDruid]: thickHide,
	[Spec.SpecRestorationDruid]: thickHide,
	[Spec.SpecHolyPaladin]: toughness,
	[Spec.SpecProtectionPaladin]: toughness,
	[Spec.SpecRetributionPaladin]: toughness,
	[Spec.SpecDpsWarrior]: toughness,
	[Spec.SpecProtectionWarrior]: toughness,
};

/** How many times the armor of items counts in the form the player's spec fights in and with their talents. */
export const itemArmorFactor = <SpecType extends Spec>(player: Player<SpecType>): number => itemArmorFactors[player.getSpec()]?.(player.getTalents()) ?? 1;

/**
 * The stats of an enchant or a consumable with their armor as the item armor of the same worth, which the armor weights
 * are for. In TBC a form or talent raises the armor of items alone (`scaleItemStats` in the sim), in Forever that of
 * enchants too.
 */
export const armorAsItemArmor = (stats: Stats, factor: number): Stats =>
	stats.withStat(Stat.StatArmor, stats.getStat(Stat.StatArmor) / factor).withStat(Stat.StatBonusArmor, stats.getStat(Stat.StatBonusArmor) / factor);
