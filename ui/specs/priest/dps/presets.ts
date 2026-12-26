import * as PresetUtils from '@app/preset_utils';
import * as Consumables from '@features/settings/model/consumables_auto_gen';
import {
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
import { DpsPriest_Options as Options } from '@generated/proto/priest';
import { SavedTalents } from '@generated/proto/ui';
import { Stats } from '@sim/proto/stats';
import { defaultImprovedShadowBoltSettings, defaultRaidBuffMajorDamageCooldowns } from '@sim/proto/utils';

import DefaultApl from './apls/default.apl.json';
import P1Gear from './gear_sets/p1.gear.json';
import P2Gear from './gear_sets/p2.gear.json';
import P3Gear from './gear_sets/p3.gear.json';
import PreRaidGear from './gear_sets/pre_raid.gear.json';

// Preset options for this spec.
// Eventually we will import these values for the raid sim too, so its good to
// keep them in a separate file.
export const PRE_RAID_PRESET = PresetUtils.makePresetGear('Pre Raid Preset', PreRaidGear);
export const P1_PRESET = PresetUtils.makePresetGear('P1 Preset', P1Gear);
export const P2_PRESET = PresetUtils.makePresetGear('P2 Preset', P2Gear);
export const P3_PRESET = PresetUtils.makePresetGear('P3 Preset', P3Gear);

export const ROTATION_PRESET_DEFAULT = PresetUtils.makePresetAPLRotation('Default', DefaultApl);

// Preset options for EP weights
export const P1_EP_PRESET = PresetUtils.makePresetEpWeights(
	'P1',
	Stats.fromMap(
		{
			[Stat.StatIntellect]: 0.06,
			[Stat.StatSpirit]: 0.12,
			[Stat.StatSpellDamage]: 1.0,
			[Stat.StatShadowDamage]: 1.0,
			[Stat.StatSpellHitRating]: 1.18,
			[Stat.StatSpellCritRating]: 0.18,
			[Stat.StatSpellHasteRating]: 0.69,
			[Stat.StatMP5]: 0.05,
		},
		{
			[PseudoStat.PseudoStatSchoolHitPercentShadow]: 1.15,
		},
	),
);

export const P3_EP_PRESET = PresetUtils.makePresetEpWeights(
	'P3',
	Stats.fromMap(
		{
			[Stat.StatIntellect]: 0.06,
			[Stat.StatSpirit]: 0.11,
			[Stat.StatSpellDamage]: 1.0,
			[Stat.StatShadowDamage]: 1.0,
			[Stat.StatSpellHitRating]: 1.35,
			[Stat.StatSpellCritRating]: 0.19,
			[Stat.StatSpellHasteRating]: 0.88,
			[Stat.StatMP5]: 0.01,
		},
		{
			[PseudoStat.PseudoStatSchoolHitPercentShadow]: 1.41,
		},
	),
);

// Default talents. Uses the wowhead calculator format, make the talents on
// https://www.wowhead.com/tbc/talent-calc/priest and copy the numbers in the url.
export const StandardTalents = {
	name: 'Shadow',
	data: SavedTalents.create({
		talentsString: '500230013--503250510240103051451',
	}),
};

export const DefaultOptions = Options.create({
	classOptions: {
		preShadowform: true,
	},
});

export const DefaultConsumables = ConsumesSpec.create({
	flaskId: Consumables.FlaskOfPureDeath.id,
	foodId: Consumables.BlackenedBasilisk.id,
	conjuredId: Consumables.DemonicRune.id,
	mhImbueId: Consumables.SuperiorWizardOil.id,
	offensivePotId: Consumables.DestructionPotion.id,
});

export const DefaultRaidBuffs = RaidBuffs.create({
	...defaultRaidBuffMajorDamageCooldowns(),
	arcaneBrilliance: true,
	giftOfTheWild: TristateEffect.TristateEffectImproved,
	powerWordFortitude: TristateEffect.TristateEffectImproved,
	divineSpirit: TristateEffect.TristateEffectImproved,
});

export const DefaultPartyBuffs = PartyBuffs.create({
	manaSpringTotem: TristateEffect.TristateEffectRegular,
	wrathOfAirTotem: TristateEffect.TristateEffectImproved,
	eyeOfTheNight: true,
	chainOfTheTwilightOwl: true,
	drums: Drums.LesserDrumsOfBattle,
});

export const DefaultIndividualBuffs = IndividualBuffs.create({
	blessingOfKings: true,
	blessingOfWisdom: TristateEffect.TristateEffectImproved,
	shadowPriestDps: 0,
});

export const DefaultDebuffs = Debuffs.create({
	improvedSealOfTheCrusader: TristateEffect.TristateEffectImproved,
	judgementOfWisdom: true,
	misery: false,
	shadowWeaving: false,
	faerieFire: TristateEffect.TristateEffectImproved,
	shadowEmbrace: true,
	curseOfElements: TristateEffect.TristateEffectImproved,
	exposeArmor: TristateEffect.TristateEffectImproved,
	...defaultImprovedShadowBoltSettings(),
});

export const OtherDefaults = {
	race: Race.RaceTroll,
	channelClipDelay: 100,
	channelClipDelayMax: 250,
	distanceFromTarget: 20,
	profession1: Profession.Enchanting,
	profession2: Profession.Tailoring,
};
