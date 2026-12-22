import { FieldContext } from '@ui-kit/Field/context/FieldContext';
import type { ControlSize } from '@ui-kit/Field/types';
import clsx, { type ClassValue } from 'clsx';
import { type ComponentPropsWithoutRef, forwardRef, useContext } from 'react';

export interface TextAreaProps extends Omit<ComponentPropsWithoutRef<'textarea'>, 'className'> {
	className?: ClassValue;
	/** The control size, which defaults to the nearest Field's. */
	size?: ControlSize;
}

export const TextArea = forwardRef<HTMLTextAreaElement, TextAreaProps>(({ className, size, ...props }, ref) => {
	const fieldSize = useContext(FieldContext)?.size;
	return <textarea ref={ref} className={clsx('ui-input', className)} data-size={size ?? fieldSize} {...props} />;
});
TextArea.displayName = 'TextArea';
