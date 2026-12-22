import { useActionIds } from '@sim/hooks/useActionIds';
import { useResolvedIcon } from '@sim/hooks/useResolvedIcon';
import { IconEnumPicker } from '@ui-kit/IconEnumPicker';
import { useState } from 'react';

import { useConnectedField } from '../../hooks/useConnectedField';
import { useHideZeroRestore } from '../../hooks/useHideZeroRestore';
import { keptTooltipOf, overwrittenOf } from '../../input';
import type { IconEnumPickerConfig, IconEnumValueConfig } from './types';
import { iconEnumPickerShown, iconEnumValues, valuePicked } from './utils';

export interface ConnectedIconEnumPickerProps<ModObject, T> {
	modObject: ModObject;
	config: IconEnumPickerConfig<ModObject, T>;
	testId?: string;
}

export const ConnectedIconEnumPicker = <ModObject, T>({ modObject, config, testId }: ConnectedIconEnumPickerProps<ModObject, T>) => {
	const { value, setValue, disabled, revision, frameProps } = useConnectedField(modObject, config);
	const shows = (valueConfig: IconEnumValueConfig<ModObject, T>) => !valueConfig.showWhen || valueConfig.showWhen(modObject);
	const values = iconEnumValues(config, modObject);

	// Keyed on which values carry an actionId, not on which icons have resolved: a notification landing before the icons arrive must not read as hidden and zero the source.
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

	// Only the selection shows until the menu first opens, so the other options fill then. The selection
	// keeps its own icon, so the swatch does not blank while the options fill. Each opening renders again,
	// so values given as a function are read afresh.
	const [openings, setOpenings] = useState(0);
	const selected = values.find(valueConfig => config.equals(valueConfig.value, value));
	const [selectedIcon] = useActionIds([selected && shows(selected) ? selected.actionId : undefined]);
	const icons = useActionIds(values.map(valueConfig => (openings > 0 && shows(valueConfig) ? valueConfig.actionId : undefined)));
	const backupIcon = useResolvedIcon(selected ? undefined : config.backupIconUrl?.(value));

	if (hidden) return null;

	return (
		<IconEnumPicker
			{...frameProps}
			testId={testId}
			options={values.map((valueConfig, index) => ({
				value: valueConfig.value,
				icon: icons[index] ?? (valueConfig === selected ? selectedIcon : undefined),
				color: valueConfig.color,
				iconUrl: valueConfig.iconUrl,
				text: valueConfig.text,
				tooltip: valueConfig.tooltip,
				hidden: !shows(valueConfig),
				...(openings > 0 && shows(valueConfig) && !config.equals(valueConfig.value, config.zeroValue)
					? overwrittenOf(config, modObject, valueConfig.value)
					: undefined),
			}))}
			equals={config.equals}
			zeroValue={config.zeroValue}
			backupIcon={backupIcon}
			tooltip={config.tooltip}
			keptTooltip={keptTooltipOf(config, modObject, value)}
			{...overwrittenOf(config, modObject, value)}
			direction={config.direction}
			numColumns={typeof config.numColumns === 'function' ? config.numColumns(modObject) : config.numColumns}
			footer={config.footer}
			onOpenChange={open => {
				if (open) setOpenings(count => count + 1);
			}}
			value={value}
			onChange={next => {
				clearStored();
				setValue(next);
			}}
			disabled={disabled}
		/>
	);
};
