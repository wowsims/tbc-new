import type { StatFilterScope } from '@features/stat-filters/model/stat_filters';
import { Faction, Stat } from '@generated/proto/common';
import { Player } from '@sim/player/player';
import { ActionId } from '@sim/proto/action_id';
import { UnitStat } from '@sim/proto/stats';
import type { IndividualSimHost } from '@sim/sim_host';
import type { IndividualSimUIConfig } from '@sim/spec_config';
import type { IconEnumPickerConfig } from '@ui-kit/IconEnumPicker/types';
import type { IconPickerConfig } from '@ui-kit/IconPicker/types';
import type { MultiIconPickerConfig } from '@ui-kit/MultiIconPicker/types';

export interface ActionInputConfig<T> {
	actionId: ActionId;
	value: T;
	faction?: Faction;
	showWhen?: (player: Player<any>) => boolean;
}

export interface StatOption {
	stats: Array<Stat>;
}

export interface ItemStatOption<T> extends StatOption {
	config: ActionInputConfig<T>;
}

export interface PickerStatOption<ConfigType> extends StatOption {
	config: ConfigType;
}

export interface IconPickerStatOption extends PickerStatOption<IconPickerConfig<Player<any>, any>> {}

export interface MultiIconPickerStatOption extends PickerStatOption<MultiIconPickerConfig<Player<any>>> {}

export interface IconEnumPickerStatOption extends PickerStatOption<IconEnumPickerConfig<Player<any>, any>> {}

export type ItemStatOptions<T> = ItemStatOption<T>;
export type PickerStatOptions = IconPickerStatOption | MultiIconPickerStatOption | IconEnumPickerStatOption;
// TBC's `DrumsBuff` (a party-buff swatch pick) is an icon-enum row mixed into the same config
// arrays as the boolean/tristate icon rows, so a row renderer needs all three kinds.
export type RenderableStatOptions = IconPickerStatOption | MultiIconPickerStatOption | IconEnumPickerStatOption;
export type StatOptions<T, Options extends ItemStatOptions<T> | PickerStatOptions> = Array<Options>;

// A spec's includeBuffDebuffInputs / excludeBuffDebuffInputs list holds stats (any option tagged
// with that stat) and input configs (that one option), so a spec can drop a single buff that shares
// its stat tag with buffs it wants to keep, e.g. Mana Tide but not Mana Spring.
export function relevantStatOptions<T, OptionsType extends ItemStatOptions<T> | PickerStatOptions>(
	options: StatOptions<T, OptionsType>,
	simUI: IndividualSimHost<any>,
): StatOptions<T, OptionsType> {
	const individualConfig = simUI.individualConfig;
	const displayStatSet = new Set(individualConfig.displayStats.map(us => (us.hasRootStat() ? us.getRootStat() : us.getPseudoStat())));
	const listed = (list: ReadonlyArray<unknown>, option: OptionsType) => list.includes(option.config) || option.stats.some(stat => list.includes(stat));

	return options
		.filter(
			option =>
				option.stats.length === 0 ||
				option.stats.some(stat => displayStatSet.has(stat)) ||
				option.stats.some(stat => individualConfig.epStats.includes(stat)) ||
				listed(individualConfig.includeBuffDebuffInputs, option),
		)
		.filter(option => !listed(individualConfig.excludeBuffDebuffInputs, option));
}

type SpecStats = Pick<IndividualSimUIConfig<any>, 'displayStats' | 'epStats' | 'includeBuffDebuffInputs' | 'excludeBuffDebuffInputs'>;

// The stats a section's filter toggles: every stat tagged on its options, less the stats the spec excludes, whose
// toggle could never take effect. The spec shows its EP stats, its displayed stats and the stats it includes.
export const statOptionScope = (options: ReadonlyArray<StatOption>, config: SpecStats): StatFilterScope => {
	const displayed = config.displayStats.filter(us => us.hasRootStat()).map(us => us.getRootStat());
	const included = config.includeBuffDebuffInputs.filter((entry): entry is Stat => typeof entry === 'number');
	const tagged = new Set(options.flatMap(option => option.stats));
	return {
		defaults: [...new Set([...displayed, ...config.epStats, ...included])].map(stat => UnitStat.fromStat(stat)),
		universe: [...tagged]
			.filter(stat => !config.excludeBuffDebuffInputs.includes(stat))
			.sort((a, b) => a - b)
			.map(stat => UnitStat.fromStat(stat)),
	};
};
