import { TristateEffect, UnitReference } from '@generated/proto/common';
import i18n from '@i18n/config';
import { tankIndexOptions } from '@i18n/localization';
import { Player } from '@sim/player/player';
import { emptyUnitReference } from '@sim/proto/utils';
import type { InputConfig } from '@sim/spec_config';

const INPUT_DELAY_FIELDS = ['reactionTime', 'reactionTimeMax', 'channelClipDelay', 'channelClipDelayMax'] as const;
// The healing-model inputs below are enabled only while the player is one of the
// raid's tanks, so they have to re-evaluate on a tank-assignment change as well as
// on their own value.
const HEALING_MODEL_FIELDS = ['healingModel', 'raid:tanks'] as const;

// A top below its base means a fixed value, as the sim reads it, so a typed top between 0 and the base is lifted
// to the base, and a base raised past the top lifts the top the same way (an equal top draws the same value every time). 0 stays, it is the way to say fixed.
const clampRangeMax = (max: number, base: number) => (max > 0 && max < base ? base : max);

export const InputDelay = {
	positive: true,
	id: 'input-delay',
	type: 'number' as const,
	label: i18n.t('settings_tab.other.input_delay.label'),
	labelTooltip: i18n.t('settings_tab.other.input_delay.tooltip'),
	storeField: INPUT_DELAY_FIELDS,
	getValue: (player: Player<any>) => player.getReactionTime(),
	setValue: (player: Player<any>, newValue: number) => {
		player.setReactionTime(newValue);
		player.setReactionTimeMax(clampRangeMax(player.getReactionTimeMax(), newValue));
	},
};

export const InputDelayMax = {
	positive: true,
	id: 'input-delay-max',
	type: 'number' as const,
	label: i18n.t('settings_tab.other.input_delay_max.label'),
	labelTooltip: i18n.t('settings_tab.other.input_delay_max.tooltip'),
	storeField: INPUT_DELAY_FIELDS,
	getValue: (player: Player<any>) => player.getReactionTimeMax(),
	setValue: (player: Player<any>, newValue: number) => {
		player.setReactionTimeMax(clampRangeMax(newValue, player.getReactionTime()));
	},
};

export const ChannelClipDelay = {
	positive: true,
	id: 'channel-clip-delay',
	type: 'number' as const,
	label: i18n.t('settings_tab.other.channel_clip_delay.label'),
	labelTooltip: i18n.t('settings_tab.other.channel_clip_delay.tooltip'),
	storeField: INPUT_DELAY_FIELDS,
	getValue: (player: Player<any>) => player.getChannelClipDelay(),
	setValue: (player: Player<any>, newValue: number) => {
		player.setChannelClipDelay(newValue);
		player.setChannelClipDelayMax(clampRangeMax(player.getChannelClipDelayMax(), newValue));
	},
};

export const ChannelClipDelayMax = {
	positive: true,
	id: 'channel-clip-delay-max',
	type: 'number' as const,
	label: i18n.t('settings_tab.other.channel_clip_delay_max.label'),
	labelTooltip: i18n.t('settings_tab.other.channel_clip_delay_max.tooltip'),
	storeField: INPUT_DELAY_FIELDS,
	getValue: (player: Player<any>) => player.getChannelClipDelayMax(),
	setValue: (player: Player<any>, newValue: number) => {
		player.setChannelClipDelayMax(clampRangeMax(newValue, player.getChannelClipDelay()));
	},
};

export const InFrontOfTarget = {
	id: 'in-front-of-target',
	type: 'boolean' as const,
	label: i18n.t('settings_tab.other.in_front_of_target.label'),
	labelTooltip: i18n.t('settings_tab.other.in_front_of_target.tooltip'),
	storeField: 'inFrontOfTarget' as const,
	getValue: (player: Player<any>) => player.getInFrontOfTarget(),
	setValue: (player: Player<any>, newValue: boolean) => {
		player.setInFrontOfTarget(newValue);
	},
};

export const DistanceFromTarget = {
	id: 'distance-from-target',
	type: 'number' as const,
	float: true,
	maxDecimalDigits: 2,
	positive: true,
	label: i18n.t('settings_tab.other.distance_from_target.label'),
	labelTooltip: i18n.t('settings_tab.other.distance_from_target.tooltip'),
	storeField: 'distanceFromTarget' as const,
	getValue: (player: Player<any>) => player.getDistanceFromTarget(),
	setValue: (player: Player<any>, newValue: number) => {
		player.setDistanceFromTarget(newValue);
	},
};

export const TankAssignment = {
	id: 'tank-assignment',
	type: 'enum' as const,
	label: i18n.t('settings_tab.other.tank_assignment.label'),
	labelTooltip: i18n.t('settings_tab.other.tank_assignment.tooltip'),
	values: tankIndexOptions(),
	storeField: ['raid:tanks', 'ui:showThreatMetrics'] as const,
	showWhen: (player: Player<any>) => player.sim.getShowThreatMetrics(),
	getValue: (player: Player<any>) => (player.getRaid()?.getTanks() || []).findIndex(tank => UnitReference.equals(tank, player.makeUnitReference())),
	setValue: (player: Player<any>, newValue: number) => {
		const newTanks = [];
		if (newValue != -1) {
			for (let i = 0; i < newValue; i++) {
				newTanks.push(emptyUnitReference());
			}
			newTanks.push(player.makeUnitReference());
		}
		player.getRaid()!.setTanks(newTanks);
	},
};

export const IncomingHps = {
	id: 'incoming-hps',
	type: 'number' as const,
	label: i18n.t('settings_tab.other.incoming_hps.label'),
	labelTooltip: i18n.t('settings_tab.other.incoming_hps.tooltip'),
	storeField: HEALING_MODEL_FIELDS,
	getValue: (player: Player<any>) => player.getHealingModel().hps,
	setValue: (player: Player<any>, newValue: number) => {
		const healingModel = player.getHealingModel();
		healingModel.hps = newValue;
		player.setHealingModel(healingModel);
	},
	enableWhen: (player: Player<any>) => (player.getRaid()?.getTanks() || []).find(tank => UnitReference.equals(tank, player.makeUnitReference())) != null,
};

export const HealingCadence = {
	id: 'healing-cadence',
	type: 'number' as const,
	float: true,
	label: i18n.t('settings_tab.other.healing_cadence.label'),
	labelTooltip: i18n.t('settings_tab.other.healing_cadence.tooltip'),
	storeField: HEALING_MODEL_FIELDS,
	getValue: (player: Player<any>) => player.getHealingModel().cadenceSeconds,
	setValue: (player: Player<any>, newValue: number) => {
		const healingModel = player.getHealingModel();
		healingModel.cadenceSeconds = newValue;
		player.setHealingModel(healingModel);
	},
	enableWhen: (player: Player<any>) => (player.getRaid()?.getTanks() || []).find(tank => UnitReference.equals(tank, player.makeUnitReference())) != null,
};

export const HealingCadenceVariation = {
	id: 'healing-cadence-variation',
	type: 'number' as const,
	float: true,
	label: i18n.t('settings_tab.other.healing_cadence_variation.label'),
	labelTooltip: i18n.t('settings_tab.other.healing_cadence_variation.tooltip'),
	storeField: HEALING_MODEL_FIELDS,
	getValue: (player: Player<any>) => player.getHealingModel().cadenceVariation,
	setValue: (player: Player<any>, newValue: number) => {
		const healingModel = player.getHealingModel();
		healingModel.cadenceVariation = newValue;
		player.setHealingModel(healingModel);
	},
	enableWhen: (player: Player<any>) => (player.getRaid()?.getTanks() || []).find(tank => UnitReference.equals(tank, player.makeUnitReference())) != null,
};

export const AbsorbFrac = {
	id: 'healing-model-absorb-frac',
	type: 'number' as const,
	float: true,
	label: i18n.t('settings_tab.other.absorb_frac.label'),
	labelTooltip: i18n.t('settings_tab.other.absorb_frac.tooltip'),
	storeField: 'healingModel' as const,
	getValue: (player: Player<any>) => player.getHealingModel().absorbFrac * 100,
	setValue: (player: Player<any>, newValue: number) => {
		const healingModel = player.getHealingModel();
		healingModel.absorbFrac = newValue / 100;
		player.setHealingModel(healingModel);
	},
};

export const BurstWindow = {
	id: 'burst-window',
	type: 'number' as const,
	float: false,
	label: i18n.t('settings_tab.other.burst_window.label'),
	labelTooltip: i18n.t('settings_tab.other.burst_window.tooltip'),
	storeField: HEALING_MODEL_FIELDS,
	getValue: (player: Player<any>) => player.getHealingModel().burstWindow,
	setValue: (player: Player<any>, newValue: number) => {
		const healingModel = player.getHealingModel();
		healingModel.burstWindow = newValue;
		player.setHealingModel(healingModel);
	},
	enableWhen: (player: Player<any>) => (player.getRaid()?.getTanks() || []).find(tank => UnitReference.equals(tank, player.makeUnitReference())) != null,
};

export const InspirationUptime = {
	id: 'inspiration-uptime',
	type: 'number' as const,
	float: true,
	label: i18n.t('settings_tab.other.inspiration_uptime.label'),
	labelTooltip: i18n.t('settings_tab.other.inspiration_uptime.tooltip'),
	storeField: HEALING_MODEL_FIELDS,
	getValue: (player: Player<any>) => player.getHealingModel().inspirationUptime * 100,
	setValue: (player: Player<any>, newValue: number) => {
		const healingModel = player.getHealingModel();
		healingModel.inspirationUptime = newValue / 100;
		player.setHealingModel(healingModel);
	},
	enableWhen: (player: Player<any>) => (player.getRaid()?.getTanks() || []).find(tank => UnitReference.equals(tank, player.makeUnitReference())) != null,
};

export const HpPercentForDefensives = {
	id: 'hp-percent-for-defensives',
	type: 'number' as const,
	float: true,
	label: i18n.t('settings_tab.other.hp_percent_for_defensives.label'),
	labelTooltip: i18n.t('settings_tab.other.hp_percent_for_defensives.tooltip'),
	storeField: 'rotation' as const,
	getValue: (player: Player<any>) => player.getSimpleCooldowns().hpPercentForDefensives * 100,
	setValue: (player: Player<any>, newValue: number) => {
		const cooldowns = player.getSimpleCooldowns();
		cooldowns.hpPercentForDefensives = newValue / 100;
		player.setSimpleCooldowns(cooldowns);
	},
};

export const IsbUptime = {
	id: 'isbUptime',
	type: 'number' as const,
	float: true,
	label: i18n.t('settings_tab.other.isb_uptime.label'),
	labelTooltip: i18n.t('settings_tab.other.isb_uptime.tooltip'),
	storeField: 'raid:debuffs' as const,
	getValue: (player: Player<any>) => Math.round(player.getRaid()!.getDebuffs().isbUptime! * 100),
	setValue: (player: Player<any>, newValue: number) => {
		const newDebuffs = player.getRaid()!.getDebuffs();
		newDebuffs.isbUptime = newValue / 100;
		player.getRaid()!.setDebuffs(newDebuffs);
	},
};

export const HemoUptime = {
	id: 'hemoUptime',
	type: 'number' as const,
	float: true,
	label: i18n.t('settings_tab.other.hemo_uptime.label'),
	labelTooltip: i18n.t('settings_tab.other.hemo_uptime.tooltip'),
	storeField: 'raid:debuffs' as const,
	getValue: (player: Player<any>) => Math.round(player.getRaid()!.getDebuffs().hemorrhageUptime! * 100),
	setValue: (player: Player<any>, newValue: number) => {
		const newDebuffs = player.getRaid()!.getDebuffs();
		newDebuffs.hemorrhageUptime = newValue / 100;
		player.getRaid()!.setDebuffs(newDebuffs);
	},
};

export const ExposeWeaknessUptime = {
	id: 'exposeWeaknessUptime',
	type: 'number' as const,
	label: i18n.t('settings_tab.other.expose_weakness_uptime.label'),
	labelTooltip: i18n.t('settings_tab.other.expose_weakness_uptime.tooltip'),
	storeField: 'raid:debuffs' as const,
	getValue: (player: Player<any>) => Math.round(player.getRaid()!.getDebuffs().exposeWeaknessUptime * 100),
	setValue: (player: Player<any>, newValue: number) => {
		const debuffs = player.getRaid()!.getDebuffs();
		debuffs.exposeWeaknessUptime = newValue / 100;
		player.getRaid()!.setDebuffs(debuffs);
	},
};

export const ExposeWeaknessHunterAgility = {
	id: 'exposeWeaknessHunterAgility',
	type: 'number' as const,
	label: i18n.t('settings_tab.other.expose_weakness_hunter_agility.label'),
	labelTooltip: i18n.t('settings_tab.other.expose_weakness_hunter_agility.tooltip'),
	storeField: 'raid:debuffs' as const,
	getValue: (player: Player<any>) => player.getRaid()!.getDebuffs().exposeWeaknessHunterAgility,
	setValue: (player: Player<any>, newValue: number) => {
		const debuffs = player.getRaid()!.getDebuffs();
		debuffs.exposeWeaknessHunterAgility = newValue;
		player.getRaid()!.setDebuffs(debuffs);
	},
};

export const TotemTwisting = {
	id: 'totemTwisting',
	type: 'boolean' as const,
	label: i18n.t('settings_tab.other.totem_twisting.label'),
	labelTooltip: i18n.t('settings_tab.other.totem_twisting.tooltip'),
	storeField: 'raid:partyBuffs' as const,
	// The sim lowers Grace of Air's uptime while this is on, with or without Windfury Totem, so it can always be turned off.
	enableWhen: (player: Player<any>) => {
		const buffs = player.getParty()!.getBuffs();
		return (
			buffs.totemTwisting ||
			(buffs.windfuryTotem != TristateEffect.TristateEffectMissing && buffs.graceOfAirTotem != TristateEffect.TristateEffectMissing)
		);
	},
	getValue: (player: Player<any>) => player.getParty()!.getBuffs().totemTwisting,
	setValue: (player: Player<any>, newValue: boolean) => {
		const party = player.getParty()!;
		const buffs = party.getBuffs();
		buffs.totemTwisting = newValue;
		party.setBuffs(buffs);
	},
};

/** A tank's healing model, and the health it uses defensives at. */
export const TankHealingInputs = [InspirationUptime, IncomingHps, HealingCadence, HealingCadenceVariation, AbsorbFrac, BurstWindow, HpPercentForDefensives];

/** The inputs that say what the fight does to a tank, which show with the encounter. */
const ENCOUNTER_INPUTS: ReadonlySet<unknown> = new Set([TankAssignment, ...TankHealingInputs]);

type Input = InputConfig<Player<any>>;

/**
 * A spec's `otherInputs` by the block that shows them, each part in the spec's order. An input that writes the party buffs or
 * the debuffs shows with those, as the Buffs & Debuffs entries save them.
 */
export const splitOtherInputs = (inputs: ReadonlyArray<Input>): Record<'other' | 'encounter' | 'partyBuffs' | 'debuffs', Input[]> => {
	const blockOf = (input: Input) => {
		if (ENCOUNTER_INPUTS.has(input)) return 'encounter';
		if (input.storeField === 'raid:partyBuffs') return 'partyBuffs';
		if (input.storeField === 'raid:debuffs') return 'debuffs';
		return 'other';
	};
	const part = (block: ReturnType<typeof blockOf>) => inputs.filter(input => blockOf(input) === block);
	return { other: part('other'), encounter: part('encounter'), partyBuffs: part('partyBuffs'), debuffs: part('debuffs') };
};
