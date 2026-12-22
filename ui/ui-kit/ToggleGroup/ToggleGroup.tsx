import { Button, type ButtonVariant } from '@ui-kit/Button';
import { ButtonGroup, type ButtonGroupProps } from '@ui-kit/ButtonGroup';
import { type ControlSize, useControlSize } from '@ui-kit/Field';
import type { ReactNode } from 'react';

export interface ToggleGroupOption<T extends string> {
	value: T;
	label: ReactNode;
}

export type ToggleGroupTone = 'accent' | 'neutral';

export interface ToggleGroupProps<T extends string> {
	options: ReadonlyArray<ToggleGroupOption<T>>;
	value: T;
	/** Called with the clicked option. A click on the option already pressed reports nothing. */
	onChange: (next: T) => void;
	'aria-label'?: string;
	size?: ControlSize;
	/** `neutral` draws the buttons as input fields are drawn, for a switch that should not draw the eye. */
	tone?: ToggleGroupTone;
	orientation?: ButtonGroupProps['orientation'];
	disabled?: boolean;
	className?: string;
	testId?: string;
}

const VARIANTS: Record<ToggleGroupTone, { pressed: ButtonVariant; unpressed: ButtonVariant }> = {
	accent: { pressed: 'primary', unpressed: 'outline-primary' },
	neutral: { pressed: 'field', unpressed: 'outline-field' },
};

export const ToggleGroup = <T extends string>({
	options,
	value,
	onChange,
	'aria-label': ariaLabel,
	size,
	tone = 'accent',
	orientation,
	disabled,
	className,
	testId,
}: ToggleGroupProps<T>) => (
	<ButtonGroup joined className={className} size={useControlSize(size)} orientation={orientation} aria-label={ariaLabel} testId={testId}>
		{options.map(option => (
			<Button
				key={option.value}
				variant={value === option.value ? VARIANTS[tone].pressed : VARIANTS[tone].unpressed}
				aria-pressed={value === option.value}
				disabled={disabled}
				onClick={() => {
					if (value !== option.value) onChange(option.value);
				}}>
				{option.label}
			</Button>
		))}
	</ButtonGroup>
);
