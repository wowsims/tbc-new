import { inputPicked, valuePicked } from '@features/inputs/components/ConnectedIconEnumPicker/utils';
import type { IconEnumPickerConfig, IconPickerConfig, MultiIconPickerConfig } from '@features/inputs/configs';
import type { StatFilterScope } from '@features/stat-filters/model/stat_filters';
import type { Stat } from '@generated/proto/common';
import type { Player } from '@sim/player/player';
import { UnitStat } from '@sim/proto/stats';
import type { IndividualSimUIConfig } from '@sim/spec_config';

export interface StatOption {
	stats: Array<Stat>;
}

export interface PickerStatOption<ConfigType> extends StatOption {
	config: ConfigType;
}

export interface IconPickerStatOption extends PickerStatOption<IconPickerConfig<Player<any>, any>> {}

export interface MultiIconPickerStatOption extends PickerStatOption<MultiIconPickerConfig<Player<any>>> {}

export interface IconEnumPickerStatOption extends PickerStatOption<IconEnumPickerConfig<Player<any>, any>> {}

export type PickerStatOptions = IconPickerStatOption | MultiIconPickerStatOption | IconEnumPickerStatOption;
export type RenderableStatOptions = IconPickerStatOption | MultiIconPickerStatOption | IconEnumPickerStatOption;
export type StatOptions<Options extends PickerStatOptions> = Array<Options>;

export const isMultiIconOption = (option: PickerStatOptions): option is MultiIconPickerStatOption => 'inputs' in option.config;
export const isIconEnumOption = (option: PickerStatOptions): option is IconEnumPickerStatOption => 'values' in option.config;

type SpecStats = Pick<IndividualSimUIConfig<any>, 'displayStats' | 'epStats' | 'includeBuffDebuffInputs' | 'excludeBuffDebuffInputs'>;

// A spec's includeBuffDebuffInputs / excludeBuffDebuffInputs list holds stats and input configs. An
// included stat is one of the filter's defaults. An excluded stat drops every option tagged with it.
// A listed config forces that one option on or off, so a spec can drop a single buff that shares its
// stat tag with buffs it wants to keep, e.g. Mana Tide but not Mana Spring.
//
// The universe is every stat tagged on the options, less the excluded stats: a toggle for one of those could never
// take effect.
export const statOptionScope = (options: ReadonlyArray<PickerStatOptions>, config: SpecStats): StatFilterScope => {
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

const keptWhile = <Config extends PickerStatOptions['config']>(config: Config): Config => {
	const showWhen = config.showWhen as ((player: Player<any>) => boolean) | undefined;
	return {
		...config,
		showWhen: (player: Player<any>) => (!showWhen || showWhen(player)) && inputPicked(config, player),
		keptBy: (_player: Player<any>, value: unknown) => valuePicked(config, value),
	};
};

// A kept multi icon offers only its picked inputs, each marked kept: its inputs share its hidden stats.
const keptWhilePicked = <OptionsType extends PickerStatOptions>(option: OptionsType): OptionsType => {
	const config = keptWhile(option.config);
	if (!isMultiIconOption(option)) return { ...option, config };
	return { ...option, config: { ...config, inputs: option.config.inputs.map(input => keptWhile(input)) } };
};

// An option is offered when it carries no stat, a stat in `shown`, or the spec includes its config.
// One whose stats are all hidden comes back as a copy offered only while picked, so the rows keep
// their places at every filter setting. Exclusions drop the option outright.
export function relevantStatOptions<OptionsType extends PickerStatOptions>(
	options: StatOptions<OptionsType>,
	config: Pick<SpecStats, 'includeBuffDebuffInputs' | 'excludeBuffDebuffInputs'>,
	shown: ReadonlySet<Stat>,
): StatOptions<OptionsType> {
	const excluded = (option: OptionsType) =>
		config.excludeBuffDebuffInputs.includes(option.config) || option.stats.some(stat => config.excludeBuffDebuffInputs.includes(stat));
	const offered = (option: OptionsType) =>
		option.stats.length === 0 || option.stats.some(stat => shown.has(stat)) || config.includeBuffDebuffInputs.includes(option.config);

	return options.filter(option => !excluded(option)).map(option => (offered(option) ? option : keptWhilePicked(option)));
}
