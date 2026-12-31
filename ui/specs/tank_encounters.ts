import { makePresetBuildFromJSON, type PresetBuild, type PresetBuildOptions, type PresetEncounter } from '@app/preset_utils';
import {
	Class,
	Encounter,
	HealingModel,
	MobType,
	type Spec,
	Stat,
	type Target,
	type TargetInput,
	UnitReference,
	UnitReference_Type,
} from '@generated/proto/common';
import { ENCOUNTER_DEFAULTS } from '@sim/constants/encounter';

// The encounters every tank spec offers: the length of the fight and the healing on the tank. The boss is the sim's own
// preset (sim/encounters), taken from the database when the encounter loads.
const tankEncounter = (
	name: string,
	presetPath: string,
	{ duration, durationVariation }: Pick<Encounter, 'duration' | 'durationVariation'>,
	healing: Pick<HealingModel, 'hps' | 'cadenceSeconds' | 'cadenceVariation' | 'absorbFrac' | 'inspirationUptime'>,
	editTarget?: PresetEncounter['editTarget'],
): PresetEncounter => ({
	name,
	presetPath,
	editTarget,
	encounter: Encounter.create({ ...ENCOUNTER_DEFAULTS, duration, durationVariation }),
	healingModel: HealingModel.create({ ...healing, burstWindow: 6 }),
	tanks: [UnitReference.create({ type: UnitReference_Type.Player })],
	targetDummies: 0,
});

const setInputs = (target: Target, values: Record<string, Partial<TargetInput>>) =>
	target.targetInputs.forEach(input => Object.assign(input, values[input.label]));

const DEFAULT_HEALING = { hps: 2200, cadenceSeconds: 0.4, cadenceVariation: 1.2, absorbFrac: 0.02, inspirationUptime: 0.25 };

export const RaidTargetEncounter = tankEncounter('Default', 'Default/Raid Target', ENCOUNTER_DEFAULTS, DEFAULT_HEALING);

export const KarazhanEncounter = tankEncounter(
	'Karazhan (Boss Average)',
	'Default/Custom Boss',
	{ duration: 60, durationVariation: 30 },
	{ hps: 1288, cadenceSeconds: 1.5, cadenceVariation: 1, absorbFrac: 0.02, inspirationUptime: 0.1 },
	target => {
		target.minBaseDamage = 11850;
		setInputs(target, {
			'Has Magic spell': { boolValue: true },
			'Magic spell cooldown': { numberValue: 15 },
			'Magic spell min damage': { numberValue: 4000 },
			'Magic spell max damage': { numberValue: 6000 },
			'Magic Spell School': { enumValue: 1 },
		});
	},
);

export const MagtheridonEncounter = tankEncounter('Magtheridon', "Magtheridon's Lair/Magtheridon 25", ENCOUNTER_DEFAULTS, DEFAULT_HEALING);

export const MorogrimEncounter = tankEncounter(
	'Morogrim',
	'Serpent Shrine Cavern/Morogrim Tidewalker 25',
	{ duration: 180, durationVariation: 30 },
	{ hps: 3300, cadenceSeconds: 1.5, cadenceVariation: 1, absorbFrac: 0.02, inspirationUptime: 0.12 },
);

export const HydrossEncounter = tankEncounter('Hydross', 'Serpent Shrine Cavern/Hydross the Unstable 25', ENCOUNTER_DEFAULTS, {
	hps: 2244,
	cadenceSeconds: 1.5,
	cadenceVariation: 1,
	absorbFrac: 0.02,
	inspirationUptime: 0.13,
});

export const GorefiendEncounter = tankEncounter(
	'Teron Gorefiend',
	'Default/Custom Boss',
	{ duration: 118, durationVariation: 12 },
	{ hps: 4168, cadenceSeconds: 0.27, cadenceVariation: 0.76, absorbFrac: 0.01, inspirationUptime: 0.16 },
	target => {
		target.mobType = MobType.MobTypeUndead;
		target.unitClass = Class.ClassPaladin; // Has mana (EV-0047).
		target.stats[Stat.StatArmor] = 6193;
		target.stats[Stat.StatHealth] = 5007750;
		target.minBaseDamage = 19688;
	},
);

export const ArchimondeEncounter = tankEncounter(
	'Archimonde',
	'Battle for Mount Hyjal/Archimonde 25',
	{ duration: 140, durationVariation: 22 },
	{ hps: 3537, cadenceSeconds: 0.3, cadenceVariation: 0.81, absorbFrac: 0.016, inspirationUptime: 0.18 },
);

// The tank stands in front of the boss, in melee range, with item swap off.
export const tankEncounterBuild = (spec: Spec, encounter: PresetEncounter, options?: PresetBuildOptions): PresetBuild =>
	makePresetBuildFromJSON(encounter.name, spec, { player: { inFrontOfTarget: true } }, { encounter, ...options });
