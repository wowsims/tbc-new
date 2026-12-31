import type { IconEnumPickerConfig, IconEnumValueConfig } from '../configs';
import { iconEnumPickerShown, iconEnumValues, valuePicked } from '../icon_input_values';
import { useHideZeroRestore } from './useHideZeroRestore';
import { useInput } from './useInput';

/**
 * An icon enum input with its hide-and-restore rule: hidden, it zeroes and gets its value back when it shows again, and
 * a value whose own option hides is cleared.
 */
export const useIconEnumField = <ModObject, T>(modObject: ModObject, config: IconEnumPickerConfig<ModObject, T>) => {
	const { value, setValue, disabled, revision } = useInput(modObject, config);
	const shows = (valueConfig: IconEnumValueConfig<ModObject, T>) => !valueConfig.showWhen || valueConfig.showWhen(modObject);
	const values = iconEnumValues(config, modObject);

	// Keyed on which values carry an actionId, not on which icons have resolved: a notification landing before the icons
	// arrive must not read as hidden and zero the source.
	const hidden = !iconEnumPickerShown(config, modObject);
	const { clearStored } = useHideZeroRestore(
		{ value, setValue, hidden: hidden && !config.keepWhenHidden, revision },
		config.zeroValue,
		current => !valuePicked(config, current),
		() => {
			// The source may store another value than the one it gets back, such as the weapon stone that fits.
			const current = config.getValue(modObject);
			if (values.some(valueConfig => valueConfig.value === current && !shows(valueConfig))) setValue(config.zeroValue);
		},
	);
	const pick = (next: T) => {
		clearStored();
		setValue(next);
	};

	return { value, values, shows, pick, hidden, disabled };
};
