import { Checkbox } from '@base-ui/react/checkbox';
import { type ControlledProps, type ControlSize, Field, type FieldFrameProps, hasFieldFrame, useControlSize } from '@ui-kit/Field';
import { FieldContext } from '@ui-kit/Field/context/FieldContext';
import { Icon } from '@ui-kit/Icon';
import clsx from 'clsx';
import { type KeyboardEvent, useContext } from 'react';

import type { BooleanPickerOptions } from './types';

export type BooleanPickerProps = FieldFrameProps & ControlledProps<boolean> & BooleanPickerOptions;

const Mark = ({ indeterminate }: { indeterminate?: boolean }) => <Icon name={indeterminate ? 'minus' : 'check'} className="text-primary-foreground" />;

// Rendered inside the field root, so a focusable disabled box reaches its label's tooltip. Base UI's disabled tabIndex of
// -1 gives way to one passed here. An undefined tabIndex would override Base UI's 0 too, so it is spread only when set.
// Base UI drops its own key handlers on a disabled box, so the capture handler keeps Space from scrolling the page.
// The tooltip opens at the label, not at the box, so a side placement sits beside the label text.
const Box = ({ focusable, ...props }: Checkbox.Root.Props & { focusable: boolean }) => {
	const labelTooltip = useContext(FieldContext)?.labelTooltip;
	const focusableProps = focusable
		? {
				tabIndex: 0,
				onKeyDownCapture: (event: KeyboardEvent) => event.key === ' ' && event.preventDefault(),
				onFocus: () => labelTooltip?.current?.open(),
				onBlur: () => labelTooltip?.current?.close(),
			}
		: {};
	return <Checkbox.Root {...props} {...focusableProps} />;
};

export const BooleanPicker = ({
	value,
	onChange,
	disabled,
	reverse,
	invalid,
	className,
	testId,
	'aria-label': ariaLabel,
	'aria-labelledby': labelledBy,
	'aria-describedby': describedBy,
	focusableWhenDisabled,
	indeterminate,
	density = 'default',
	ref,
	...frameProps
}: BooleanPickerProps) => {
	const hasFrame = hasFieldFrame(frameProps);
	const size = useControlSize(frameProps.size);

	const input = (
		<Box
			ref={ref}
			focusable={!!(disabled && focusableWhenDisabled)}
			id={frameProps.id}
			data-size={size}
			data-density={density}
			aria-label={ariaLabel}
			aria-labelledby={labelledBy}
			aria-invalid={invalid || undefined}
			aria-describedby={describedBy}
			className={clsx('ui-boolean-picker-input inline-flex items-center justify-center p-0', !hasFrame && className)}
			data-testid={hasFrame ? 'boolean-picker-input' : (testId ?? 'boolean-picker-input')}
			checked={value}
			indeterminate={indeterminate}
			disabled={disabled}
			onCheckedChange={checked => onChange(checked)}>
			<Checkbox.Indicator className="ui-boolean-picker-indicator">
				<Mark indeterminate={indeterminate} />
			</Checkbox.Indicator>
		</Box>
	);

	if (!hasFrame) return input;

	return (
		<Field
			{...frameProps}
			className={['ui-boolean-picker', className]}
			testId={testId ?? 'boolean-picker-root'}
			disabled={disabled}
			reverse={reverse}
			leading={reverse ? undefined : input}>
			{reverse ? input : undefined}
		</Field>
	);
};

export interface BooleanPickerBoxProps {
	checked: boolean;
	indeterminate?: boolean;
	size?: ControlSize;
}

/**
 * The box alone, for an element that is the checkbox itself, such as a tile that also links out. It is hidden from
 * assistive tech, which reads the element's `role="checkbox"` and `aria-checked`.
 */
export const BooleanPickerBox = ({ checked, indeterminate, size }: BooleanPickerBoxProps) => (
	<span
		aria-hidden
		className="ui-boolean-picker-input inline-flex items-center justify-center"
		data-size={useControlSize(size)}
		data-density="default"
		data-checked={checked && !indeterminate ? '' : undefined}
		data-indeterminate={indeterminate ? '' : undefined}>
		{(checked || indeterminate) && (
			<span className="ui-boolean-picker-indicator">
				<Mark indeterminate={indeterminate} />
			</span>
		)}
	</span>
);
