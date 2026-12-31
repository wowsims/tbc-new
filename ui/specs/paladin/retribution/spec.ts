import * as OtherInputs from '@features/settings/model/other_inputs';
import { APLRotation, APLRotation_Type } from '@generated/proto/apl';
import { Cooldowns, PseudoStat, Spec, Stat } from '@generated/proto/common';
import { PaladinAura } from '@generated/proto/paladin';
import * as Mechanics from '@sim/constants/mechanics';
import { Player } from '@sim/player/player';
import * as AplUtils from '@sim/proto/apl_utils';
import { SpecRotation } from '@sim/proto/spec_types';
import { Stats, UnitStat } from '@sim/proto/stats';
import { defineSpec } from '@sim/spec_config';

import * as Inputs from './inputs';
import * as Presets from './presets';

// Fixed indices into the default APL (apls/default.apl.json). simpleRotation
// relies on these — if you reorder the APL, update these too.
const PREPULL_AURA_INDEX = 0; // Sanctity Aura at -18.5s
const EXO_OR_CONSEC_CONSEC_INDEX = 1; // Consecration is the 2nd action inside the ExoOrConsec group

// Spell IDs for each rank of Consecration.
const CONSECRATION_RANK_SPELL_IDS: Record<number, number> = {
	1: 26573,
	2: 20116,
	3: 20922,
	4: 20923,
	5: 20924,
	6: 27173,
};

// SpellIDs for each paladin aura option.
const AURA_SPELL_IDS: Record<PaladinAura, number | null> = {
	[PaladinAura.AuraNone]: null,
	[PaladinAura.DevotionAura]: 27149,
	[PaladinAura.RetributionAura]: 27150,
	[PaladinAura.ConcentrationAura]: 19746,
	[PaladinAura.FireResistanceAura]: 27153,
	[PaladinAura.FrostResistanceAura]: 27152,
	[PaladinAura.ShadowResistanceAura]: 27151,
	[PaladinAura.SanctityAura]: 20218,
};

export default defineSpec<Spec.SpecRetributionPaladin>({
	spec: Spec.SpecRetributionPaladin,

	className: 'retribution-paladin-sim-ui',
	// List any known bugs / issues here and they'll be shown on the site.
	knownIssues: [],
	consumableStats: [Stat.StatMana, Stat.StatMP5],

	// All stats for which EP should be calculated.
	epStats: [
		Stat.StatStrength,
		Stat.StatSpellDamage,
		Stat.StatAgility,
		Stat.StatAttackPower,
		Stat.StatArmorPenetration,
		Stat.StatMeleeHitRating,
		Stat.StatMeleeHasteRating,
		Stat.StatMeleeCritRating,
		Stat.StatExpertiseRating,
		Stat.StatMana,
	],
	epPseudoStats: [PseudoStat.PseudoStatMainHandDps, PseudoStat.PseudoStatOffHandDps],
	// Reference stat against which to calculate EP. I think all classes use either spell power or attack power.
	epReferenceStat: Stat.StatStrength,
	// Which stats to display in the Character Stats section, at the bottom of the left-hand sidebar.
	displayStats: UnitStat.createDisplayStatArray(
		[
			Stat.StatStrength,
			Stat.StatAgility,
			Stat.StatIntellect,
			Stat.StatAttackPower,
			Stat.StatSpellDamage,
			Stat.StatMana,
			Stat.StatHealth,
			Stat.StatStamina,
			Stat.StatExpertiseRating,
			Stat.StatHolyDamage,
			Stat.StatArcaneResistance,
			Stat.StatFireResistance,
			Stat.StatFrostResistance,
			Stat.StatNatureResistance,
			Stat.StatShadowResistance,
		],
		[
			PseudoStat.PseudoStatMeleeHitPercent,
			PseudoStat.PseudoStatMeleeCritPercent,
			PseudoStat.PseudoStatMeleeHastePercent,
			PseudoStat.PseudoStatSpellHastePercent,
			PseudoStat.PseudoStatSpellCritPercent,
			PseudoStat.PseudoStatSpellHitPercent,
		],
	),

	defaults: {
		// Default equipped gear.
		gear: Presets.P3_GEAR_PRESET.gear,
		// Default EP weights for sorting gear in the gear picker.
		epWeights: Presets.P3_EP_PRESET.epWeights,
		statCaps: Stats.fromMap(
			{ [Stat.StatExpertiseRating]: 6.5 * 4 * Mechanics.EXPERTISE_PER_QUARTER_PERCENT_REDUCTION },
			{ [PseudoStat.PseudoStatMeleeHitPercent]: 9 },
		),
		// Default consumes settings.
		consumables: Presets.DefaultConsumables,
		// Default talents.
		talents: Presets.DefaultTalents.data,
		// Default spec-specific settings.
		specOptions: Presets.DefaultOptions,
		other: Presets.OtherDefaults,
		// Default raid/party buffs settings.
		raidBuffs: Presets.DefaultRaidBuffs,
		partyBuffs: Presets.DefaultPartyBuffs,
		individualBuffs: Presets.DefaultIndividualBuffs,
		debuffs: Presets.DefaultDebuffs,

		rotationType: APLRotation_Type.TypeSimple,
		simpleRotation: Presets.DefaultSimpleRotation,
	},

	// IconInputs to include in the 'Player' section on the settings tab.
	playerIconInputs: [],
	rotationInputs: Inputs.PaladinRotationConfig,
	rotationIconInputs: Inputs.PaladinRotationIconInputs,
	// Buff and Debuff inputs to include/exclude, overriding the EP-based defaults.
	includeBuffDebuffInputs: [Stat.StatMP5],
	excludeBuffDebuffInputs: [],
	// Inputs to include in the 'Other' section on the settings tab.
	otherInputs: {
		inputs: [OtherInputs.TotemTwisting, OtherInputs.InputDelay, OtherInputs.TankAssignment, OtherInputs.InFrontOfTarget],
	},

	presets: {
		epWeights: [Presets.P1_EP_PRESET, Presets.P2_EP_PRESET, Presets.P3_EP_PRESET],
		rotations: [Presets.APL_PRESET, Presets.APL_SIMPLE],
		// Preset talents that the user can quickly select.
		talents: [Presets.DefaultTalents, Presets.NoKingsTalents, Presets.ImpMightTalents],
		// Preset gear configurations that the user can quickly select.
		gear: [Presets.PRERAID_GEAR_PRESET, Presets.P1_GEAR_PRESET, Presets.P2_GEAR_PRESET, Presets.P3_GEAR_PRESET, Presets.P3BULWARK_GEAR_PRESET],
		builds: [Presets.P1_PRESET_BUILD_RET, Presets.P2_PRESET_BUILD_RET, Presets.P3_PRESET_BUILD_RET],
	},

	autoRotation: (_: Player<Spec.SpecRetributionPaladin>): APLRotation => {
		return Presets.APL_PRESET.rotation.rotation!;
	},

	simpleRotation: (player: Player<Spec.SpecRetributionPaladin>, simple: SpecRotation<Spec.SpecRetributionPaladin>, cooldowns: Cooldowns): APLRotation => {
		const actions = AplUtils.simpleCooldownActions(cooldowns);
		const rotation = APLRotation.clone(Presets.APL_PRESET.rotation.rotation!);

		const { useExorcism = false, consecrationRank = 0, delayMajorCDs = 11, prepullSotC = true, aura: rawAura = PaladinAura.SanctityAura } = simple;

		// Sanctity Aura requires the talent. If the user picked it without the
		// talent (e.g. dropped the point after selecting), fall back to None.
		const aura = rawAura === PaladinAura.SanctityAura && !player.getTalents().sanctityAura ? PaladinAura.AuraNone : rawAura;

		rotation.valueVariables = AplUtils.withConstVariables(rotation.valueVariables, {
			'Use Exorcism': String(useExorcism),
			// Gates the Consecrate action inside the ExoOrConsec group. The rank of the cast itself is swapped below.
			'Use Consecrate': String(consecrationRank !== 0),
			'Delay Major CDs': `${delayMajorCDs}s`,
			'Prepull Seal Of the Crusader': String(prepullSotC),
		});

		// Consecration rank swap inside the ExoOrConsec group. When the user
		// picked "Do not use" (rank 0), the Use Consecrate variable above is
		// false and the action is dormant, so no rank swap is needed.
		if (consecrationRank !== 0) {
			const exoOrConsecGroup = rotation.groups.find(g => g.name === 'ExoOrConsec')!;
			const consecCast = (exoOrConsecGroup.actions[EXO_OR_CONSEC_CONSEC_INDEX].action!.action as any).castSpell;
			consecCast.spellId.rawId = { oneofKind: 'spellId', spellId: CONSECRATION_RANK_SPELL_IDS[consecrationRank] };
			consecCast.spellId.rank = consecrationRank;
		}

		// Aura swap: replace the SpellID of the prepull aura cast. If None is
		// picked the action is filtered out entirely.
		const auraSpellId = AURA_SPELL_IDS[aura];
		if (auraSpellId !== null) {
			const auraCast = (rotation.prepullActions[PREPULL_AURA_INDEX].action!.action as any).castSpell;
			auraCast.spellId.rawId = { oneofKind: 'spellId', spellId: auraSpellId };
			auraCast.spellId.rank = 0;
		}

		const prepullActions = rotation.prepullActions.filter((_, i) => {
			if (i === PREPULL_AURA_INDEX && auraSpellId === null) return false;
			return true;
		});

		return APLRotation.create({
			prepullActions: prepullActions,
			priorityList: AplUtils.withActionsFirst(actions, rotation),
			groups: rotation.groups,
			valueVariables: rotation.valueVariables,
		});
	},

	reforge: {},
});
