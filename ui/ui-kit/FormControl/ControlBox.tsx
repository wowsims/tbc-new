import { type ControlSize, useControlSize } from '@ui-kit/Field';
import type { ComponentPropsWithoutRef } from 'react';

export interface ControlBoxProps extends Omit<ComponentPropsWithoutRef<'div'>, 'className'> {
	size?: ControlSize;
}

/**
 * The box of `ChoiceField`'s select without its chevron, laid around the caller's own controls in a line. It shows the
 * focus and the disabled look of a control placed directly in it.
 */
export const ControlBox = ({ size, ...props }: ControlBoxProps) => <div className="ui-control-box" data-size={useControlSize(size)} {...props} />;
