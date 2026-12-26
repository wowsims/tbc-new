import { Switch as BaseSwitch } from '@base-ui/react/switch';
import type { ControlledProps, ControlSize } from '@ui-kit/Field';
import clsx from 'clsx';
import type { ReactNode } from 'react';

export type SwitchTone = 'accent' | 'neutral';
export type SwitchLabelPlacement = 'start' | 'end';

export interface SwitchProps extends ControlledProps<boolean> {
	label?: ReactNode;
	/** The side of the track the label sits on. */
	labelPlacement?: SwitchLabelPlacement;
	size?: ControlSize;
	/** `neutral` draws the track in grey when on, for a switch that should not draw the eye. */
	tone?: SwitchTone;
	'aria-label'?: string;
	className?: string;
	testId?: string;
}

export const Switch = ({
	value,
	onChange,
	disabled,
	label,
	labelPlacement = 'end',
	size = 'sm',
	tone = 'accent',
	'aria-label': ariaLabel,
	className,
	testId = 'switch',
}: SwitchProps) => (
	<label
		className={clsx('ui-switch', className)}
		data-size={size}
		data-tone={tone}
		data-label-placement={labelPlacement}
		data-disabled={disabled ? '' : undefined}
		data-testid={testId}>
		<BaseSwitch.Root
			className="ui-switch-track"
			checked={value}
			disabled={disabled}
			aria-label={ariaLabel}
			onCheckedChange={checked => onChange(checked)}
			data-testid={`${testId}-control`}>
			<BaseSwitch.Thumb className="ui-switch-thumb" />
		</BaseSwitch.Root>
		{label !== undefined && <span className="ui-switch-label">{label}</span>}
	</label>
);
