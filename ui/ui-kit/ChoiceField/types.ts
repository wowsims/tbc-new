import type { Select } from '@base-ui/react/select';
import type { ControlledProps, FieldFrameProps, ResolvedIcon } from '@ui-kit/Field';
import type { IconName } from '@ui-kit/Icon';
import type { ClassValue } from 'clsx';
import type { ReactNode } from 'react';

export interface ChoiceOption<V> {
	value: V;
	/** Rendered after `icon`, in the option and on the trigger while that option is selected. */
	label: ReactNode;
	/** Hover text for this option alone, rendered as HTML by the one tooltip the list shares. */
	tooltip?: string;
	/**
	 * Attributes that anchor this option on a tooltip mounted elsewhere, such as the spell's or the item's own, in place
	 * of `tooltip`. Without hover a tap still picks the option, and a held press opens the tooltip.
	 */
	tooltipAnchor?: Record<string, string>;
	/** The option's page on Wowhead, whose script opens the spell's or the item's tooltip from a link alone. A press still picks the option. A field with submenus takes none. */
	href?: string;
	icon?: ResolvedIcon | IconName;
	/** Lands on the option **and** on the trigger while it is selected. */
	className?: ClassValue;
	/** Options filed under this one. The option stays selectable and also opens them. */
	submenu?: ReadonlyArray<ChoiceEntry<V>>;
}

/** A submenu with no value of its own: a category the options inside it are filed under. */
export interface ChoiceGroup<V> {
	label: ReactNode;
	submenu: ReadonlyArray<ChoiceEntry<V>>;
}

export type ChoiceEntry<V> = ChoiceOption<V> | ChoiceGroup<V>;

/** `select` is the bordered form control; `link` is a bare text trigger with a caret. */
export type ChoiceVariant = 'select' | 'link';

/**
 * A field renders a `Field` root only for a label, description or layout. Without any of them it
 * is the bare trigger. `className` and `testId` land on the outermost element either way.
 */
export interface ChoiceFieldProps<V> extends FieldFrameProps, ControlledProps<V> {
	options: ReadonlyArray<ChoiceEntry<V>>;
	/**
	 * Builds the nested menu, called only while it is open and once per opening, so a large tree costs
	 * nothing until it is needed. `options` stay the flat list the trigger finds the selection in, and
	 * the field opens a menu, not a select. Keep its identity stable, or an open menu rebuilds on every render.
	 */
	optionTree?: () => ReadonlyArray<ChoiceEntry<V>>;
	/** Two values are the same selection. Defaults to `Object.is`, and a caller whose values are messages passes its own. */
	equals?(a: V, b: V): boolean;
	variant?: ChoiceVariant;
	/** Marks the trigger `aria-invalid`; the `select` look draws a danger border. */
	invalid?: boolean;
	/** The trigger's content while no option matches `value`. */
	placeholder?: ReactNode;
	/**
	 * The hover tooltip of an option, as a node, called while that option is hovered. A nullish return
	 * falls back to the option's `tooltip`. With neither, the option shows no tooltip. With this set the
	 * tooltip opens beside the option and keeps its border and background, but has no padding and no width
	 * cap, the string fallback included, so the node pads and sizes itself.
	 */
	renderOptionTooltip?(option: ChoiceOption<V>): ReactNode;
	/** The trigger's content for the selected option, in place of its icon and label. */
	renderValue?(selected: ChoiceOption<V>): ReactNode;
	/** Shown under the options while the list is open, outside the options themselves. */
	footer?: ReactNode;
	/** Names a trigger that has no `label`. */
	ariaLabel?: string;
	/** Ids of extra text that describes the trigger, such as a message under it. A field `description` is added to them. */
	'aria-describedby'?: string;
	side?: Select.Positioner.Props['side'];
	/**
	 * `'fixed'` takes the list out of flow so an overflow-clipped ancestor cannot cut it off. It only
	 * holds while nothing between the list and the viewport carries a `transform`, `filter` or
	 * `contain`.
	 */
	positionMethod?: Select.Positioner.Props['positionMethod'];
}
