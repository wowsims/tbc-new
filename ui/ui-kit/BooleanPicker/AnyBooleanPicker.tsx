import { BooleanPicker as ConfigBooleanPicker, type BooleanPickerProps } from './BooleanPicker';
import { CheckboxField, type CheckboxFieldProps } from './CheckboxField';

/** A `config` draws the picker bound to a sim object; without one the caller holds `value` and `onChange`. */
export function BooleanPicker<ModObject>(props: BooleanPickerProps<ModObject>): React.JSX.Element;
export function BooleanPicker(props: CheckboxFieldProps): React.JSX.Element;
export function BooleanPicker<ModObject>(props: BooleanPickerProps<ModObject> | CheckboxFieldProps) {
	return 'config' in props ? <ConfigBooleanPicker {...props} /> : <CheckboxField {...props} />;
}
