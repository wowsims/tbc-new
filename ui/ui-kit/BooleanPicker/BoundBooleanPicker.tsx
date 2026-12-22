import { useInput } from '@ui-kit/hooks/useInput';

import { BooleanPicker as PlainBooleanPicker, type BooleanPickerProps } from './BooleanPicker';
import type { AnyBooleanPickerConfig } from './types';

export interface BoundBooleanPickerProps<ModObject> {
	modObject: ModObject;
	config: AnyBooleanPickerConfig<ModObject>;
}

const BoundBooleanPicker = <ModObject,>({ modObject, config }: BoundBooleanPickerProps<ModObject>) => {
	const { value, setValue, hidden, disabled } = useInput(modObject, config);
	if (hidden) return null;
	return (
		<PlainBooleanPicker
			id={config.id}
			label={config.label}
			labelTooltip={config.labelTooltip}
			description={config.description}
			layout={config.layout}
			className={config.extraClassNames}
			testId="boolean-picker-root"
			reverse={config.reverse}
			value={value}
			onChange={setValue}
			disabled={disabled}
		/>
	);
};

/** A `config` draws the checkbox bound to a sim object; without one the caller holds `value` and `onChange`. */
export function BooleanPicker<ModObject>(props: BoundBooleanPickerProps<ModObject>): React.JSX.Element;
export function BooleanPicker(props: BooleanPickerProps): React.JSX.Element;
export function BooleanPicker<ModObject>(props: BoundBooleanPickerProps<ModObject> | BooleanPickerProps) {
	return 'config' in props ? <BoundBooleanPicker {...props} /> : <PlainBooleanPicker {...props} />;
}
