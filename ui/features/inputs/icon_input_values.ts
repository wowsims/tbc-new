import type { IconEnumPickerConfig, IconEnumValueConfig } from './icon_enum_picker_config';
import type { IconPickerConfig, MultiIconPickerConfig } from './icon_picker_config';

type PickerConfig<ModObject> = IconEnumPickerConfig<ModObject, any> | IconPickerConfig<ModObject, any> | MultiIconPickerConfig<ModObject>;

export const iconEnumValues = <ModObject, T>(config: IconEnumPickerConfig<ModObject, T>, modObject: ModObject): Array<IconEnumValueConfig<ModObject, T>> =>
	typeof config.values === 'function' ? config.values(modObject) : config.values;

export const iconEnumPickerShown = <ModObject, T>(config: IconEnumPickerConfig<ModObject, T>, modObject: ModObject): boolean =>
	(!config.showWhen || config.showWhen(modObject)) &&
	iconEnumValues(config, modObject).some(valueConfig => !!valueConfig.actionId && (!valueConfig.showWhen || valueConfig.showWhen(modObject)));

/** The options an icon enum offers now, the zero value left out: none while the input itself is hidden. */
export const offeredIconEnumValues = <ModObject, T>(
	config: IconEnumPickerConfig<ModObject, T>,
	modObject: ModObject,
): Array<IconEnumValueConfig<ModObject, T>> =>
	iconEnumPickerShown(config, modObject)
		? iconEnumValues(config, modObject).filter(
				valueConfig => (!valueConfig.showWhen || valueConfig.showWhen(modObject)) && !config.equals(valueConfig.value, config.zeroValue),
			)
		: [];

export const iconPickerShown = <ModObject>(config: IconPickerConfig<ModObject, any>, modObject: ModObject): boolean =>
	config.actionId != null && (!config.showWhen || config.showWhen(modObject));

/** Whether a value the input shows is a pick: an icon enum's off its zero value, an icon's or a multi icon's when truthy and non-zero. */
export const valuePicked = <ModObject>(config: PickerConfig<ModObject>, value: unknown): boolean =>
	'values' in config ? !config.equals(value, config.zeroValue) : !!Number(value);

/** Whether the input holds a pick, read off the mod object. A multi icon holds one while any of its inputs does. */
export const inputPicked = <ModObject>(config: PickerConfig<ModObject>, modObject: ModObject): boolean =>
	'inputs' in config ? config.inputs.some(input => inputPicked(input, modObject)) : valuePicked(config, config.getValue(modObject));
