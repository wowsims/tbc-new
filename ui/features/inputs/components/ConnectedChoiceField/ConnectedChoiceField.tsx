import { ChoiceField, type ChoiceFieldProps, type ChoiceOption } from '@ui-kit/ChoiceField';
import type { EnumValueConfig } from '@ui-kit/EnumPicker/types';
import type { FieldTooltip } from '@ui-kit/Field/types';
import { useInput } from '@ui-kit/hooks/useInput';
import type { InputConfig } from '@ui-kit/input';
import { useMemo } from 'react';

export interface ConnectedChoiceFieldProps<M> extends Pick<ChoiceFieldProps<number>, 'renderOptionTooltip' | 'className' | 'testId'> {
	modObject: M;
	/** The `enum` input kind: a number field whose choices are the config's `values`. */
	config: InputConfig<M, number> & { id: string; values: ReadonlyArray<EnumValueConfig> };
}

export const ConnectedChoiceField = <M,>({ modObject, config, className, ...presentation }: ConnectedChoiceFieldProps<M>) => {
	const { value, setValue, hidden, disabled } = useInput(modObject, config);
	const options = useMemo<Array<ChoiceOption<number>>>(
		() => config.values.map(entry => ({ value: entry.value, label: entry.name, tooltip: entry.tooltip })),
		[config.values],
	);
	if (hidden) return null;
	return (
		<ChoiceField<number>
			{...presentation}
			id={config.id}
			label={config.label}
			labelTooltip={config.labelTooltip as FieldTooltip | undefined}
			description={config.description as string | undefined}
			className={[config.extraClassNames, className]}
			value={value}
			onChange={setValue}
			disabled={disabled}
			options={options}
		/>
	);
};
