import { externalRel } from '@sim/utils/links';
import type { KeyboardEvent, MouseEvent } from 'react';

import type { GameAnchorProps } from './types';

/**
 * The anchor behind every game link, swatch and icon: its `href` is the Wowhead page, and the site's own tooltip opens from it.
 * An anchor that acts takes a native button's keys, Enter on keydown and Space on keyup, so a Base UI trigger rendered onto it sees each key as
 * already handled. With an href, Enter stays the link's own, whose click acts.
 */
export const GameAnchor = ({
	href,
	navigate = true,
	onActivate,
	disabled,
	onClick,
	onKeyDown,
	onKeyUp,
	role,
	tabIndex,
	rel,
	testId,
	ref,
	children,
	...rest
}: GameAnchorProps) => {
	const button = !!onActivate && !href;
	const cancels = !navigate || !!onActivate;

	return (
		<a
			ref={ref}
			data-testid={testId}
			// A tooltip leaves a tap here to the action and opens on a held press instead (useHoldToOpen).
			data-acts={onActivate ? '' : undefined}
			{...rest}
			href={href || undefined}
			rel={externalRel(href || undefined, rel)}
			role={role ?? (button ? 'button' : undefined)}
			aria-disabled={disabled ? 'true' : undefined}
			tabIndex={tabIndex ?? (disabled && !!onActivate ? -1 : button ? 0 : undefined)}
			onClick={
				cancels
					? (event: MouseEvent<HTMLAnchorElement>) => {
							if (href && navigate && (event.ctrlKey || event.metaKey || event.shiftKey)) return;
							event.preventDefault();
							if (!disabled) onActivate?.(event);
							onClick?.(event);
						}
					: onClick
			}
			onKeyDown={
				onActivate
					? (event: KeyboardEvent<HTMLAnchorElement>) => {
							if (event.key === ' ' || (button && event.key === 'Enter')) event.preventDefault();
							if (button && event.key === 'Enter') event.currentTarget.click();
							onKeyDown?.(event);
						}
					: onKeyDown
			}
			onKeyUp={
				onActivate
					? (event: KeyboardEvent<HTMLAnchorElement>) => {
							if (event.key === ' ') {
								event.preventDefault();
								event.currentTarget.click();
							}
							onKeyUp?.(event);
						}
					: onKeyUp
			}>
			{children}
		</a>
	);
};
