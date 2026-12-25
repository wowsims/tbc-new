import type { Player } from '@sim/player/player';
import type { ActionId } from '@sim/proto/action_id';
import type { IconPickerProps } from '@ui-kit/IconPicker';
import type { MultiIconPickerProps } from '@ui-kit/MultiIconPicker';

import type { InputConfig, KeptInput, OverwrittenInput, StoreBinding } from './input';

// One icon input. ModObject is the object being modified (Sim, Player or Target). ValueType is a
// number or a boolean.
interface IconPickerBase<ModObject, ValueType>
	extends InputConfig<ModObject, ValueType>, KeptInput<ModObject, ValueType>, OverwrittenInput<ModObject, ValueType>, Pick<IconPickerProps, 'states'> {
	actionId: ActionId;
	// Only used if states >= 3.
	improvedId?: ActionId;
	// Only used if states >= 4.
	improvedId2?: ActionId;
	// For a buff whose levels are its spell ranks rather than talents: each level's rank from level 1, such as "Rank 2".
	rankLabels?: ReadonlyArray<string>;
}

// Required here: an icon picker has no parent that refreshes it.
export type IconPickerConfig<ModObject, ValueType> = IconPickerBase<ModObject, ValueType> & StoreBinding<ModObject>;

export interface MultiIconPickerConfig<ModObject> extends KeptInput<ModObject, boolean>, Pick<MultiIconPickerProps, 'direction' | 'tooltip'> {
	inputs: Array<IconPickerConfig<ModObject, any>>;
	label?: string;
	categoryId?: ActionId;
	// Picking one input clears the others.
	exclusive?: boolean;
	showWhen?: (obj: Player<any>) => boolean;
	// The menu's columns when it opens below, from the inputs the player is offered.
	numColumns?: (obj: ModObject) => number;
}
