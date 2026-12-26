import * as PresetUtils from '@app/preset_utils';
import * as Consumables from '@features/settings/model/consumables_auto_gen';
import {
	Class,
	ConsumesSpec,
	Debuffs,
	Drums,
	IndividualBuffs,
	PartyBuffs,
	Profession,
	PseudoStat,
	Race,
	RaidBuffs,
	Stat,
	TristateEffect,
} from '@generated/proto/common';
import { ElementalShaman_Options as ElementalShamanOptions } from '@generated/proto/shaman';
import { SavedTalents } from '@generated/proto/ui';
import { Stats } from '@sim/proto/stats';
import { defaultRaidBuffMajorDamageCooldowns } from '@sim/proto/utils';
import { Encounter } from '@sim/raid/encounter';

import DefaultApl from './apls/default.apl.json';
import P1AllianceGear from './gear_sets/p1_a.gear.json';
import P1HordeGear from './gear_sets/p1_h.gear.json';
import P2Gear from './gear_sets/p2.gear.json';
import P3Gear from './gear_sets/p3.gear.json';
import P4Gear from './gear_sets/p4.gear.json';
import P5Gear from './gear_sets/p5.gear.json';
import PreraidGear from './gear_sets/preraid.gear.json';

// Preset options for this spec.
// Eventually we will import these values for the raid sim too, so its good to
// keep them in a separate file.

export const PRERAID_PRESET = PresetUtils.makePresetGear('Pre-Raid', PreraidGear);
export const P1_PRESET_A = PresetUtils.makePresetGear('Phase 1 (A)', P1AllianceGear);
export const P1_PRESET_H = PresetUtils.makePresetGear('Phase 1 (H)', P1HordeGear);
export const P2_PRESET = PresetUtils.makePresetGear('Phase 2', P2Gear);
export const P3_PRESET = PresetUtils.makePresetGear('Phase 3', P3Gear);
export const P4_PRESET = PresetUtils.makePresetGear('Phase 4', P4Gear);
export const P5_PRESET = PresetUtils.makePresetGear('Phase 5', P5Gear);

export const ROTATION_PRESET_DEFAULT = PresetUtils.makePresetAPLRotation('Default', DefaultApl);

// Preset options for EP weights
export const EP_PRESET_DEFAULT = PresetUtils.makePresetEpWeights(
	'Default',
	Stats.fromMap(
		{
			[Stat.StatIntellect]: 0.25,
			[Stat.StatSpellDamage]: 1.0,
			[Stat.StatNatureDamage]: 1.0,
			[Stat.StatSpellCritRating]: 0.85,
			[Stat.StatSpellHasteRating]: 1.18,
			[Stat.StatSpellHitRating]: 2.12,
			[Stat.StatMP5]: 0,
		},
		{
			[PseudoStat.PseudoStatSchoolHitPercentNature]: 2.12,
		},
	),
);

// https://wowhead.com/tbc/talent-calc and copy the numbers in the url.
export const StandardTalents = {
	name: 'Default',
	data: SavedTalents.create({
		talentsString: '55003105100213351051--05105301005',
	}),
};

export const DefaultOptions = ElementalShamanOptions.create({
	classOptions: {
		shieldProcrate: 0,
	},
});

export const OtherDefaults = {
	distanceFromTarget: 20,
	profession1: Profession.Leatherworking,
	profession2: Profession.Enchanting,
	race: Race.RaceDraenei,
};

export const DefaultRaidBuffs = RaidBuffs.create({
	...defaultRaidBuffMajorDamageCooldowns(Class.ClassShaman),
	arcaneBrilliance: true,
	giftOfTheWild: TristateEffect.TristateEffectImproved,
	powerWordFortitude: TristateEffect.TristateEffectImproved,
	divineSpirit: TristateEffect.TristateEffectImproved,
});

export const DefaultPartyBuffs = PartyBuffs.create({
	moonkinAura: TristateEffect.TristateEffectImproved,
	chainOfTheTwilightOwl: true,
	eyeOfTheNight: true,
});

export const DefaultIndividualBuffs = IndividualBuffs.create({
	blessingOfKings: true,
	blessingOfWisdom: TristateEffect.TristateEffectImproved,
	shadowPriestDps: 800,
});

export const DefaultDebuffs = Debuffs.create({
	bloodFrenzy: true,
	curseOfElements: TristateEffect.TristateEffectImproved,
	curseOfRecklessness: true,
	exposeArmor: TristateEffect.TristateEffectImproved,
	faerieFire: TristateEffect.TristateEffectImproved,
	giftOfArthas: true,
	huntersMark: TristateEffect.TristateEffectImproved,
	improvedSealOfTheCrusader: TristateEffect.TristateEffectImproved,
	judgementOfWisdom: true,
	mangle: true,
	misery: true,
	sunderArmor: true,
});

export const DefaultConsumables = ConsumesSpec.create({
	conjuredId: Consumables.DemonicRune.id,
	drumsId: Drums.LesserDrumsOfBattle,
	flaskId: Consumables.FlaskOfBlindingLight.id,
	foodId: Consumables.BlackenedBasilisk.id,
	mhImbueId: Consumables.BrilliantWizardOil.id,
	offensivePotId: Consumables.DestructionPotion.id,
});

const ENCOUNTER_SINGLE_TARGET = PresetUtils.makePresetEncounter('Single Target Dummy', Encounter.defaultEncounterProto());

export const P1_PRESET_BUILD_DEFAULT = PresetUtils.makePresetBuild('Default', {
	talents: StandardTalents,
	rotation: ROTATION_PRESET_DEFAULT,
	encounter: ENCOUNTER_SINGLE_TARGET,
	epWeights: EP_PRESET_DEFAULT,
});
