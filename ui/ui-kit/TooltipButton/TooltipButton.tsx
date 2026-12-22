import { Button } from '@ui-kit/Button';
import { Icon, type IconProps } from '@ui-kit/Icon';
import { Tooltip, tooltipAnchorProps, type TooltipPlace } from '@ui-kit/Tooltip';
import clsx from 'clsx';
import { type ReactNode, useId } from 'react';

export interface TooltipButtonProps {
	tooltip: ReactNode;
	/** The accessible name, which a rich tooltip needs; a string tooltip names the button itself. */
	label?: string;
	icon?: IconProps['name'];
	iconStyle?: IconProps['style'];
	place?: TooltipPlace;
	className?: string;
	testId?: string;
}

export const TooltipButton = ({
	tooltip,
	label,
	icon = 'circle-question',
	iconStyle = 'regular',
	place,
	className,
	testId = 'tooltip-button',
}: TooltipButtonProps) => {
	const id = useId();
	return (
		<>
			<Button
				variant="link"
				aria-label={label ?? (typeof tooltip === 'string' ? tooltip : undefined)}
				className={clsx('flex items-center justify-center', className)}
				data-testid={testId}
				{...tooltipAnchorProps(id)}>
				<Icon name={icon} style={iconStyle} />
			</Button>
			<Tooltip id={id} content={tooltip} place={place} />
		</>
	);
};
