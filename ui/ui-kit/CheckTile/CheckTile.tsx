import { BooleanPicker } from '@ui-kit/BooleanPicker';
import type { ControlSize } from '@ui-kit/Field';
import clsx, { type ClassValue } from 'clsx';
import { type MouseEvent, type ReactNode, type Ref, useId, useRef } from 'react';

export interface CheckTileProps {
	value: boolean;
	onChange: (checked: boolean) => void;
	/** Draws a mixed box. A press reports `!value`, so a partly ticked tile passes `value` false and a press ticks it. */
	indeterminate?: boolean;
	/** Dims the box, the leading slot and the text, and a press ticks nothing. The trailing slot keeps its look. */
	disabled?: boolean;
	/** Names the box, unless `aria-label` does. */
	title: ReactNode;
	/** A line under the title, which describes the box. */
	meta?: ReactNode;
	/** Between the box and the title, such as an icon. */
	leading?: ReactNode;
	/** After the text. A control in it keeps its own presses. */
	trailing?: ReactNode;
	/** Names the box when the title holds more than the name, such as a badge. */
	'aria-label'?: string;
	/** The box's size on the control scale. */
	size?: ControlSize;
	/** The box, such as a dialog's first focus. */
	boxRef?: Ref<HTMLElement>;
	className?: ClassValue;
	testId?: string;
}

// The box takes its own press, and a control inside the tile keeps its press to itself.
const CONTROLS =
	'a, button, input, label, select, textarea, summary, [role="checkbox"], [role="switch"], [role="radio"], [role="button"], [role="combobox"], [role="slider"]';

/**
 * A tile or row that is one checkbox: a press anywhere on it ticks the box, and the box is the keyboard's way in. A press
 * in a popup that a control of the tile opens reaches the tile through React alone and ticks nothing.
 */
export const CheckTile = ({
	value,
	onChange,
	indeterminate,
	disabled,
	title,
	meta,
	leading,
	trailing,
	'aria-label': ariaLabel,
	size,
	boxRef,
	className,
	testId = 'check-tile',
}: CheckTileProps) => {
	const titleId = useId();
	const metaId = useId();
	// A press that starts on a control and ends on the tile's text clicks the tile itself.
	const pressedControl = useRef(false);
	const inControl = (root: Element, target: Element) => {
		const control = target.closest(CONTROLS);
		return !!control && root.contains(control);
	};
	const onClick = (event: MouseEvent<HTMLDivElement>) => {
		const target = event.target as Element;
		if (disabled || pressedControl.current || !event.currentTarget.contains(target) || inControl(event.currentTarget, target)) return;
		onChange(!value);
	};

	return (
		<div
			className={clsx('ui-check-tile', className)}
			data-disabled={disabled ? '' : undefined}
			data-testid={testId}
			onPointerDown={event => {
				pressedControl.current = inControl(event.currentTarget, event.target as Element);
			}}
			onClick={onClick}>
			<span className="ui-check-tile-control">
				<BooleanPicker
					ref={boxRef}
					size={size}
					value={value}
					indeterminate={indeterminate}
					disabled={disabled}
					onChange={onChange}
					aria-label={ariaLabel}
					aria-labelledby={ariaLabel ? undefined : titleId}
					aria-describedby={meta ? metaId : undefined}
				/>
				{leading}
				<span className="ui-check-tile-text">
					<span id={titleId} className="ui-check-tile-title">
						{title}
					</span>
					{meta && (
						<span id={metaId} className="ui-check-tile-meta">
							{meta}
						</span>
					)}
				</span>
			</span>
			{trailing}
		</div>
	);
};
