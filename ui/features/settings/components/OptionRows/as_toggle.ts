import type { IconEnumPickerConfig, IconEnumValueConfig } from '@features/inputs/configs';
import type { TypedIconPickerConfig } from '@features/inputs/input_helpers';
import type { Player } from '@sim/player/player';

/**
 * An input whose one choice besides none is fixed, such as a pet training trained or not or a stat's only elixir, as an
 * on/off input: on writes the choice, off writes none. Undefined for an input with more choices, one whose choice has no
 * icon, or one that keeps its value while hidden.
 */
export const asToggle = <T>(
	config: IconEnumPickerConfig<Player<any>, T>,
	values: ReadonlyArray<IconEnumValueConfig<Player<any>, T>>,
): TypedIconPickerConfig<Player<any>, boolean> | undefined => {
	const choices = values.filter(valueConfig => !config.equals(valueConfig.value, config.zeroValue));
	if (config.keepWhenHidden || choices.length !== 1 || !choices[0].actionId) return undefined;
	const [choice] = choices;
	return {
		type: 'icon',
		id: config.id,
		label: config.label,
		labelTooltip: config.labelTooltip,
		storeField: config.storeField,
		storeSubscribe: config.storeSubscribe,
		actionId: choice.actionId!,
		states: 2,
		showWhen: player => (!config.showWhen || config.showWhen(player)) && (!choice.showWhen || choice.showWhen(player)),
		enableWhen: config.enableWhen,
		keptBy: (player, on) => on && !!config.keptBy?.(player, choice.value),
		overwritten: player => config.overwritten?.(player, choice.value),
		getValue: player => !config.equals(config.getValue(player), config.zeroValue),
		setValue: (player, on) => config.setValue(player, on ? choice.value : config.zeroValue),
	} as TypedIconPickerConfig<Player<any>, boolean>;
};
