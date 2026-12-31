import { ConsumesSpec, Debuffs, Faction, IndividualBuffs, PartyBuffs, RaidBuffs, Spec } from '@generated/proto/common';
import { Player } from '@sim/player/player';
import { ActionId } from '@sim/proto/action_id';
import { Party } from '@sim/raid/party';
import { Raid } from '@sim/raid/raid';

import * as InputHelpers from './input_helpers';

export type IconInputConfig<ModObject, T> = InputHelpers.TypedIconPickerConfig<ModObject, T> | InputHelpers.TypedIconEnumPickerConfig<ModObject, T>;

// Where each buff and debuff message is read and written. The race is a source beside the message because `ofFaction` reads it.
const RAID_BUFFS = {
	getModObject: (player: Player<any>) => player,
	getValue: (player: Player<any>) => player.getRaid()!.getBuffs(),
	setValue: (player: Player<any>, newVal: RaidBuffs) => player.getRaid()!.setBuffs(newVal),
	storeField: ['raid:buffs', 'race'] as const,
};
const PLAYER_BUFFS = {
	getModObject: (player: Player<any>) => player,
	getValue: (player: Player<any>) => player.getBuffs(),
	setValue: (player: Player<any>, newVal: IndividualBuffs) => player.setBuffs(newVal),
	storeField: ['buffs', 'race'] as const,
};
const PARTY_BUFFS = {
	getModObject: (player: Player<any>) => player.getParty()!,
	getValue: (party: Party) => party.getBuffs(),
	setValue: (party: Party, newVal: PartyBuffs) => party.setBuffs(newVal),
	storeField: 'raid:partyBuffs' as const,
};
const DEBUFFS = {
	getModObject: (player: Player<any>) => player.getRaid()!,
	getValue: (raid: Raid) => raid.getDebuffs(),
	setValue: (raid: Raid, newVal: Debuffs) => raid.setDebuffs(newVal),
	storeField: 'raid:debuffs' as const,
};

const ofFaction = (faction?: Faction) => (player: Player<any>) => !faction || faction == player.getFaction();

interface BooleanInputConfig<T> {
	actionId: ActionId;
	fieldName: keyof T;
	value?: number;
	label?: string;
	// Faction comes off the player's race, so only the factories whose mod object is the player can
	// honour it.
	faction?: Faction;
	showWhen?: (player: Player<any>) => boolean;
	enableWhen?: (player: Player<any>) => boolean;
}

export const makeBooleanRaidBuffInput = <SpecType extends Spec>(
	config: BooleanInputConfig<RaidBuffs>,
): InputHelpers.TypedIconPickerConfig<Player<SpecType>, boolean> => {
	return InputHelpers.makeBooleanIconInput<any, RaidBuffs, Player<SpecType>>(
		{
			...RAID_BUFFS,
			showWhen: ofFaction(config.faction),
			enableWhen: config.enableWhen,
		},
		config.actionId,
		config.fieldName,
		config.value,
		config.label,
	);
};
export const makeBooleanIndividualBuffInput = <SpecType extends Spec>(
	config: BooleanInputConfig<IndividualBuffs>,
): InputHelpers.TypedIconPickerConfig<Player<SpecType>, boolean> => {
	return InputHelpers.makeBooleanIconInput<any, IndividualBuffs, Player<SpecType>>(
		{
			...PLAYER_BUFFS,
			showWhen: (player: Player<SpecType>) => ofFaction(config.faction)(player) && (!config.showWhen || config.showWhen(player)),
			enableWhen: config.enableWhen,
		},
		config.actionId,
		config.fieldName,
		config.value,
		config.label,
	);
};

export const makeBooleanPartyBuffInput = <SpecType extends Spec>(
	config: Omit<BooleanInputConfig<PartyBuffs>, 'showWhen' | 'faction' | 'enableWhen'> & {
		showWhen?: (party: Party) => boolean;
		enableWhen?: (party: Party) => boolean;
	},
): InputHelpers.TypedIconPickerConfig<Player<SpecType>, boolean> => {
	return InputHelpers.makeBooleanIconInput<any, PartyBuffs, Party>(
		{
			...PARTY_BUFFS,
			showWhen: config.showWhen,
			enableWhen: config.enableWhen,
			// `race` too: the Draenei racials gate their showWhen on the party leader's race, and race
			// lives in the player slice, so a party-buff subscription alone never sees a race change.
			storeField: ['raid:partyBuffs', 'race'],
		},
		config.actionId,
		config.fieldName,
		config.value,
		config.label,
	);
};

export const makeBooleanConsumeInput = <SpecType extends Spec>(
	config: BooleanInputConfig<ConsumesSpec>,
): InputHelpers.TypedIconPickerConfig<Player<SpecType>, boolean> => {
	return InputHelpers.makeBooleanIconInput<any, ConsumesSpec, Player<SpecType>>(
		{
			getModObject: (player: Player<SpecType>) => player,
			getValue: (player: Player<SpecType>) => player.getConsumes(),
			setValue: (player: Player<SpecType>, newVal: ConsumesSpec) => player.setConsumes(newVal),
			storeField: ['consumables', 'profession1', 'profession2'],
			showWhen: (player: Player<SpecType>) => !config.showWhen || config.showWhen(player),
			enableWhen: config.enableWhen,
		},
		config.actionId,
		config.fieldName,
		config.value,
	);
};
export const makeBooleanDebuffInput = <SpecType extends Spec>(
	config: BooleanInputConfig<Debuffs>,
): InputHelpers.TypedIconPickerConfig<Player<SpecType>, boolean> => {
	return InputHelpers.makeBooleanIconInput<any, Debuffs, Player<SpecType>>(
		{
			getModObject: (player: Player<SpecType>) => player,
			getValue: (player: Player<SpecType>) => player.getRaid()!.getDebuffs(),
			setValue: (player: Player<SpecType>, newVal: Debuffs) => player.getRaid()!.setDebuffs(newVal),
			storeField: 'raid:debuffs',
			enableWhen: config.enableWhen,
		},
		config.actionId,
		config.fieldName,
		config.value,
		config.label,
	);
};

interface TristateInputConfig<T, ModObject = Player<any>> {
	actionId: ActionId;
	impId: ActionId;
	fieldName: keyof T;
	// See BooleanInputConfig: unhonourable off the player, so the party and raid variants omit it.
	faction?: Faction;
	label?: string;
	enableWhen?: (obj: ModObject) => boolean;
}

export const makeTristateRaidBuffInput = <SpecType extends Spec>(
	config: TristateInputConfig<RaidBuffs>,
): InputHelpers.TypedIconPickerConfig<Player<SpecType>, number> => {
	return InputHelpers.makeTristateIconInput<any, RaidBuffs, Player<SpecType>>(
		{
			...RAID_BUFFS,
			showWhen: ofFaction(config.faction),
			enableWhen: config.enableWhen,
		},
		config.actionId,
		config.impId,
		config.fieldName,
		config.label,
	);
};

export const makeTristateIndividualBuffInput = <SpecType extends Spec>(
	config: TristateInputConfig<IndividualBuffs>,
): InputHelpers.TypedIconPickerConfig<Player<SpecType>, number> => {
	return InputHelpers.makeTristateIconInput<any, IndividualBuffs, Player<SpecType>>(
		{
			...PLAYER_BUFFS,
			showWhen: ofFaction(config.faction),
			enableWhen: config.enableWhen,
		},
		config.actionId,
		config.impId,
		config.fieldName,
		config.label,
	);
};

export const makeTristatePartyBuffInput = <SpecType extends Spec>(
	config: Omit<TristateInputConfig<PartyBuffs, Party>, 'faction'>,
): InputHelpers.TypedIconPickerConfig<Player<SpecType>, number> => {
	return InputHelpers.makeTristateIconInput<any, PartyBuffs, Party>(
		{
			...PARTY_BUFFS,
			enableWhen: config.enableWhen,
		},
		config.actionId,
		config.impId,
		config.fieldName,
		config.label,
	);
};

export const makeTristateDebuffInput = <SpecType extends Spec>(
	config: Omit<TristateInputConfig<Debuffs, Raid>, 'faction'>,
): InputHelpers.TypedIconPickerConfig<Player<SpecType>, number> => {
	return InputHelpers.makeTristateIconInput<any, Debuffs, Raid>(
		{
			...DEBUFFS,
			enableWhen: config.enableWhen,
		},
		config.actionId,
		config.impId,
		config.fieldName,
		config.label,
	);
};

interface QuadStateInputConfig<T> {
	actionId: ActionId;
	impId: ActionId;
	impId2: ActionId;
	fieldName: keyof T;
	fieldNameImp2: keyof T;
	label?: string;
}

export const makeQuadstateDebuffInput = <SpecType extends Spec>(
	config: QuadStateInputConfig<Debuffs>,
): InputHelpers.TypedIconPickerConfig<Player<SpecType>, number> => {
	return InputHelpers.makeQuadstateIconInput<any, Debuffs, Raid>(
		DEBUFFS,
		config.actionId,
		config.impId,
		config.impId2,
		config.fieldName,
		config.fieldNameImp2,
		config.label,
	);
};

export const makeQuadstatePartyBuffInput = <SpecType extends Spec>(
	config: QuadStateInputConfig<PartyBuffs>,
): InputHelpers.TypedIconPickerConfig<Player<SpecType>, number> => {
	return InputHelpers.makeQuadstateIconInput<any, PartyBuffs, Party>(
		PARTY_BUFFS,
		config.actionId,
		config.impId,
		config.impId2,
		config.fieldName,
		config.fieldNameImp2,
		config.label,
	);
};

interface MultiStateInputConfig<T> {
	actionId: ActionId;
	label?: string;
	numStates: number;
	fieldName: keyof T;
	multiplier?: number;
	// See BooleanInputConfig: unhonourable off the player, so the party variant omits it.
	faction?: Faction;
}

export const makeMultistateRaidBuffInput = <SpecType extends Spec>(
	config: MultiStateInputConfig<RaidBuffs>,
): InputHelpers.TypedIconPickerConfig<Player<SpecType>, number> => {
	return InputHelpers.makeMultistateIconInput<any, RaidBuffs, Player<SpecType>>(
		{
			...RAID_BUFFS,
			showWhen: ofFaction(config.faction),
		},
		config.actionId,
		config.numStates,
		config.fieldName,
		config.multiplier,
		config.label,
	);
};
export const makeMultistateIndividualBuffInput = <SpecType extends Spec>(
	config: MultiStateInputConfig<IndividualBuffs>,
): InputHelpers.TypedIconPickerConfig<Player<SpecType>, number> => {
	return InputHelpers.makeMultistateIconInput<any, IndividualBuffs, Player<SpecType>>(
		{
			...PLAYER_BUFFS,
			showWhen: ofFaction(config.faction),
		},
		config.actionId,
		config.numStates,
		config.fieldName,
		config.multiplier,
		config.label,
	);
};

export const makeMultistatePartyBuffInput = <SpecType extends Spec>(
	config: Omit<MultiStateInputConfig<PartyBuffs>, 'faction'>,
): InputHelpers.TypedIconPickerConfig<Player<SpecType>, number> => {
	return InputHelpers.makeMultistateIconInput<any, PartyBuffs, Party>(
		PARTY_BUFFS,
		config.actionId,
		config.numStates,
		config.fieldName,
		config.multiplier,
		config.label,
	);
};

// interface EnumInputConfig<ModObject, Message, T> {
// 	fieldName: keyof Message
// 	values: Array<IconEnumValueConfig<ModObject, T>>
// 	direction?: IconEnumPickerDirection
// 	numColumns?: number
// 	faction?: Faction
// }

// export function makeEnumIndividualBuffInput<SpecType extends Spec>(config: EnumInputConfig<Player<SpecType>, IndividualBuffs, number>): InputHelpers.TypedIconEnumPickerConfig<Player<SpecType>, number> {
// 	return InputHelpers.makeEnumIconInput<any, IndividualBuffs, Player<SpecType>, number>({
// 		getModObject: (player: Player<SpecType>) => player,
// 		showWhen: (player: Player<SpecType>) =>
// 			(!config.faction || config.faction == player.getFaction()),
// 		getValue: (player: Player<SpecType>) => player.getBuffs(),
// 		setValue: (player: Player<SpecType>, newVal: IndividualBuffs) => player.setBuffs(newVal),
// 	}, config.fieldName, config.values, config.numColumns, config.direction || IconEnumPickerDirection.Vertical)
// };
