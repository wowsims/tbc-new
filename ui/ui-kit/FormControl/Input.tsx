import { Input as BaseInput, type InputProps as BaseInputProps } from '@base-ui/react/input';
import { FieldContext } from '@ui-kit/Field/context/FieldContext';
import type { ControlSize } from '@ui-kit/Field/types';
import clsx, { type ClassValue } from 'clsx';
import { forwardRef, useContext } from 'react';

export interface InputProps extends Omit<BaseInputProps, 'className' | 'size'> {
	className?: ClassValue;
	/** The control size, which defaults to the nearest Field's. */
	size?: ControlSize;
	/** The native `size` attribute, the box's width in characters. */
	htmlSize?: number;
}

export const Input = forwardRef<HTMLElement, InputProps>(({ className, size, htmlSize, ...props }, ref) => {
	const fieldSize = useContext(FieldContext)?.size;
	return <BaseInput ref={ref} className={clsx('ui-input', className)} data-size={size ?? fieldSize} size={htmlSize} {...props} />;
});
Input.displayName = 'Input';
