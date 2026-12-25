import { formatEncounterSummary } from '@features/encounter/model/encounter_list';
import type { IconEnumPickerConfig, IconPickerConfig, MultiIconPickerConfig } from '@features/inputs/configs';
import { iconPickerShown, inputPicked, offeredIconEnumValues } from '@features/inputs/icon_input_values';
import { type ConsumeConfigs, consumeConfigs } from '@features/settings/components/ConsumesPicker/utils';
import { MobType, Profession, type Stat } from '@generated/proto/common';
import i18n from '@i18n/config';
import { translateMobType, translateProfession, translateRace } from '@i18n/localization';
import type { Player } from '@sim/player/player';
import type { ActionId } from '@sim/proto/action_id';
import type { IndividualSimHost } from '@sim/sim_host';
import type { ResolvedIcon } from '@ui-kit/Field/types';

import { BUFFS_CONFIG, DEBUFFS_CONFIG, PARTY_BUFFS_CONFIG } from './buffs_debuffs';
import { PetScrollAgi, PetScrollStr } from './consumables';
import { relevantStatOptions, type RenderableStatOptions } from './stat_options';

const CARDS = ['character', 'encounter', 'consumables', 'buffs'] as const;

export type SettingsCardId = (typeof CARDS)[number];

/** The page's cards: four, or three on a gear planner, which runs no encounter. */
export const settingsCardIds = (gearPlanner: boolean): ReadonlyArray<SettingsCardId> => (gearPlanner ? CARDS.filter(id => id !== 'encounter') : CARDS);

/** A card as it is drawn. */
export interface SettingsCardView {
	id: SettingsCardId;
	title: string;
	/** The name of the save or preset the card's settings equal. */
	tag?: string;
	lines: string[];
	/** Nothing is picked in the card's group. */
	empty?: boolean;
	icons: ResolvedIcon[];
}

/** One picked option. Without a name of its own it goes by its icon's. */
export interface CardPick {
	actionId?: ActionId;
	name?: string;
}

export interface CardSummary {
	lines: string[];
	empty?: boolean;
	picks: CardPick[];
}

type Host = IndividualSimHost<any>;
type OptionConfig = IconEnumPickerConfig<Player<any>, any> | IconPickerConfig<Player<any>, any> | MultiIconPickerConfig<Player<any>>;

const BUFF_OPTIONS = [...BUFFS_CONFIG, ...PARTY_BUFFS_CONFIG];

// The swap set's stones save with the character, so the Consumables card leaves them out.
const SWAP_PICKS: ReadonlyArray<keyof ConsumeConfigs> = ['swapMhImbue', 'swapOhImbue'];
// What a gear planner does not list.
const FIGHT_PICKS: ReadonlyArray<keyof ConsumeConfigs> = [
	'offensivePotion',
	'defensivePotion',
	'resourcePotion',
	'conjured',
	'explosive',
	'explosiveExtras',
	'drums',
	'miscellaneous',
	'petFood',
];
const PET_SCROLLS = [PetScrollAgi, PetScrollStr];

/** What `ConsumesPicker` lists. */
const consumableOptions = (configs: ConsumeConfigs, gearPlanner: boolean): OptionConfig[] => [
	...(Object.keys(configs) as Array<keyof ConsumeConfigs>)
		.filter(key => !SWAP_PICKS.includes(key) && !(gearPlanner && FIGHT_PICKS.includes(key)))
		.flatMap((key): OptionConfig | OptionConfig[] => configs[key]),
	...(gearPlanner ? [] : PET_SCROLLS),
];

const SEPARATOR = ' · ';
const NAMED_OPTIONS = 4;

// The option's picks: every one that is on in a group of several, and none while it is off or its group does not show it. A
// hidden option can still hold a value, which its group offers no row to clear.
const optionPicks = (config: OptionConfig, player: Player<any>): CardPick[] => {
	if ('inputs' in config) return !config.showWhen || config.showWhen(player) ? picksOf(config.inputs, player) : [];
	if (!('values' in config)) return inputPicked(config, player) && iconPickerShown(config, player) ? [{ actionId: config.actionId, name: config.label }] : [];
	const value = config.getValue(player);
	const picked = offeredIconEnumValues(config, player).find(option => config.equals(option.value, value));
	return picked ? [{ actionId: picked.actionId }] : [];
};

const picksOf = (configs: ReadonlyArray<OptionConfig>, player: Player<any>): CardPick[] => configs.flatMap(config => optionPicks(config, player));

export const cardTitle = (id: SettingsCardId, gearPlanner: boolean): string =>
	i18n.t(`settings_tab.cards.${id}.${gearPlanner && id === 'buffs' ? 'title_planner' : 'title'}`);

export const characterSummary = ({ player, individualConfig }: Host): CardSummary => {
	const professions = [player.getProfession1(), player.getProfession2()].filter(profession => profession !== Profession.ProfessionUnknown);
	return {
		lines: [[translateRace(player.getRace()), professions.map(translateProfession).join(', ')].filter(Boolean).join(SEPARATOR)],
		picks: picksOf(individualConfig.playerIconInputs, player),
	};
};

/** The Character card's line of switched-on options, the first few by name. `icons` lines up with `picks`. */
export const optionNames = (picks: ReadonlyArray<CardPick>, icons: ReadonlyArray<ResolvedIcon | undefined>): string =>
	picks
		.slice(0, NAMED_OPTIONS)
		.map(({ name }, index) => name ?? icons[index]?.name)
		.filter(Boolean)
		.join(SEPARATOR);

export const encounterSummary = ({ sim }: Host): CardSummary => {
	const encounter = sim.encounter.toProto();
	const [target] = encounter.targets;
	const mobType = target?.mobType ?? MobType.MobTypeUnknown;
	const place = [
		mobType !== MobType.MobTypeUnknown && translateMobType(mobType),
		!!target?.level && i18n.t('settings_tab.cards.encounter.level', { level: target.level }),
	].filter(Boolean);
	return { lines: [formatEncounterSummary(encounter), ...(place.length ? [place.join(SEPARATOR)] : [])], picks: [] };
};

export const consumablesSummary = ({ player, sim, simDisabled }: Host): CardSummary => {
	const picks = picksOf(consumableOptions(consumeConfigs(player, sim.db), simDisabled), player);
	const empty = picks.length === 0;
	return {
		lines: [empty ? i18n.t('settings_tab.cards.consumables.none') : i18n.t('settings_tab.cards.consumables.count', { count: picks.length })],
		empty,
		picks,
	};
};

// With no stat shown, the filter keeps every picked option the spec does not exclude.
const NO_STATS: ReadonlySet<Stat> = new Set();

export const buffsSummary = ({ player, individualConfig, simDisabled }: Host): CardSummary => {
	const picksIn = (options: ReadonlyArray<RenderableStatOptions>) =>
		picksOf(
			relevantStatOptions([...options], individualConfig, NO_STATS).map(option => option.config),
			player,
		);
	const buffs = picksIn(BUFF_OPTIONS);
	const debuffs = simDisabled ? [] : picksIn(DEBUFFS_CONFIG);
	const picks = [...buffs, ...debuffs];
	return {
		lines: [
			[
				i18n.t('settings_tab.cards.buffs.buffs', { count: buffs.length }),
				...(simDisabled ? [] : [i18n.t('settings_tab.cards.buffs.debuffs', { count: debuffs.length })]),
			].join(SEPARATOR),
		],
		empty: picks.length === 0,
		picks,
	};
};

/** The entry last used in the card while it still matches, else the last entry of the user that does, else the first such preset. */
export const cardTag = <T extends { name: string }>(
	lastUsed: string | undefined,
	userEntries: ReadonlyArray<T>,
	presets: ReadonlyArray<T>,
	matches: (entry: T) => boolean,
): string | undefined => {
	const users = userEntries.filter(matches);
	const equalPresets = presets.filter(matches);
	if ([...users, ...equalPresets].some(({ name }) => name === lastUsed)) return lastUsed;
	return (users.at(-1) ?? equalPresets[0])?.name;
};
