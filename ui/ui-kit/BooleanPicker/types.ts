import type { FieldTooltip } from '@ui-kit/Field';
import type { ControlledConfig, InputConfig } from '@ui-kit/input';
import type { Ref } from 'react';

export type BooleanPickerDensity = 'default' | 'compact';

export interface BooleanPickerOptions {
	/** Label first, checkbox last. */
	reverse?: boolean;
	/** Draws the box with a danger border and marks the checkbox `aria-invalid`. */
	invalid?: boolean;
	/** Names a box drawn with no label, such as one at the start of a row whose text is a separate button. */
	'aria-label'?: string;
	/** Ids of the text that names a box drawn with no label, such as a tile's title. */
	'aria-labelledby'?: string;
	/** Ids of extra text that describes the checkbox, such as an sr-only note. A field `description` is added to them. */
	'aria-describedby'?: string;
	/**
	 * Keeps a disabled box in the tab order, still marked disabled and not toggled by a click, Space or Enter, and opens
	 * the label tooltip on its focus. The tooltip needs the field `id`, which names it.
	 */
	focusableWhenDisabled?: boolean;
	/**
	 * Draws a mixed box, a dash, and marks it `aria-checked="mixed"`. `value` is not read for the look. A press reports
	 * `!value`, so a partly ticked parent passes `value` false and a press ticks it.
	 */
	indeterminate?: boolean;
	/** `compact` draws a 1rem box with a smaller tick, for a dense list row, whatever the size. */
	density?: BooleanPickerDensity;
	/** The checkbox, such as a dialog's first focus. */
	ref?: Ref<HTMLElement>;
}

/** Data for a checkbox bound to a sim object. The pickers of the older features still use it. */
export interface BooleanPickerConfig<ModObject> extends InputConfig<ModObject, boolean> {
	id: string;
	reverse?: boolean;
	labelTooltip?: FieldTooltip;
	description?: string;
}

export type ControlledBooleanPickerConfig<ModObject> = Omit<ControlledConfig<ModObject, boolean>, 'labelTooltip' | 'description'> &
	Pick<BooleanPickerConfig<ModObject>, 'id' | 'reverse' | 'labelTooltip' | 'description'>;

export type AnyBooleanPickerConfig<ModObject> = BooleanPickerConfig<ModObject> | ControlledBooleanPickerConfig<ModObject>;
