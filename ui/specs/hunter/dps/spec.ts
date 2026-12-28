import * as other_inputs from '@features/settings/model/other_inputs';
import { StatCapType } from '@generated/proto/api';
import { APLRotation, APLRotation_Type } from '@generated/proto/apl';
import { Cooldowns, HandType, ItemSlot, PseudoStat, Spec, Stat } from '@generated/proto/common';
import { Player } from '@sim/player/player';
import * as AplUtils from '@sim/proto/apl_utils';
import { SpecRotation } from '@sim/proto/spec_types';
import { StatCap, UnitStat } from '@sim/proto/stats';
import { defineSpec } from '@sim/spec_config';

import * as HunterInputs from './inputs';
import * as Presets from './presets';

export default defineSpec<Spec.SpecHunter>({
	spec: Spec.SpecHunter,

	className: 'hunter-sim-ui',
	// List any known bugs / issues here and they'll be shown on the site.
	knownIssues: [],
	warnings: [],
	// All stats for which EP should be calculated.
	epStats: [
		Stat.StatAgility,
		Stat.StatStrength,
		Stat.StatIntellect,
		Stat.StatMP5,
		Stat.StatAttackPower,
		Stat.StatRangedAttackPower,
		Stat.StatArmorPenetration,
		Stat.StatMeleeHitRating,
		Stat.StatMeleeHasteRating,
		Stat.StatMeleeCritRating,
		Stat.StatExpertiseRating,
		Stat.StatPhysicalDamage,
	],
	gemStats: [Stat.StatStamina, Stat.StatAgility],
	epPseudoStats: [
		PseudoStat.PseudoStatRangedHitPercent,
		PseudoStat.PseudoStatRangedCritPercent,
		PseudoStat.PseudoStatRangedDps,
		PseudoStat.PseudoStatRangedAverageHit,
		PseudoStat.PseudoStatRangedAttacksPerSecond,
	],
	consumableStats: [Stat.StatStamina, Stat.StatHealth, Stat.StatMana],
	// Reference stat against which to calculate EP.
	epReferenceStat: Stat.StatAgility,
	// Which stats to display in the Character Stats section, at the bottom of the left-hand sidebar.
	displayStats: UnitStat.createDisplayStatArray(
		[
			Stat.StatHealth,
			Stat.StatMana,
			Stat.StatStamina,
			Stat.StatStrength,
			Stat.StatAgility,
			Stat.StatIntellect,
			Stat.StatMP5,
			Stat.StatAttackPower,
			Stat.StatRangedAttackPower,
			Stat.StatExpertiseRating,
			Stat.StatArmorPenetration,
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
			PseudoStat.PseudoStatRangedHitPercent,
			PseudoStat.PseudoStatRangedCritPercent,
			PseudoStat.PseudoStatRangedHastePercent,
		],
	),
	itemSwapSlots: [ItemSlot.ItemSlotMainHand, ItemSlot.ItemSlotOffHand, ItemSlot.ItemSlotRanged, ItemSlot.ItemSlotTrinket1, ItemSlot.ItemSlotTrinket2],
	defaults: {
		// Default equipped gear.
		gear: Presets.P3_BM_2H_6P_GEARSET.gear,
		// Default EP weights for sorting gear in the gear picker.
		epWeights: Presets.P1_BM_EP_PRESET.epWeights,
		softCapBreakpoints: [
			StatCap.fromPseudoStat(PseudoStat.PseudoStatRangedHitPercent, {
				breakpoints: [9],
				capType: StatCapType.TypeSoftCap,
				postCapEPs: [0],
			}),
		],
		rotationType: APLRotation_Type.TypeSimple,
		simpleRotation: Presets.WeaveRotation,
		other: Presets.OtherDefaults,
		// Default consumes settings.
		consumables: Presets.DefaultConsumables,
		// Default talents.
		talents: Presets.BMTalents.data,
		// Default spec-specific settings.
		specOptions: Presets.DefaultOptions,
		// Default raid/party buffs settings.
		raidBuffs: Presets.DefaultRaidBuffs,
		partyBuffs: Presets.DefaultPartyBuffs,
		individualBuffs: Presets.DefaultIndividualBuffs,
		debuffs: Presets.DefaultDebuffs,
	},

	// IconInputs to include in the 'Player' section on the settings tab.
	playerIconInputs: [HunterInputs.PetTypeInput(), HunterInputs.QuiverInput(), HunterInputs.AmmoInput()],
	// Buff and Debuff inputs to include/exclude, overriding the EP-based defaults.
	includeBuffDebuffInputs: [Stat.StatSpirit, Stat.StatSpellCritRating, Stat.StatSpellDamage],
	excludeBuffDebuffInputs: [],
	rotationInputs: HunterInputs.RotationInputs,
	// Inputs to include in the 'Other' section on the settings tab.
	otherInputs: {
		inputs: [
			other_inputs.TotemTwisting,
			HunterInputs.PetUptime(),
			HunterInputs.PetSingleAbility(),
			other_inputs.InputDelay,
			other_inputs.DistanceFromTarget,
			other_inputs.TankAssignment,
		],
	},

	presets: {
		epWeights: [Presets.P1_BM_EP_PRESET, Presets.P1_SV_EP_PRESET],
		// Preset talents that the user can quickly select.
		talents: [Presets.BMTalents, Presets.SVTalents],
		// Preset rotations that the user can quickly select.
		rotations: [Presets.WeaveSimple, Presets.TurretSimple, Presets.DefaultRotation],
		// Preset gear configurations that the user can quickly select.
		builds: [
			// Phase 1
			Presets.P1_PRESET_BUILD_PRE_RAID,
			Presets.P1_PRESET_BUILD_BM_2H_6P,
			Presets.P1_PRESET_BUILD_BM_2H_9P,
			Presets.P1_PRESET_BUILD_BM_DW_6P,
			Presets.P1_PRESET_BUILD_BM_DW_9P,
			Presets.P1_PRESET_BUILD_SV_2H_6P,
			Presets.P1_PRESET_BUILD_SV_2H_9P,
			Presets.P1_PRESET_BUILD_SV_DW_6P,
			Presets.P1_PRESET_BUILD_SV_DW_9P,

			// Phase 2
			Presets.P2_PRESET_BUILD_BM_2H_6P,
			Presets.P2_PRESET_BUILD_BM_2H_9P,
			Presets.P2_PRESET_BUILD_BM_DW_6P,
			Presets.P2_PRESET_BUILD_BM_DW_9P,
			Presets.P2_PRESET_BUILD_SV_2H_6P,
			Presets.P2_PRESET_BUILD_SV_DW_6P,

			// Phase 3
			Presets.P3_PRESET_BUILD_BM_2H_6P,
			Presets.P3_PRESET_BUILD_BM_2H_9P,
			Presets.P3_PRESET_BUILD_BM_DW_6P,
			Presets.P3_PRESET_BUILD_BM_DW_9P,
			Presets.P3_PRESET_BUILD_SV_2H_6P,
			Presets.P3_PRESET_BUILD_SV_2H_9P,
			Presets.P3_PRESET_BUILD_SV_DW_6P,
			Presets.P3_PRESET_BUILD_SV_DW_9P,

			// Phase 4
			Presets.P4_PRESET_BUILD_BM_2H_6P,
			Presets.P4_PRESET_BUILD_BM_2H_9P,
			Presets.P4_PRESET_BUILD_BM_DW_6P,
			Presets.P4_PRESET_BUILD_BM_DW_9P,
			Presets.P4_PRESET_BUILD_SV_2H_6P,
			Presets.P4_PRESET_BUILD_SV_2H_9P,
			Presets.P4_PRESET_BUILD_SV_DW_6P,
			Presets.P4_PRESET_BUILD_SV_DW_9P,
		],
		gear: [
			// Phase 1
			Presets.P1_PreRaid_GEARSET,
			Presets.P1_BM_2H_6P_GEARSET,
			Presets.P1_BM_2H_9P_GEARSET,
			Presets.P1_BM_DW_6P_GEARSET,
			Presets.P1_BM_DW_9P_GEARSET,
			Presets.P1_SV_2H_3P_GEARSET,
			Presets.P1_SV_2H_6P_GEARSET,
			Presets.P1_SV_DW_3P_GEARSET,
			Presets.P1_SV_DW_6P_GEARSET,

			// Phase 2
			Presets.P2_BM_2H_6P_GEARSET,
			Presets.P2_BM_2H_9P_GEARSET,
			Presets.P2_BM_DW_6P_GEARSET,
			Presets.P2_BM_DW_9P_GEARSET,
			Presets.P2_SV_2H_6P_GEARSET,
			Presets.P2_SV_DW_6P_GEARSET,

			// Phase 3
			Presets.P3_BM_2H_6P_GEARSET,
			Presets.P3_BM_2H_9P_GEARSET,
			Presets.P3_BM_DW_6P_GEARSET,
			Presets.P3_BM_DW_9P_GEARSET,
			Presets.P3_SV_2H_6P_GEARSET,
			Presets.P3_SV_2H_9P_GEARSET,
			Presets.P3_SV_DW_6P_GEARSET,
			Presets.P3_SV_DW_9P_GEARSET,

			// Phase 4
			Presets.P4_BM_2H_6P_GEARSET,
			Presets.P4_BM_2H_9P_GEARSET,
			Presets.P4_BM_DW_6P_GEARSET,
			Presets.P4_BM_DW_9P_GEARSET,
			Presets.P4_SV_2H_6P_GEARSET,
			Presets.P4_SV_2H_9P_GEARSET,
			Presets.P4_SV_DW_6P_GEARSET,
			Presets.P4_SV_DW_9P_GEARSET,
		],
	},

	autoRotation: (player: Player<Spec.SpecHunter>): APLRotation => {
		const rotation = APLRotation.clone(Presets.DefaultRotation.rotation.rotation!);
		const gear = player.getGear();
		const mainHandType = gear.getEquippedItem(ItemSlot.ItemSlotMainHand)?.item.handType;
		if (mainHandType !== HandType.HandTypeTwoHand) {
			rotation.valueVariables = AplUtils.withConstVariables(rotation.valueVariables, { 'Melee weave': 'false' });
		}
		return rotation;
	},

	simpleRotation: (player: Player<Spec.SpecHunter>, simple: SpecRotation<Spec.SpecHunter>, cooldowns: Cooldowns): APLRotation => {
		const actions = AplUtils.simpleCooldownActions(cooldowns);
		const rotation = APLRotation.clone(Presets.DefaultRotation.rotation.rotation!);

		const {
			viperStartManaPercent = 0.05,
			viperStopManaPercent = 0.25,
			meleeWeave = player.getEquippedItem(ItemSlot.ItemSlotMainHand)?.item.handType === HandType.HandTypeTwoHand,
			useMulti = true,
			useArcane = true,
			timeToWeave = 400,
		} = simple;

		rotation.valueVariables = AplUtils.withConstVariables(rotation.valueVariables, {
			'Viper start': `${viperStartManaPercent * 100}%`,
			'Viper stop': `${viperStopManaPercent * 100}%`,
			'Melee weave': String(meleeWeave),
			'Time to weave': `${timeToWeave}ms`,
			'Use Multi-Shot': String(useMulti),
			'Use Arcane Shot': String(useArcane),
		});

		return APLRotation.create({
			prepullActions: rotation.prepullActions,
			priorityList: AplUtils.withActionsFirst(actions, rotation),
			groups: rotation.groups,
			valueVariables: rotation.valueVariables,
		});
	},

	reforge: {},
});
