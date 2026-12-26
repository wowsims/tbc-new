import { Field, hasFieldFrame } from '@ui-kit/Field';
import type { ControlledProps, FieldFrameProps, ResolvedIcon } from '@ui-kit/Field/types';
import { IconSwatch, type IconSwatchProps } from '@ui-kit/IconSwatch';
import { isRightClick } from '@ui-kit/utils/dom';
import clsx from 'clsx';
import { type MouseEvent, useId, useRef } from 'react';

import { improvedOverlay } from './improvedOverlay';

/** No `size`: the control is an icon swatch, not a form-height control. */
export interface IconPickerProps
	extends Omit<FieldFrameProps, 'size'>, ControlledProps<number>, Pick<IconSwatchProps, 'keptTooltip' | 'overwrittenTooltip' | 'overwrittenPartly'> {
	/** The number of states the icon cycles through: 2 is on/off, 0 is unlimited. */
	states: number;
	icon?: ResolvedIcon;
	/** Shown from states 3 up. */
	improvedIcon?: ResolvedIcon;
	/** Shown from states 4 up. */
	improvedIcon2?: ResolvedIcon;
}

/** Without a label, description or layout the swatch renders bare, and with any of them it sits in a `Field` laid out as `icon`, whatever layout the caller passes. */
export const IconPicker = ({
	states,
	icon,
	improvedIcon,
	improvedIcon2,
	keptTooltip,
	overwrittenTooltip,
	overwrittenPartly,
	value,
	onChange,
	disabled,
	className,
	testId,
	...frameProps
}: IconPickerProps) => {
	const labelId = useId();
	const controlRef = useRef<HTMLAnchorElement>(null);
	const rooted = hasFieldFrame(frameProps);

	const handleLeftClick = () => {
		// An <a> cannot be disabled, so the state change has to be stopped here.
		if (disabled) return;

		if (states === 0 || value + 1 < states) {
			onChange(value + 1);
		} else if (value > 0) {
			onChange(0);
		}
	};

	const handleRightClick = () => {
		if (disabled) return;

		if (value > 0) {
			onChange(value - 1);
		} else {
			onChange(states === 0 ? 1 : states - 1);
		}
	};

	// The improved icons are anchors beside the swatch, not inside it, so each carries these too.
	const stateEvents = {
		onActivate: handleLeftClick,
		onContextMenu: (event: MouseEvent) => event.preventDefault(),
		onMouseDown: (event: MouseEvent) => {
			if (isRightClick(event.nativeEvent)) {
				event.preventDefault();
				handleRightClick();
			}
		},
	};

	const { text, badges } = improvedOverlay({ states, value, improvedIcon, improvedIcon2, testIdPrefix: 'icon-input', disabled, events: stateEvents });

	const swatch = (
		<IconSwatch
			icon={icon}
			href={icon?.href}
			active={value > 0}
			disabled={disabled}
			text={text}
			badges={badges}
			keptTooltip={keptTooltip}
			overwrittenTooltip={overwrittenTooltip}
			overwrittenPartly={overwrittenPartly}
			className={clsx(value === 0 && 'grayscale', !rooted && className)}
			testId={testId ?? 'icon-picker-root'}
			// The glyph is a background image, so without this the anchor announces nothing.
			aria-label={icon?.name || undefined}
			{...(rooted ? { ref: controlRef, 'aria-labelledby': labelId } : {})}
			{...stateEvents}
		/>
	);

	if (!rooted) return swatch;

	return <Field {...frameProps} layout="icon" className={className} disabled={disabled} leading={swatch} labelId={labelId} controlRef={controlRef} />;
};
