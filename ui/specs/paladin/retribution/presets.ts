import * as PresetUtils from '@app/preset_utils';
import * as Consumables from '@features/settings/model/consumables_auto_gen';
import { ReforgeSettings } from '@generated/proto/api';
import { APLRotation_Type } from '@generated/proto/apl';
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
	Spec,
	Stat,
	TristateEffect,
} from '@generated/proto/common';
import { PaladinAura, RetributionPaladin_Options as RetributionPaladinOptions, RetributionPaladin_Rotation as PaladinRotation } from '@generated/proto/paladin';
import { SavedTalents } from '@generated/proto/ui';
import { Phase } from '@sim/constants/other';
import { Stats } from '@sim/proto/stats';
import { defaultExposeWeaknessSettings } from '@sim/proto/utils';

import DefaultApl from './apls/default.apl.json';
import P1_Gear from './gear_sets/p1.gear.json';
import P2_Gear from './gear_sets/p2.gear.json';
import P3_Gear from './gear_sets/p3.gear.json';
import P3_Bulwark_Gear from './gear_sets/p3Bulwark.gear.json';
import Preraid_Gear from './gear_sets/preraid.gear.json';

export const P1_GEAR_PRESET = PresetUtils.makePresetGear('P1', P1_Gear, { phase: Phase.Phase1 });
export const P2_GEAR_PRESET = PresetUtils.makePresetGear('P2', P2_Gear, { phase: Phase.Phase2 });
export const P3_GEAR_PRESET = PresetUtils.makePresetGear('P3', P3_Gear, { phase: Phase.Phase3 });
export const P3BULWARK_GEAR_PRESET = PresetUtils.makePresetGear('Bulwark', P3_Bulwark_Gear, { phase: Phase.Phase3 });
export const PRERAID_GEAR_PRESET = PresetUtils.makePresetGear('Pre-raid', Preraid_Gear, { phase: Phase.Phase1 });

export const DefaultSimpleRotation = PaladinRotation.create({
	useExorcism: false,
	consecrationRank: 0,
	delayMajorCDs: 11,
	prepullSotC: true,
	aura: PaladinAura.SanctityAura,
});

export const APL_PRESET = PresetUtils.makePresetAPLRotation('Default', DefaultApl);
export const APL_SIMPLE = PresetUtils.makePresetSimpleRotation('Simple', Spec.SpecRetributionPaladin, DefaultSimpleRotation);

export const P1_EP_PRESET = PresetUtils.makePresetEpWeights(
	'P1',
	Stats.fromMap(
		{
			[Stat.StatStrength]: 1.0,
			[Stat.StatAgility]: 0.75,
			[Stat.StatAttackPower]: 0.41,
			[Stat.StatMeleeHitRating]: 2.19,
			[Stat.StatMeleeCritRating]: 0.77,
			[Stat.StatMeleeHasteRating]: 1.3,
			[Stat.StatArmorPenetration]: 0.1,
			[Stat.StatExpertiseRating]: 2.18,
			[Stat.StatSpellDamage]: 0.14,
		},
		{
			[PseudoStat.PseudoStatMainHandDps]: 5.88,
		},
	),
);

export const P2_EP_PRESET = PresetUtils.makePresetEpWeights(
	'P2',
	Stats.fromMap(
		{
			[Stat.StatStrength]: 1.0,
			[Stat.StatAgility]: 0.75,
			[Stat.StatAttackPower]: 0.41,
			[Stat.StatMeleeHitRating]: 2.15,
			[Stat.StatMeleeCritRating]: 0.77,
			[Stat.StatMeleeHasteRating]: 1.17,
			[Stat.StatArmorPenetration]: 0.1,
			[Stat.StatExpertiseRating]: 2.14,
			[Stat.StatSpellDamage]: 0.17,
		},
		{
			[PseudoStat.PseudoStatMainHandDps]: 5.34,
		},
	),
);

export const P3_EP_PRESET = PresetUtils.makePresetEpWeights(
	'P3',
	Stats.fromMap(
		{
			[Stat.StatStrength]: 1.0,
			[Stat.StatAgility]: 0.73,
			[Stat.StatAttackPower]: 0.42,
			[Stat.StatMeleeHitRating]: 2.15,
			[Stat.StatMeleeCritRating]: 0.8,
			[Stat.StatMeleeHasteRating]: 1.22,
			[Stat.StatArmorPenetration]: 0.1,
			[Stat.StatExpertiseRating]: 2.15,
			[Stat.StatSpellDamage]: 0.16,
		},
		{
			[PseudoStat.PseudoStatMainHandDps]: 5.43,
		},
	),
);

export const DefaultTalents = {
	name: 'Default',
	data: SavedTalents.create({
		talentsString: '5-053201-0523005120033125331051',
	}),
};

export const NoKingsTalents = {
	name: 'No Kings',
	data: SavedTalents.create({
		talentsString: '5-0532-0523005130033125331051',
	}),
};

export const ImpMightTalents = {
	name: 'Imp Might',
	data: SavedTalents.create({
		talentsString: '5-053201-5023005120033125331051',
	}),
};

export const DefaultOptions = RetributionPaladinOptions.create({
	classOptions: {},
});

export const DefaultConsumables = ConsumesSpec.create({
	offensivePotId: Consumables.HastePotion.id,
	flaskId: Consumables.FlaskOfRelentlessAssault.id,
	foodId: Consumables.RoastedClefthoof.id,
	conjuredId: Consumables.DemonicRune.id,
	extraIds: [Consumables.ScrollOfAgilityV.id, Consumables.ScrollOfStrengthV.id, Consumables.SuperSapperCharge.id, Consumables.GoblinSapperCharge.id],
	explosiveId: Consumables.AdamantiteGrenade.id,
});

export const DefaultRaidBuffs = RaidBuffs.create({
	bloodlust: true,
	divineSpirit: TristateEffect.TristateEffectImproved,
	arcaneBrilliance: true,
	giftOfTheWild: TristateEffect.TristateEffectImproved,
	powerWordFortitude: TristateEffect.TristateEffectImproved,
	shadowProtection: true,
	thorns: TristateEffect.TristateEffectImproved,
});

export const DefaultPartyBuffs = PartyBuffs.create({
	manaSpringTotem: TristateEffect.TristateEffectRegular,
	leaderOfThePack: TristateEffect.TristateEffectImproved,
	battleShout: TristateEffect.TristateEffectImproved,
	strengthOfEarthTotem: TristateEffect.TristateEffectImproved,
	totemTwisting: true,
	windfuryTotem: TristateEffect.TristateEffectImproved,
	graceOfAirTotem: TristateEffect.TristateEffectImproved,
	drums: Drums.LesserDrumsOfBattle,
	sanctityAura: TristateEffect.TristateEffectMissing,
});

export const DefaultIndividualBuffs = IndividualBuffs.create({
	blessingOfKings: true,
	blessingOfWisdom: TristateEffect.TristateEffectImproved,
	blessingOfMight: TristateEffect.TristateEffectImproved,
	unleashedRage: true,
});

export const DefaultDebuffs = Debuffs.create({
	misery: true,
	curseOfElements: TristateEffect.TristateEffectImproved,
	improvedSealOfTheCrusader: TristateEffect.TristateEffectImproved,
	jocRetribution2Pt4: true,
	judgementOfWisdom: true,
	bloodFrenzy: true,
	huntersMark: TristateEffect.TristateEffectImproved,
	curseOfRecklessness: true,
	sunderArmor: true,
	faerieFire: TristateEffect.TristateEffectImproved,
	exposeArmor: TristateEffect.TristateEffectImproved,
	...defaultExposeWeaknessSettings(),
});

export const OtherDefaults = {
	profession1: Profession.Engineering,
	profession2: Profession.Blacksmithing,
	distanceFromTarget: 5,
	iterationCount: 25000,
	race: Race.RaceBloodElf,
};

export const P1_REFORGE_SETTINGS = ReforgeSettings.create({
	maxGemPhase: Phase.Phase1,
});

export const P1_PLAYER_SETTINGS: PresetUtils.PresetSettings = {
	name: 'P1',
	playerOptions: OtherDefaults,
	debuffs: Debuffs.create({
		...DefaultDebuffs,
		...defaultExposeWeaknessSettings(Phase.Phase1),
	}),
};

export const P2_REFORGE_SETTINGS = ReforgeSettings.create({
	maxGemPhase: Phase.Phase2,
});

export const P2_PLAYER_SETTINGS: PresetUtils.PresetSettings = {
	name: 'P2',
	playerOptions: OtherDefaults,
	partyBuffs: PartyBuffs.create({
		...DefaultPartyBuffs,
		leaderOfThePack: TristateEffect.TristateEffectImproved,
	}),
	debuffs: Debuffs.create({
		...DefaultDebuffs,
		...defaultExposeWeaknessSettings(Phase.Phase2),
	}),
};

export const P3_REFORGE_SETTINGS = ReforgeSettings.create({
	maxGemPhase: Phase.Phase3,
});

export const P3_PLAYER_SETTINGS: PresetUtils.PresetSettings = {
	name: 'P3',
	playerOptions: OtherDefaults,
	partyBuffs: PartyBuffs.create({
		...DefaultPartyBuffs,
		leaderOfThePack: TristateEffect.TristateEffectImproved,
	}),
	debuffs: Debuffs.create({
		...DefaultDebuffs,
		...defaultExposeWeaknessSettings(Phase.Phase3),
	}),
};

export const P1_PRESET_BUILD_RET = PresetUtils.makePresetBuild('P1', {
	group: 'Retribution',
	phase: Phase.Phase1,
	gear: P1_GEAR_PRESET,
	talents: DefaultTalents,
	epWeights: P1_EP_PRESET,
	rotationType: APLRotation_Type.TypeSimple,
	rotation: APL_SIMPLE,
	settings: P1_PLAYER_SETTINGS,
	reforgeSettings: P1_REFORGE_SETTINGS,
});

export const P2_PRESET_BUILD_RET = PresetUtils.makePresetBuild('P2', {
	group: 'Retribution',
	phase: Phase.Phase2,
	gear: P2_GEAR_PRESET,
	talents: DefaultTalents,
	epWeights: P2_EP_PRESET,
	rotationType: APLRotation_Type.TypeSimple,
	rotation: APL_SIMPLE,
	settings: P2_PLAYER_SETTINGS,
	reforgeSettings: P2_REFORGE_SETTINGS,
});

export const P3_PRESET_BUILD_RET = PresetUtils.makePresetBuild('P3', {
	group: 'Retribution',
	phase: Phase.Phase3,
	gear: P3_GEAR_PRESET,
	talents: DefaultTalents,
	epWeights: P3_EP_PRESET,
	rotationType: APLRotation_Type.TypeSimple,
	rotation: APL_SIMPLE,
	settings: P3_PLAYER_SETTINGS,
	reforgeSettings: P3_REFORGE_SETTINGS,
});
