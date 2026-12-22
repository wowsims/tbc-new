import { IndexedTooltip } from '@ui-kit/Tooltip';

import type { ChoiceFieldProps, ChoiceOption } from './types';

interface OptionTooltipProps<V> extends Pick<ChoiceFieldProps<V>, 'renderOptionTooltip'> {
	id: string;
	/** The rendered rows' options, in the order `data-option-index` counts them. */
	flat: ReadonlyArray<ChoiceOption<V>>;
}

export const OptionTooltip = <V,>({ id, flat, renderOptionTooltip }: OptionTooltipProps<V>) => {
	if (!renderOptionTooltip && !flat.some(option => option.tooltip !== undefined)) return null;
	return (
		<IndexedTooltip
			id={id}
			maxWidth="max-w-tooltip-dropdown"
			place={renderOptionTooltip ? 'right' : undefined}
			align="start"
			items={flat}
			indexAttribute="data-option-index"
			renderItem={renderOptionTooltip}
		/>
	);
};
