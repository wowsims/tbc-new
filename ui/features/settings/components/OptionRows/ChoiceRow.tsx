import type { IconEnumPickerConfig } from '@features/inputs/configs';
import { useIconEnumField } from '@features/inputs/hooks/useIconEnumField';
import { keptTooltipOf, overwrittenOf } from '@features/inputs/input';
import i18n from '@i18n/config';
import { useActionIds } from '@sim/hooks/useActionIds';
import type { Player } from '@sim/player/player';
import { ChoiceField } from '@ui-kit/ChoiceField';
import { HelpText } from '@ui-kit/FormControl';
import type { ReactNode } from 'react';

import { NONE, OptionName, OptionSlot, slotValue } from './OptionRow';

export interface ChoiceRowProps<T> {
	player: Player<any>;
	config: IconEnumPickerConfig<Player<any>, T>;
	/** The slot's name; without one the picker's own tooltip names it. */
	label?: string;
	/** Shows the slot's name on a line above it, and "None" in the empty box, for a slot whose picks do not say what it is for. */
	labelled?: boolean;
	/** What a choice gives, after its name, such as a consumable's stats. */
	detail?: (value: T) => ReactNode;
	/** What the closed field says after its name while nothing is picked, such as the raid buff that covers it. */
	emptyDetail?: string;
	/** A line under the open list's options. */
	note?: string;
}

/**
 * One consumable slot, or one buff or rotation input with several choices, as a field whose list opens on a press and
 * names every choice. It keeps the hide-and-restore rule of `useIconEnumField`.
 */
export const ChoiceRow = <T,>({ player, config, label, labelled = false, detail, emptyDetail, note }: ChoiceRowProps<T>) => {
	const { value, values, shows, pick, hidden, disabled } = useIconEnumField(player, config);
	// Not `offeredIconEnumValues`: it is empty while the slot hides, and the icons would load again as it returns.
	const offered = values.filter(valueConfig => shows(valueConfig) && !config.equals(valueConfig.value, config.zeroValue));
	const icons = useActionIds(offered.map(valueConfig => valueConfig.actionId));

	if (hidden) return null;

	const pickedIndex = offered.findIndex(valueConfig => config.equals(valueConfig.value, value));
	const name = label ?? config.label ?? config.tooltip ?? '';
	// An input without a choice for its zero value, such as a warrior's stance, cannot be cleared.
	const zero = values.find(valueConfig => shows(valueConfig) && config.equals(valueConfig.value, config.zeroValue));
	const none = zero?.tooltip || i18n.t('settings_tab.rows.none');
	const empty = labelled ? none : name;
	const picked = pickedIndex >= 0;
	// A spec's own text comes first: a pet family's ActionId has only its lookup key, an attack speed's name no percent.
	const names = offered.map((valueConfig, index) => valueConfig.tooltip || icons[index]?.name || valueConfig.text || String(valueConfig.value));

	return (
		<OptionSlot
			label={labelled ? name : undefined}
			labelTooltip={labelled ? config.labelTooltip : undefined}
			icon={icons[pickedIndex]}
			overwritten={picked ? overwrittenOf(config, player, value) : undefined}
			kept={picked ? keptTooltipOf(config, player, value) : undefined}
			active={picked}>
			<ChoiceField<string>
				className="w-full"
				ariaLabel={name}
				value={picked ? String(pickedIndex) : NONE}
				disabled={disabled}
				renderValue={slotValue(
					empty,
					option => names[Number(option.value)],
					option => (option.value === NONE ? emptyDetail : detail?.(offered[Number(option.value)].value)),
				)}
				placeholder={<span className="truncate text-muted">{empty}</span>}
				options={[
					...(zero ? [{ value: NONE, label: none }] : []),
					...offered.map((valueConfig, index) => ({
						value: String(index),
						label: detail ? (
							<OptionName
								name={names[index]}
								detail={() => detail(valueConfig.value)}
								overwritten={config.overwritten?.(player, valueConfig.value)}
							/>
						) : (
							names[index]
						),
						icon: icons[index],
						href: icons[index]?.href,
					})),
				]}
				footer={note && <HelpText className="border-t border-border-muted px-2 py-1 text-sm text-muted">{note}</HelpText>}
				onChange={next => pick(next === NONE ? config.zeroValue : offered[Number(next)].value)}
			/>
		</OptionSlot>
	);
};
