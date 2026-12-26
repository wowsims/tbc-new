import {
	makeBooleanDebuffInput,
	makeBooleanIndividualBuffInput,
	makeBooleanPartyBuffInput,
	makeBooleanRaidBuffInput,
	makeMultistateIndividualBuffInput,
	makeMultistatePartyBuffInput,
	makeQuadstateDebuffInput,
	makeQuadstatePartyBuffInput,
	makeTristateDebuffInput,
	makeTristateIndividualBuffInput,
	makeTristatePartyBuffInput,
	makeTristateRaidBuffInput,
} from '@features/inputs/icon_inputs';
import * as InputHelpers from '@features/inputs/input_helpers';
import { Class, Drums, Race, Stat } from '@generated/proto/common';
import i18n from '@i18n/config';
import { Player } from '@sim/player/player';
import { ActionId } from '@sim/proto/action_id';
import { Party } from '@sim/raid/party';

import { DRUMS_CONFIG } from './consumables';
import { RenderableStatOptions, statOptionGroup } from './stat_options';

///////////////////////////////////////////////////////////////////////////
//                                 RAID BUFFS
///////////////////////////////////////////////////////////////////////////

// Raid Buffs
export const ArcaneBrilliance = makeBooleanRaidBuffInput({
	actionId: ActionId.fromSpellId(27127),
	fieldName: 'arcaneBrilliance',
	label: 'Arcane Brilliance',
});
export const Bloodlust = makeBooleanRaidBuffInput({ actionId: ActionId.fromSpellId(2825), fieldName: 'bloodlust', label: 'Bloodlust' });
export const DivineSpirit = makeTristateRaidBuffInput({
	actionId: ActionId.fromSpellId(25312),
	impId: ActionId.fromSpellId(33182),
	fieldName: 'divineSpirit',
	label: 'Divine Spirit',
});
export const GiftOfTheWild = makeTristateRaidBuffInput({
	actionId: ActionId.fromSpellId(26991),
	impId: ActionId.fromSpellId(17055),
	fieldName: 'giftOfTheWild',
	label: 'Gift of the Wild',
});
export const Thorns = makeTristateRaidBuffInput({
	actionId: ActionId.fromSpellId(26992),
	impId: ActionId.fromSpellId(16840),
	fieldName: 'thorns',
	label: 'Thorns',
});
export const PowerWordFortitude = makeTristateRaidBuffInput({
	actionId: ActionId.fromSpellId(25389),
	impId: ActionId.fromSpellId(14767),
	fieldName: 'powerWordFortitude',
	label: 'Power Word: Fortitude',
});
export const ShadowProtection = makeBooleanRaidBuffInput({
	actionId: ActionId.fromSpellId(39374),
	fieldName: 'shadowProtection',
	label: 'Shadow Protection',
});

///////////////////////////////////////////////////////////////////////////
//                                 PARTY BUFFS
///////////////////////////////////////////////////////////////////////////

export const AtieshMage = makeMultistatePartyBuffInput({
	actionId: ActionId.fromSpellId(28142),
	numStates: 5,
	fieldName: 'atieshMage',
	label: 'Atiesh - Mage',
});
export const AtieshWarlock = makeMultistatePartyBuffInput({
	actionId: ActionId.fromSpellId(28143),
	numStates: 5,
	fieldName: 'atieshWarlock',
	label: 'Atiesh - Warlock',
});
export const BraidedEterniumChain = makeBooleanPartyBuffInput({
	actionId: ActionId.fromSpellId(31025),
	fieldName: 'braidedEterniumChain',
	label: 'Braided Eternium Chain',
});
export const ChainOfTheTwilightOwl = makeBooleanPartyBuffInput({
	actionId: ActionId.fromSpellId(31035),
	fieldName: 'chainOfTheTwilightOwl',
	label: 'Chain of the Twilight Owl',
});
export const CommandingShout = makeTristatePartyBuffInput({
	actionId: ActionId.fromSpellId(469),
	impId: ActionId.fromSpellId(12861),
	fieldName: 'commandingShout',
	label: 'Commanding Shout',
});
export const BattleShout = makeQuadstatePartyBuffInput({
	actionId: ActionId.fromSpellId(2048),
	impId: ActionId.fromSpellId(12861),
	impId2: ActionId.fromItemId(30446),
	fieldName: 'battleShout',
	fieldNameImp2: 'bsSolarianSapphire',
	label: 'Battle Shout',
});
export const DevotionAura = makeTristatePartyBuffInput({
	actionId: ActionId.fromSpellId(27149),
	impId: ActionId.fromSpellId(20142),
	fieldName: 'devotionAura',
	label: 'Devotion Aura',
});
export const FrostResistanceAura = makeBooleanPartyBuffInput({
	actionId: ActionId.fromSpellId(27152),
	fieldName: 'frostResistanceAura',
	label: 'Frost Resistance Aura',
});
export const FireResistanceAura = makeBooleanPartyBuffInput({
	actionId: ActionId.fromSpellId(27153),
	fieldName: 'fireResistanceAura',
	label: 'Fire Resistance Aura',
});
export const ShadowResistanceAura = makeBooleanPartyBuffInput({
	actionId: ActionId.fromSpellId(27151),
	fieldName: 'shadowResistanceAura',
	label: 'Shadow Resistance Aura',
});
export const DraeneiRacialCaster = makeBooleanPartyBuffInput({
	actionId: ActionId.fromSpellId(28878),
	fieldName: 'draeneiRacialCaster',
	label: 'Inspiring Presence - Caster',
	showWhen: (party: Party) => [Race.RaceDraenei, Race.RaceDwarf, Race.RaceGnome, Race.RaceHuman, Race.RaceNightElf].includes(party.getPlayer(0)!.getRace()),
});
export const DraeneiRacialMelee = makeBooleanPartyBuffInput({
	actionId: ActionId.fromSpellId(6562),
	fieldName: 'draeneiRacialMelee',
	label: 'Heroic Presence - Melee',
	showWhen: (party: Party) => [Race.RaceDraenei, Race.RaceDwarf, Race.RaceGnome, Race.RaceHuman, Race.RaceNightElf].includes(party.getPlayer(0)!.getRace()),
});
export const EyeOfTheNight = makeBooleanPartyBuffInput({ actionId: ActionId.fromSpellId(31033), fieldName: 'eyeOfTheNight', label: 'Eye of the Night' });
export const FerociousInspiration = makeMultistatePartyBuffInput({
	actionId: ActionId.fromSpellId(34460),
	numStates: 5,
	fieldName: 'ferociousInspiration',
	label: 'Ferocious Inspiration',
});
export const GraceOfAirTotem = makeTristatePartyBuffInput({
	actionId: ActionId.fromSpellId(25359),
	impId: ActionId.fromSpellId(16295),
	fieldName: 'graceOfAirTotem',
	label: 'Grace of Air Totem',
});
export const JadePendantOfBlasting = makeBooleanPartyBuffInput({
	actionId: ActionId.fromSpellId(25607),
	fieldName: 'jadePendantOfBlasting',
	label: 'Jade Pendant of Blasting',
});
export const LeaderOfThePack = makeTristatePartyBuffInput({
	actionId: ActionId.fromSpellId(17007),
	impId: ActionId.fromItemId(32387),
	fieldName: 'leaderOfThePack',
	label: 'Leader of the Pack',
});
export const ManaSpringTotem = makeTristatePartyBuffInput({
	actionId: ActionId.fromSpellId(25570),
	impId: ActionId.fromSpellId(16208),
	fieldName: 'manaSpringTotem',
	label: 'Mana Spring Totem',
});
export const ManaTideTotem = makeMultistatePartyBuffInput({
	actionId: ActionId.fromSpellId(16190),
	numStates: 5,
	fieldName: 'manaTideTotems',
	label: 'Mana Tide Totem',
});
export const MoonkinAura = makeTristatePartyBuffInput({
	actionId: ActionId.fromSpellId(24907),
	impId: ActionId.fromItemId(32387),
	fieldName: 'moonkinAura',
	label: 'Moonkin Aura',
});
export const RetributionAura = makeTristatePartyBuffInput({
	actionId: ActionId.fromSpellId(27150),
	impId: ActionId.fromSpellId(20092),
	fieldName: 'retributionAura',
	label: 'Retribution Aura',
});
export const ConcentrationAura = makeTristatePartyBuffInput({
	actionId: ActionId.fromSpellId(19746),
	impId: ActionId.fromSpellId(20256),
	fieldName: 'concentrationAura',
	label: 'Concentration Aura',
});
export const SanctityAura = makeTristatePartyBuffInput({
	actionId: ActionId.fromSpellId(20218),
	impId: ActionId.fromSpellId(31870),
	fieldName: 'sanctityAura',
	label: 'Sanctity Aura',
});
export const StrengthOfEarthTotem = makeQuadstatePartyBuffInput({
	actionId: ActionId.fromSpellId(25528),
	impId: ActionId.fromSpellId(16295),
	impId2: ActionId.fromSpellId(37223),
	fieldName: 'strengthOfEarthTotem',
	fieldNameImp2: 'soeEnhancement2Pt4',
	label: 'Strength of Earth Totem',
});
export const TotemOfWrath = makeMultistatePartyBuffInput({
	actionId: ActionId.fromSpellId(30706),
	numStates: 5,
	fieldName: 'totemOfWrath',
	label: 'Totem of Wrath',
});
export const TrueshotAura = makeBooleanPartyBuffInput({ actionId: ActionId.fromSpellId(27066), fieldName: 'trueshotAura', label: 'Trueshot Aura' });
export const AspectOfTheWild = makeBooleanPartyBuffInput({
	actionId: ActionId.fromSpellId(27045),
	fieldName: 'aspectOfTheWild',
	label: 'Aspect of the Wild',
});
export const FrostResistanceTotem = makeBooleanPartyBuffInput({
	actionId: ActionId.fromSpellId(25560),
	fieldName: 'frostResistanceTotem',
	label: 'Frost Resistance Totem',
});
export const NatureResistanceTotem = makeBooleanPartyBuffInput({
	actionId: ActionId.fromSpellId(25574),
	fieldName: 'natureResistanceTotem',
	label: 'Nature Resistance Totem',
});
export const FireResistanceTotem = makeBooleanPartyBuffInput({
	actionId: ActionId.fromSpellId(10538),
	fieldName: 'fireResistanceTotem',
	label: 'Fire Resistance Totem',
});
export const WrathOfAirTotem = makeTristatePartyBuffInput({
	actionId: ActionId.fromSpellId(3738),
	impId: ActionId.fromSpellId(37212),
	fieldName: 'wrathOfAirTotem',
	label: 'Wrath of Air Totem',
});
export const BloodPact = makeTristatePartyBuffInput({
	actionId: ActionId.fromSpellId(27268),
	impId: ActionId.fromSpellId(18696),
	fieldName: 'bloodPact',
	label: 'Blood Pact',
});
export const WindfuryTotem = makeTristatePartyBuffInput({
	actionId: ActionId.fromSpellId(25587),
	impId: ActionId.fromSpellId(29193),
	fieldName: 'windfuryTotem',
	label: 'Windfury Totem',
});

// The drums party buff is a mutually-exclusive swatch pick (none / Greater or Lesser
// battle / restoration / war) over the shared `PartyBuffs.drums` field, not a boolean
// toggle, so it is composed directly rather than through a factory.
export const DrumsBuff: InputHelpers.TypedIconEnumPickerConfig<Player<any>, Drums> = {
	type: 'iconEnum',
	label: 'Drums',
	values: [{ value: Drums.DrumsUnknown }, ...DRUMS_CONFIG.map(({ actionId, value }) => ({ actionId, value }))],
	zeroValue: Drums.DrumsUnknown,
	equals: (a: Drums, b: Drums) => a === b,
	storeField: 'raid:partyBuffs',
	getValue: (player: Player<any>) => player.getParty()!.getBuffs().drums,
	setValue: (player: Player<any>, newValue: Drums) => {
		const party = player.getParty()!;
		const newBuffs = party.getBuffs();
		newBuffs.drums = newValue;
		party.setBuffs(newBuffs);
	},
};

// Individual Buffs
export const BlessingOfKings = makeBooleanIndividualBuffInput({
	actionId: ActionId.fromSpellId(25898),
	fieldName: 'blessingOfKings',
	label: 'Blessing of Kings',
});
export const BlessingOfMight = makeTristateIndividualBuffInput({
	actionId: ActionId.fromSpellId(27141),
	impId: ActionId.fromSpellId(20048),
	fieldName: 'blessingOfMight',
	label: 'Blessing of Might',
});
export const BlessingOfSalvation = makeBooleanIndividualBuffInput({
	actionId: ActionId.fromSpellId(25895),
	fieldName: 'blessingOfSalvation',
	label: 'Blessing of Salvation',
	showWhen: player => !player.getPlayerSpec().isTankSpec && !player.getPlayerSpec().isHealingSpec,
});
export const BlessingOfSanctuary = makeBooleanIndividualBuffInput({
	actionId: ActionId.fromSpellId(27169),
	fieldName: 'blessingOfSanctuary',
	label: 'Blessing of Sanctuary',
});
export const BlessingOfWisdom = makeTristateIndividualBuffInput({
	actionId: ActionId.fromSpellId(27143),
	impId: ActionId.fromSpellId(20245),
	fieldName: 'blessingOfWisdom',
	label: 'Blessing of Wisdom',
});
export const Innervate = makeMultistateIndividualBuffInput({
	actionId: ActionId.fromSpellId(29166),
	numStates: 11,
	fieldName: 'innervates',
	label: 'Innervates',
});
export const PowerInfusion = makeMultistateIndividualBuffInput({
	actionId: ActionId.fromSpellId(10060),
	numStates: 11,
	fieldName: 'powerInfusions',
	label: 'Power Infusions',
});
export const UnleashedRage = makeBooleanIndividualBuffInput({
	actionId: ActionId.fromSpellId(30811),
	fieldName: 'unleashedRage',
	label: 'Unleashed Rage',
});
export const ShadowPriestDPS = {
	...makeMultistateIndividualBuffInput({
		actionId: ActionId.fromSpellId(34917),
		numStates: 10000,
		fieldName: 'shadowPriestDps',
		label: 'Vampiric Touch',
	}),
	labelTooltip: i18n.t('settings_tab.other.shadow_priest_dps.tooltip'),
};

// Buffs and debuffs that bid in one exclusive category in the sim (sim/core/buffs.go, debuffs.go), so that only the strongest
// applies, share a group.
export const PARTY_BUFFS_CONFIG = [
	{ config: BloodPact, stats: [Stat.StatStamina], ownerClass: Class.ClassWarlock },
	{ config: CommandingShout, stats: [Stat.StatHealth], ownerClass: Class.ClassWarrior },
	{ config: BattleShout, stats: [Stat.StatAttackPower, Stat.StatRangedAttackPower], ownerClass: Class.ClassWarrior },
	{ config: DevotionAura, stats: [Stat.StatArmor], ownerClass: Class.ClassPaladin },
	{ config: FerociousInspiration, stats: [], ownerClass: Class.ClassHunter },
	{ config: LeaderOfThePack, stats: [Stat.StatAttackPower, Stat.StatMeleeCritRating], ownerClass: Class.ClassDruid },
	{ config: ManaSpringTotem, stats: [Stat.StatMP5], ownerClass: Class.ClassShaman },
	{ config: ManaTideTotem, stats: [Stat.StatMP5], ownerClass: Class.ClassShaman },
	{ config: ShadowPriestDPS, stats: [Stat.StatMP5], ownerClass: Class.ClassPriest },
	{ config: MoonkinAura, stats: [Stat.StatSpellCritRating], ownerClass: Class.ClassDruid },
	{ config: RetributionAura, stats: [Stat.StatResilienceRating, Stat.StatArmor, Stat.StatDefenseRating], ownerClass: Class.ClassPaladin },
	{ config: ConcentrationAura, stats: [Stat.StatDefenseRating], ownerClass: Class.ClassPaladin },
	{ config: SanctityAura, stats: [], ownerClass: Class.ClassPaladin },
	{ config: TotemOfWrath, stats: [Stat.StatSpellCritRating, Stat.StatSpellHitRating], ownerClass: Class.ClassShaman },
	{ config: TrueshotAura, stats: [Stat.StatAttackPower, Stat.StatRangedAttackPower], ownerClass: Class.ClassHunter },
	{ config: WrathOfAirTotem, stats: [Stat.StatSpellDamage], ownerClass: Class.ClassShaman },
	{ config: UnleashedRage, stats: [Stat.StatAttackPower], ownerClass: Class.ClassShaman },
	{ config: AtieshMage, stats: [Stat.StatSpellDamage, Stat.StatHealingPower], ownerClass: Class.ClassMage },
	{ config: AtieshWarlock, stats: [Stat.StatSpellDamage, Stat.StatHealingPower], ownerClass: Class.ClassWarlock },
	{ config: BraidedEterniumChain, stats: [Stat.StatMeleeCritRating] },
	{ config: ChainOfTheTwilightOwl, stats: [Stat.StatSpellCritRating] },
	{ config: DraeneiRacialCaster, stats: [Stat.StatSpellHitRating] },
	{ config: DraeneiRacialMelee, stats: [Stat.StatMeleeHitRating] },
	{ config: EyeOfTheNight, stats: [Stat.StatSpellDamage] },
	{ config: JadePendantOfBlasting, stats: [Stat.StatSpellDamage] },
	{ config: StrengthOfEarthTotem, stats: [Stat.StatStrength], ownerClass: Class.ClassShaman },
	{ config: GraceOfAirTotem, stats: [Stat.StatAgility], ownerClass: Class.ClassShaman },
	{
		config: WindfuryTotem,
		// Stat.StatParryRating is used as an exclusion sentinel: specs that add
		// StatParryRating to excludeBuffDebuffInputs will not see Windfury Totem.
		// Feral cats cannot proc Windfury, so they exclude it this way.
		stats: [Stat.StatAttackPower, Stat.StatParryRating],
		ownerClass: Class.ClassShaman,
	},
	{ config: DrumsBuff, stats: [] },
	statOptionGroup(i18n.t('settings_tab.raid_buffs.fire_resistance'), [
		{ config: FireResistanceAura, stats: [Stat.StatFireResistance], ownerClass: Class.ClassPaladin },
		{ config: FireResistanceTotem, stats: [Stat.StatFireResistance], ownerClass: Class.ClassShaman },
	]),
	statOptionGroup(i18n.t('settings_tab.raid_buffs.frost_resistance'), [
		{ config: FrostResistanceAura, stats: [Stat.StatFrostResistance], ownerClass: Class.ClassPaladin },
		{ config: FrostResistanceTotem, stats: [Stat.StatFrostResistance], ownerClass: Class.ClassShaman },
	]),
	statOptionGroup(i18n.t('settings_tab.raid_buffs.nature_resistance'), [
		{ config: NatureResistanceTotem, stats: [Stat.StatNatureResistance], ownerClass: Class.ClassShaman },
		{ config: AspectOfTheWild, stats: [Stat.StatNatureResistance], ownerClass: Class.ClassHunter },
	]),
] as RenderableStatOptions[];

export const BUFFS_CONFIG = [
	{ config: ArcaneBrilliance, stats: [Stat.StatIntellect], ownerClass: Class.ClassMage },
	{
		config: BlessingOfKings,
		stats: [Stat.StatAgility, Stat.StatIntellect, Stat.StatSpirit, Stat.StatStamina, Stat.StatStrength],
		ownerClass: Class.ClassPaladin,
	},
	{ config: Bloodlust, stats: [], ownerClass: Class.ClassShaman },
	{ config: DivineSpirit, stats: [Stat.StatSpirit, Stat.StatSpellDamage], ownerClass: Class.ClassPriest },
	{
		config: GiftOfTheWild,
		stats: [Stat.StatArmor, Stat.StatStrength, Stat.StatAgility, Stat.StatIntellect, Stat.StatSpirit, Stat.StatStamina],
		ownerClass: Class.ClassDruid,
	},
	{ config: Thorns, stats: [Stat.StatResilienceRating, Stat.StatDefenseRating, Stat.StatStamina], ownerClass: Class.ClassDruid },
	{ config: PowerWordFortitude, stats: [Stat.StatStamina], ownerClass: Class.ClassPriest },
	{ config: BlessingOfMight, stats: [Stat.StatAttackPower], ownerClass: Class.ClassPaladin },
	{ config: BlessingOfWisdom, stats: [Stat.StatMP5], ownerClass: Class.ClassPaladin },
	{ config: BlessingOfSanctuary, stats: [Stat.StatStamina, Stat.StatArmor], ownerClass: Class.ClassPaladin },
	{ config: BlessingOfSalvation, stats: [], ownerClass: Class.ClassPaladin },
	statOptionGroup(i18n.t('settings_tab.raid_buffs.shadow_resistance'), [
		{ config: ShadowProtection, stats: [Stat.StatShadowResistance, Stat.StatStamina], ownerClass: Class.ClassPriest },
		{ config: ShadowResistanceAura, stats: [Stat.StatShadowResistance], ownerClass: Class.ClassPaladin },
	]),
	{ config: Innervate, stats: [Stat.StatMP5], ownerClass: Class.ClassDruid },
	{ config: PowerInfusion, stats: [Stat.StatSpellHasteRating], ownerClass: Class.ClassPriest },
] as RenderableStatOptions[];

// Debuffs
export const BloodFrenzy = makeBooleanDebuffInput({ actionId: ActionId.fromSpellId(29859), fieldName: 'bloodFrenzy', label: 'Blood Frenzy' });
export const HuntersMark = makeTristateDebuffInput({
	actionId: ActionId.fromSpellId(14325),
	impId: ActionId.fromSpellId(19425),
	fieldName: 'huntersMark',
	label: "Hunter's Mark",
});
export const ImprovedScorch = makeBooleanDebuffInput({ actionId: ActionId.fromSpellId(12873), fieldName: 'improvedScorch', label: 'Improved Scorch' });
export const ImprovedSealOfTheCrusader = makeQuadstateDebuffInput({
	actionId: ActionId.fromSpellId(27158),
	impId: ActionId.fromSpellId(20337),
	impId2: ActionId.fromSpellId(37186),
	fieldName: 'improvedSealOfTheCrusader',
	fieldNameImp2: 'jocRetribution2Pt4',
	label: 'Seal of the Crusader',
});
export const JudgementOfWisdom = makeBooleanDebuffInput({
	actionId: ActionId.fromSpellId(27164),
	fieldName: 'judgementOfWisdom',
	label: 'Judgement of Wisdom',
});
export const JudgementOfLight = makeBooleanDebuffInput({
	actionId: ActionId.fromSpellId(27163),
	fieldName: 'judgementOfLight',
	label: 'Judgement of Light',
});
export const Mangle = makeBooleanDebuffInput({ actionId: ActionId.fromSpellId(33876), fieldName: 'mangle', label: 'Mangle' });
export const Misery = makeBooleanDebuffInput({ actionId: ActionId.fromSpellId(33195), fieldName: 'misery', label: 'Misery' });
export const ShadowWeaving = makeBooleanDebuffInput({ actionId: ActionId.fromSpellId(15334), fieldName: 'shadowWeaving', label: 'Shadow Weaving' });
export const CurseOfElements = makeTristateDebuffInput({
	actionId: ActionId.fromSpellId(27228),
	impId: ActionId.fromSpellId(32484),
	fieldName: 'curseOfElements',
	label: 'Curse of Elements',
});
export const CurseOfRecklessness = makeBooleanDebuffInput({
	actionId: ActionId.fromSpellId(27226),
	fieldName: 'curseOfRecklessness',
	label: 'Curse of Recklessness',
});
export const FaerieFire = makeTristateDebuffInput({
	actionId: ActionId.fromSpellId(26993),
	impId: ActionId.fromSpellId(33602),
	fieldName: 'faerieFire',
	label: 'Faerie Fire',
});
export const ExposeArmor = makeTristateDebuffInput({
	actionId: ActionId.fromSpellId(26866),
	impId: ActionId.fromSpellId(14169),
	fieldName: 'exposeArmor',
	label: 'Expose Armor',
});
export const SunderArmor = makeBooleanDebuffInput({ actionId: ActionId.fromSpellId(25225), fieldName: 'sunderArmor', label: 'Sunder Armor' });
export const WintersChill = makeBooleanDebuffInput({ actionId: ActionId.fromSpellId(28595), fieldName: 'wintersChill', label: "Winter's Chill" });
export const GiftOfArthas = makeBooleanDebuffInput({ actionId: ActionId.fromSpellId(11374), fieldName: 'giftOfArthas', label: 'Gift of Arthas' });
export const DemoralizingRoar = makeTristateDebuffInput({
	actionId: ActionId.fromSpellId(26998),
	impId: ActionId.fromSpellId(16862),
	fieldName: 'demoralizingRoar',
	label: 'Demoralizing Roar',
});
export const DemoralizingShout = makeTristateDebuffInput({
	actionId: ActionId.fromSpellId(25203),
	impId: ActionId.fromSpellId(12879),
	fieldName: 'demoralizingShout',
	label: 'Demoralizing Shout',
});
export const Screech = makeBooleanDebuffInput({ actionId: ActionId.fromSpellId(27051), fieldName: 'screech', label: 'Screech' });
export const ThunderClap = makeTristateDebuffInput({
	actionId: ActionId.fromSpellId(25264),
	impId: ActionId.fromSpellId(12666),
	fieldName: 'thunderClap',
	label: 'Thunder Clap',
});
export const InsectSwarm = makeBooleanDebuffInput({ actionId: ActionId.fromSpellId(27013), fieldName: 'insectSwarm', label: 'Insect Swarm' });
export const ScorpidSting = makeBooleanDebuffInput({ actionId: ActionId.fromSpellId(3043), fieldName: 'scorpidSting', label: 'Scorpid Sting' });
export const ShadowEmbrace = makeBooleanDebuffInput({ actionId: ActionId.fromSpellId(32394), fieldName: 'shadowEmbrace', label: 'Shadow Embrace' });

// Sunder Armor and Expose Armor share a category too, but the sim lands Expose Armor 10 s into the fight and Sunder Armor holds
// until then. Having both on is a setup of its own, so they stay apart.
export const DEBUFFS_CONFIG = [
	{ config: BloodFrenzy, stats: [Stat.StatAttackPower], ownerClass: Class.ClassWarrior },
	{ config: HuntersMark, stats: [Stat.StatRangedAttackPower, Stat.StatAttackPower], ownerClass: Class.ClassHunter },
	{ config: ImprovedScorch, stats: [Stat.StatFireDamage], ownerClass: Class.ClassMage },
	{ config: ImprovedSealOfTheCrusader, stats: [Stat.StatMeleeCritRating, Stat.StatSpellCritRating], ownerClass: Class.ClassPaladin },
	{ config: JudgementOfLight, stats: [Stat.StatResilienceRating], ownerClass: Class.ClassPaladin },
	{ config: JudgementOfWisdom, stats: [Stat.StatMP5], ownerClass: Class.ClassPaladin },
	{ config: Mangle, stats: [], ownerClass: Class.ClassDruid },
	{ config: Misery, stats: [], ownerClass: Class.ClassPriest },
	{ config: ShadowWeaving, stats: [Stat.StatShadowDamage], ownerClass: Class.ClassPriest },
	{ config: CurseOfElements, stats: [Stat.StatSpellDamage], ownerClass: Class.ClassWarlock },
	{ config: CurseOfRecklessness, stats: [Stat.StatAttackPower], ownerClass: Class.ClassWarlock },
	{ config: FaerieFire, stats: [Stat.StatAttackPower, Stat.StatMeleeHitRating], ownerClass: Class.ClassDruid },
	{ config: ExposeArmor, stats: [Stat.StatAttackPower], ownerClass: Class.ClassRogue },
	{ config: SunderArmor, stats: [Stat.StatAttackPower], ownerClass: Class.ClassWarrior },
	{ config: WintersChill, stats: [Stat.StatFrostDamage], ownerClass: Class.ClassMage },
	{ config: GiftOfArthas, stats: [Stat.StatAttackPower, Stat.StatResilienceRating] },
	statOptionGroup(i18n.t('settings_tab.debuffs.attack_power_reduction'), [
		{ config: DemoralizingShout, stats: [Stat.StatStamina, Stat.StatResilienceRating], ownerClass: Class.ClassWarrior },
		{ config: DemoralizingRoar, stats: [Stat.StatStamina, Stat.StatResilienceRating], ownerClass: Class.ClassDruid },
	]),
	{ config: Screech, stats: [Stat.StatStamina, Stat.StatResilienceRating], ownerClass: Class.ClassHunter },
	{ config: ThunderClap, stats: [Stat.StatStamina, Stat.StatResilienceRating], ownerClass: Class.ClassWarrior },
	{ config: InsectSwarm, stats: [Stat.StatStamina, Stat.StatResilienceRating], ownerClass: Class.ClassDruid },
	{ config: ScorpidSting, stats: [Stat.StatStamina, Stat.StatResilienceRating], ownerClass: Class.ClassHunter },
	{ config: ShadowEmbrace, stats: [Stat.StatStamina, Stat.StatResilienceRating], ownerClass: Class.ClassWarlock },
] as RenderableStatOptions[];

export const BUFF_OPTIONS = [...BUFFS_CONFIG, ...PARTY_BUFFS_CONFIG];
