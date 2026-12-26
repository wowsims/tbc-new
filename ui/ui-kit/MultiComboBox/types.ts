import type { ControlledProps, FieldFrameProps } from '@ui-kit/Field';

export interface EnumValueConfig {
	name: string;
	value: number;
	tooltip?: string;
	/** The heading the option lists under. Options share a heading where their run is unbroken; one without lists unheaded. */
	group?: string;
	/** Lists one step further in, under the option above it. */
	nested?: boolean;
}

export interface MultiComboBoxProps extends FieldFrameProps, ControlledProps<Array<number>> {
	values: Array<EnumValueConfig>;
	placeholder?: string;
	emptyText?: string;
	removeLabel?: string;
	openLabel?: string;
	/** Takes one pick, shown in the field like a select's, with no chips. Emptying the field keeps the pick. */
	single?: boolean;
	/**
	 * Sizes the field to its widest option name or placeholder instead of the row. The chips wrap inside that width.
	 */
	fitOptions?: boolean;
}
