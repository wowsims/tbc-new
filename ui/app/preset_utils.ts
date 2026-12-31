import { APLRotation, APLRotation_Type as APLRotationType } from '@generated/proto/apl';
import { Cooldowns, Encounter as EncounterProto, EquipmentSpec, HealingModel, ItemSwap, PseudoStat, Spec, Stat, UnitReference } from '@generated/proto/common';
import { IndividualSimSettings, SavedRotation, SavedTalents } from '@generated/proto/ui';
import i18n from '@i18n/config';
import { Player } from '@sim/player/player';
import type {
	PresetBuild,
	PresetBuildOptions,
	PresetEncounter,
	PresetEncounterOptions,
	PresetEpWeights,
	PresetEpWeightsOptions,
	PresetGear,
	PresetGearOptions,
	PresetItemSwap,
	PresetOptionsBase,
	PresetRotation,
	PresetRotationOptions,
	PresetSettings,
	PresetTalents,
	PresetTalentsOptions,
} from '@sim/presets/types';
import { specTypeFunctions } from '@sim/proto/spec_functions';
import type { SpecRotation } from '@sim/proto/spec_types';
import { Stats } from '@sim/proto/stats';

export type {
	PresetBase,
	PresetBuild,
	PresetBuildOptions,
	PresetEncounter,
	PresetEncounterOptions,
	PresetEpWeights,
	PresetEpWeightsOptions,
	PresetGear,
	PresetGearOptions,
	PresetItemSwap,
	PresetOptionsBase,
	PresetRotation,
	PresetRotationOptions,
	PresetSettings,
	PresetTalents,
	PresetTalentsOptions,
} from '@sim/presets/types';

const allOf = (conditions: Array<(player: Player<any>) => boolean>) =>
	conditions.length ? (player: Player<any>) => conditions.every(cond => cond(player)) : undefined;

export const makePresetGear = (name: string, gearJson: any, options?: PresetGearOptions): PresetGear => {
	const gear = EquipmentSpec.fromJson(gearJson);
	return makePresetGearHelper(name, gear, options || {});
};

const makePresetGearHelper = (name: string, gear: EquipmentSpec, options: PresetGearOptions): PresetGear => {
	const conditions: Array<(player: Player<any>) => boolean> = [];

	if (options.faction !== undefined) {
		conditions.push((player: Player<any>) => player.getFaction() == options.faction);
	}
	if (options.customCondition !== undefined) {
		conditions.push(options.customCondition);
	}

	return {
		name,
		tooltip: options.tooltip || i18n.t('sim.basic_bis_disclaimer'),
		gear,
		enableWhen: allOf(conditions),
		onLoad: options?.onLoad,
		// The gear tab groups its preset chips by phase and named group.
		phase: options.phase,
		group: options.group,
	};
};

export const makePresetTalents = (name: string, talents: string | SavedTalents, options?: PresetTalentsOptions): PresetTalents => {
	const data = typeof talents === 'string' ? SavedTalents.create({ talentsString: talents }) : talents;
	const conditions: Array<(player: Player<any>) => boolean> = [];
	if (options && options.customCondition) {
		conditions.push(options.customCondition);
	}

	return {
		name,
		data,
		enableWhen: allOf(conditions),
	};
};

export const makePresetEpWeights = (name: string, epWeights: Stats, options?: PresetEpWeightsOptions): PresetEpWeights => {
	return makePresetEpWeightHelper(name, epWeights, options || {});
};

const makePresetEpWeightHelper = (name: string, epWeights: Stats, options?: PresetEpWeightsOptions): PresetEpWeights => {
	const conditions: Array<(player: Player<any>) => boolean> = [];
	if (options?.customCondition !== undefined) {
		conditions.push(options.customCondition);
	}

	return {
		name,
		epWeights,
		enableWhen: allOf(conditions),
		onLoad: options?.onLoad,
	};
};

// JSON shape for an EP preset read from a file. Enum keys are stored as names so they stay stable across
// proto regenerations.
export type PresetEpWeightsJson = {
	name: string;
	stats?: Partial<Record<keyof typeof Stat, number>>;
	pseudoStats?: Partial<Record<keyof typeof PseudoStat, number>>;
};

export const makePresetEpWeightsFromJSON = (json: PresetEpWeightsJson, options?: PresetEpWeightsOptions): PresetEpWeights => {
	// A key that is not an enum member resolves to `undefined` and would otherwise silently drop
	// that weight — TypeScript cannot check an imported .json's key strings against the enum.
	const statsMap: Partial<Record<Stat, number>> = {};
	Object.entries(json.stats ?? {}).forEach(([key, value]) => {
		const stat: Stat | undefined = Stat[key as keyof typeof Stat];
		if (stat === undefined) throw new Error(`Unknown stat '${key}' in EP preset '${json.name}'.`);
		statsMap[stat] = value;
	});

	const pseudoStatsMap: Partial<Record<PseudoStat, number>> = {};
	Object.entries(json.pseudoStats ?? {}).forEach(([key, value]) => {
		const pseudoStat: PseudoStat | undefined = PseudoStat[key as keyof typeof PseudoStat];
		if (pseudoStat === undefined) throw new Error(`Unknown pseudo stat '${key}' in EP preset '${json.name}'.`);
		pseudoStatsMap[pseudoStat] = value;
	});

	return makePresetEpWeights(json.name, Stats.fromMap(statsMap, pseudoStatsMap), options);
};

// JSON shape for presets/talents/*.talents.json. TBC's SavedTalents is a single per-tree talent
// string — there are no glyphs anywhere in the proto, so there is nothing else to resolve.
export type PresetTalentsJson = {
	name: string;
	talentsString?: string;
};

export const makePresetTalentsFromJSON = (json: PresetTalentsJson, options?: PresetTalentsOptions): PresetTalents =>
	makePresetTalents(json.name, SavedTalents.create({ talentsString: json.talentsString }), options);

export const makePresetAPLRotation = (name: string, rotationJson: any, options?: PresetRotationOptions): PresetRotation => {
	const rotation = SavedRotation.create({
		rotation: APLRotation.fromJson(rotationJson),
	});

	return makePresetRotationHelper(name, rotation, options);
};

export const makePresetSimpleRotation = <SpecType extends Spec>(
	name: string,
	spec: SpecType,
	simpleRotation: SpecRotation<SpecType>,
	options?: PresetRotationOptions,
): PresetRotation => {
	const isTankSpec = spec == Spec.SpecFeralBearDruid || spec == Spec.SpecProtectionPaladin || spec == Spec.SpecProtectionWarrior;
	const rotation = SavedRotation.create({
		rotation: {
			type: APLRotationType.TypeSimple,
			simple: {
				specRotationJson: JSON.stringify(specTypeFunctions[spec].rotationToJson(simpleRotation)),
				cooldowns: Cooldowns.create({
					hpPercentForDefensives: isTankSpec ? 0.4 : 0,
				}),
			},
		},
	});

	return makePresetRotationHelper(name, rotation, options);
};

const makePresetRotationHelper = (name: string, rotation: SavedRotation, options?: PresetRotationOptions): PresetRotation => {
	const conditions: Array<(player: Player<any>) => boolean> = [];
	if (options?.talents != undefined) {
		conditions.push((player: Player<any>) => (options.talents || []).join('') === player.getTalentTreePoints().join(''));
	}
	return {
		name,
		rotation,
		enableWhen: allOf(conditions),
		onLoad: options?.onLoad,
	};
};

export const makePresetEncounter = (
	name: string,
	encounter?: EncounterProto,
	healingModel?: HealingModel,
	tanks?: UnitReference[],
	targetDummies?: number,
	options?: PresetEncounterOptions,
): PresetEncounter => {
	return {
		name,
		encounter,
		targetDummies,
		tanks,
		healingModel,
		...options,
	};
};

export const makePresetItemSwapGear = (name: string, itemSwapJson: any): PresetItemSwap => {
	const itemSwap = ItemSwap.fromJson(itemSwapJson);
	return makePresetItemSwapGearHelper(name, itemSwap);
};

export const makePresetItemSwapGearHelper = (name: string, itemSwap: ItemSwap): PresetItemSwap => {
	return {
		name,
		itemSwap,
	};
};

// The tank specs' encounter builds state no spec options and do set where the player stands, so every file with a
// player sets the player's settings.
const makePresetSettingsHelper = (name: string, spec: Spec, simSettings: IndividualSimSettings): PresetSettings => {
	const settings: PresetSettings = { name };

	if (simSettings.player?.race) {
		settings.race = simSettings.player.race;
	}

	if (simSettings.player) {
		settings.specOptions = specTypeFunctions[spec].optionsFromPlayer(simSettings.player);

		if (simSettings.player.buffs) {
			settings.buffs = simSettings.player.buffs;
		}

		if (simSettings.player.consumables) {
			settings.consumables = simSettings.player.consumables;
		}

		settings.playerOptions = {
			inFrontOfTarget: simSettings.player.inFrontOfTarget,
			distanceFromTarget: simSettings.player.distanceFromTarget,
			enableItemSwap: simSettings.player.enableItemSwap,
		};

		// proto3 cannot tell an absent scalar from a zero one, so a JSON that never mentions these
		// timings parses to 0 for both. Leaving the field out here lets `applyBuild` still honour a
		// hand-written preset that means 0.
		// A build that states its reaction or clip delay states its top with it, so a fixed one over a ranged default
		// stays fixed.
		if (simSettings.player.reactionTimeMs) {
			settings.playerOptions.reactionTimeMs = simSettings.player.reactionTimeMs;
			settings.playerOptions.reactionTimeMaxMs = simSettings.player.reactionTimeMaxMs;
		}

		if (simSettings.player.channelClipDelayMs || simSettings.player.channelClipDelayMaxMs) {
			settings.playerOptions.channelClipDelayMs = simSettings.player.channelClipDelayMs;
			settings.playerOptions.channelClipDelayMaxMs = simSettings.player.channelClipDelayMaxMs;
		}

		if (!!simSettings.player.profession1) {
			settings.playerOptions.profession1 = simSettings.player.profession1;
		}

		if (!!simSettings.player.profession2) {
			settings.playerOptions.profession2 = simSettings.player.profession2;
		}

		if (simSettings.player.shattFaction) {
			settings.playerOptions.shattFaction = simSettings.player.shattFaction;
		}

		if (simSettings.player.itemSwap) {
			settings.playerOptions.itemSwap = simSettings.player.itemSwap;
		}
	}

	if (simSettings.raidBuffs) {
		settings.raidBuffs = simSettings.raidBuffs;
	}

	if (simSettings.partyBuffs) {
		settings.partyBuffs = simSettings.partyBuffs;
	}

	if (simSettings.debuffs) {
		settings.debuffs = simSettings.debuffs;
	}

	return settings;
};

export const makePresetBuild = (name: string, options: PresetBuildOptions): PresetBuild => {
	return { name, ...options };
};

export const makePresetBuildFromJSON = (
	name: string,
	spec: Spec,
	json: any,
	{ settings: customSimSettings, ...customBuildOptions }: PresetBuildOptions = {},
	options?: PresetOptionsBase,
): PresetBuild => {
	const simSettings = IndividualSimSettings.fromJson(json, { ignoreUnknownFields: true });
	const buildConfig: PresetBuildOptions = {};

	if (simSettings.player) {
		if (simSettings.player.equipment) {
			buildConfig.gear = makePresetGear(name, simSettings.player.equipment, options);
		}

		if (simSettings.player?.talentsString) {
			buildConfig.talents = makePresetTalents(name, simSettings.player.talentsString, options);
		}

		if (simSettings.player?.rotation?.type === APLRotationType.TypeAuto) {
			buildConfig.rotationType = APLRotationType.TypeAuto;
		} else if (simSettings.player?.rotation) {
			buildConfig.rotation = makePresetRotationHelper(name, SavedRotation.create({ rotation: simSettings.player.rotation }), options);
		}
	}

	if (simSettings.encounter) {
		buildConfig.encounter = makePresetEncounter(
			name,
			simSettings.encounter,
			simSettings.player?.healingModel,
			simSettings.tanks,
			simSettings.targetDummies,
			options,
		);
	}

	const settings = makePresetSettingsHelper(name, spec, simSettings);
	if (Object.keys(settings).length > 1 || customSimSettings) {
		buildConfig.settings = { ...settings, ...customSimSettings };
	}

	if (simSettings.epWeightsStats) {
		buildConfig.epWeights = makePresetEpWeightHelper(name, Stats.fromProto(simSettings.epWeightsStats), options);
	}

	if (simSettings.reforgeSettings) {
		buildConfig.reforgeSettings = simSettings.reforgeSettings;
	}

	return makePresetBuild(name, { ...buildConfig, ...customBuildOptions });
};
