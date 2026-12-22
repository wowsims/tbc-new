import type { ControlSize } from '@ui-kit/Field';
import type { IconName } from '@ui-kit/Icon';
import type { ReactNode, Ref } from 'react';

export interface SearchComboBoxGroup<T> {
	key: string;
	label: string;
	items: readonly T[];
}

export interface SearchComboBoxProps<T> {
	query: string;
	onQueryChange: (query: string) => void;
	/** The options the query matches, in the groups the list shows. The caller filters them. */
	groups: readonly SearchComboBoxGroup<T>[];
	itemKey: (item: T) => string;
	/** The option's text, which Base UI reads for the option's string value. */
	itemLabel: (item: T) => string;
	/** An option that reads as picked (`aria-selected`), which a press unpicks. */
	isItemSelected: (item: T) => boolean;
	/** A press or Enter on an option, with whether it reads as picked after it. */
	onItemPress: (item: T, selected: boolean) => void;
	renderItem: (item: T) => ReactNode;
	/** The input's accessible name. */
	label: string;
	placeholder?: string;
	emptyText?: ReactNode;
	/** Drawn inside the input at its start. */
	icon?: IconName;
	/** The list stays shut while the trimmed query is shorter. */
	minQueryLength?: number;
	/** Without one, the nearest Field's. */
	size?: ControlSize;
	inputRef?: Ref<HTMLInputElement>;
}
