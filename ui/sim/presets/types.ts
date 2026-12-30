import { Player as PlayerProto, ReforgeSettings } from '@generated/proto/api';
import { APLRotation_Type as APLRotationType } from '@generated/proto/apl';
import {
	ConsumesSpec,
	Debuffs,
	Encounter as EncounterProto,
	EquipmentSpec,
	Faction,
	HealingModel,
	IndividualBuffs,
	ItemSwap,
	PartyBuffs,
	Race,
	RaidBuffs,
	Target as TargetProto,
	UnitReference,
} from '@generated/proto/common';
import { SavedRotation, SavedTalents } from '@generated/proto/ui';

import type { Phase } from '../constants/other';
import type { Player } from '../player/player';
import type { SpecOptions } from '../proto/spec_types';
import type { Stats } from '../proto/stats';

export interface PresetBase {
	name: string;
	tooltip?: string;
	enableWhen?: (obj: Player<any>) => boolean;
	onLoad?: (player: Player<any>) => void;
	// TBC-only grouping, read by ui/app's preset group picker: which content phase a
	// preset belongs to, and an optional named section within that phase.
	phase?: Phase;
	group?: string;
}

export interface PresetOptionsBase extends Pick<PresetBase, 'onLoad'> {
	customCondition?: (player: Player<any>) => boolean;
	phase?: Phase;
	group?: string;
}

export interface PresetGear extends PresetBase {
	gear: EquipmentSpec;
}
export interface PresetGearOptions extends PresetOptionsBase, Pick<PresetBase, 'tooltip'> {
	faction?: Faction;
}

export interface PresetTalents {
	name: string;
	data: SavedTalents;
	enableWhen?: (obj: Player<any>) => boolean;
}

export interface PresetTalentsOptions {
	customCondition?: (player: Player<any>) => boolean;
}

export interface PresetRotation extends PresetBase {
	rotation: SavedRotation;
}
export interface PresetRotationOptions extends Pick<PresetOptionsBase, 'onLoad'> {
	talents?: number[];
}

export interface PresetEpWeights extends PresetBase {
	epWeights: Stats;
}
export interface PresetEpWeightsOptions extends PresetOptionsBase {}

export interface PresetItemSwap extends PresetBase {
	itemSwap: ItemSwap;
}

export interface PresetEncounter extends PresetBase {
	encounter?: EncounterProto;
	presetPath?: string;
	// For a boss the sim has no preset of: what it changes on the first target of the one `presetPath` names.
	editTarget?: (target: TargetProto) => void;
	healingModel?: HealingModel;
	tanks?: UnitReference[];
	targetDummies?: number;
}
export interface PresetEncounterOptions extends PresetOptionsBase {}

type PresetPlayerOptions = Partial<
	Pick<
		PlayerProto,
		| 'reactionTimeMs'
		| 'reactionTimeMaxMs'
		| 'channelClipDelayMs'
		| 'channelClipDelayMaxMs'
		| 'inFrontOfTarget'
		| 'distanceFromTarget'
		| 'profession1'
		| 'profession2'
		| 'shattFaction'
		| 'enableItemSwap'
		| 'itemSwap'
	>
>;

export interface PresetSettings extends PresetBase {
	race?: Race;
	raidBuffs?: RaidBuffs;
	partyBuffs?: PartyBuffs;
	buffs?: IndividualBuffs;
	debuffs?: Debuffs;
	consumables?: ConsumesSpec;
	specOptions?: Partial<SpecOptions<any>>;
	playerOptions?: PresetPlayerOptions;
}

export interface PresetBuild {
	name: string;
	phase?: Phase;
	group?: string;
	gear?: PresetGear;
	itemSwap?: PresetItemSwap;
	talents?: PresetTalents;
	rotation?: PresetRotation;
	rotationType?: APLRotationType;
	epWeights?: PresetEpWeights;
	encounter?: PresetEncounter;
	settings?: PresetSettings;
	reforgeSettings?: ReforgeSettings;
}

export interface PresetBuildOptions extends Omit<PresetBuild, 'name'> {}
