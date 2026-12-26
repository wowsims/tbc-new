import { tooltipAnchorProps } from '@ui-kit/Tooltip';

import type { ChoiceEntry, ChoiceOption } from './types';

export const isChoiceOption = <V>(entry: ChoiceEntry<V>): entry is ChoiceOption<V> => 'value' in entry;

export const hasSubmenus = <V>(entries: ReadonlyArray<ChoiceEntry<V>>) => entries.some(entry => entry.submenu !== undefined);

/** Every selectable option in menu order, a submenu's own option before its contents. */
export const flattenChoices = <V>(entries: ReadonlyArray<ChoiceEntry<V>>): Array<ChoiceOption<V>> =>
	entries.flatMap(entry => [...(isChoiceOption(entry) ? [entry] : []), ...(entry.submenu ? flattenChoices(entry.submenu) : [])]);

/**
 * A row's anchor on the options' shared tooltip. A field with `renderOptionTooltip` passes `optionIndex`, the option's
 * place in the list the tooltip reads, and every option anchors. Otherwise only an option with a `tooltip` does, and one
 * with a `tooltipAnchor` anchors on the tooltip that names.
 */
export const optionAnchorProps = <V>(tooltipId: string, option: ChoiceOption<V> | undefined, optionIndex?: number) => {
	const indexed = option !== undefined && optionIndex !== undefined;
	if (!indexed && option?.tooltipAnchor?.['data-tooltip-id']) return { ...option.tooltipAnchor, 'data-acts': '' };
	return {
		...(indexed ? { 'data-option-index': optionIndex } : {}),
		...tooltipAnchorProps(indexed || option?.tooltip !== undefined ? tooltipId : undefined, option?.tooltip),
	};
};
