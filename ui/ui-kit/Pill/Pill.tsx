import { Button } from '@ui-kit/Button';
import clsx from 'clsx';
import type { ComponentPropsWithoutRef } from 'react';

export type PillTone = 'neutral' | 'positive' | 'negative' | 'warning' | 'primary';
export type PillRounded = 'full' | 'xs';
export type PillSize = 'xs' | 'sm' | 'md';

interface PillLook {
	/** The text colour, with a background that is a tint of it. */
	tone?: PillTone;
	size?: PillSize;
	rounded?: PillRounded;
	/** A count: one number centred in a pill at least as wide as it is tall. */
	count?: boolean;
	testId?: string;
}

export type PillProps = PillLook & ComponentPropsWithoutRef<'span'>;
export type PillButtonProps = PillLook & ComponentPropsWithoutRef<'button'>;

export const Pill = ({ tone = 'neutral', size = 'sm', rounded = 'full', count, className, testId = 'pill', children, ...props }: PillProps) => (
	<span
		className={clsx('ui-pill', className)}
		data-tone={tone}
		data-rounded={rounded}
		data-size={size}
		data-count={count ? '' : undefined}
		data-testid={testId}
		{...props}>
		{children}
	</span>
);

/** A pill that is pressed, such as a toggle with `aria-pressed`. */
export const PillButton = ({ tone = 'neutral', size = 'sm', rounded = 'full', count, className, testId = 'pill', children, ...props }: PillButtonProps) => (
	<Button
		{...props}
		variant="unstyled"
		className={clsx('ui-pill cursor-pointer hover:bg-current/30 focus-visible:focus-ring', className)}
		data-tone={tone}
		data-rounded={rounded}
		data-size={size}
		data-count={count ? '' : undefined}
		data-testid={testId}>
		{children}
	</Button>
);
