import { BooleanPicker, type BooleanPickerProps } from '@ui-kit/BooleanPicker';
import { ChoiceField, type ChoiceFieldProps } from '@ui-kit/ChoiceField';
import type { EnumValueConfig } from '@ui-kit/MultiComboBox';
import { NumberField, type NumberFieldProps } from '@ui-kit/TextField';
import { useState } from 'react';

export type StoryEnumProps = Omit<ChoiceFieldProps<number>, 'value' | 'onChange' | 'options'> & { values: Array<EnumValueConfig>; initial?: number };

export const StoryEnum = ({ initial, values, ...props }: StoryEnumProps) => {
	const [value, setValue] = useState(initial ?? values[0]?.value ?? 0);
	return <ChoiceField {...props} options={values.map(entry => ({ value: entry.value, label: entry.name }))} value={value} onChange={setValue} />;
};

export type StoryNumberProps = Omit<NumberFieldProps, 'value' | 'onChange'> & { initial?: number };

export const StoryNumber = ({ initial = 0, ...props }: StoryNumberProps) => {
	const [value, setValue] = useState(initial);
	return <NumberField {...props} value={value} onChange={setValue} />;
};

export type StoryBooleanProps = Omit<BooleanPickerProps, 'value' | 'onChange'> & { initial?: boolean };

export const StoryBoolean = ({ initial = false, ...props }: StoryBooleanProps) => {
	const [value, setValue] = useState(initial);
	return <BooleanPicker {...props} value={value} onChange={setValue} />;
};
