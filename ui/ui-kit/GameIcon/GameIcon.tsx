import { GameAnchor, type GameAnchorProps } from '@ui-kit/GameAnchor';
import clsx from 'clsx';

export interface GameIconProps extends GameAnchorProps {
	/** A `div` takes the look, the label and the tooltip props, and none of the anchor's props. */
	as?: 'a' | 'div';
	iconUrl?: string;
	/** The attributes of the site's own spell or item tooltip, spread onto the element. */
	tooltip?: Record<string, string | undefined>;
	label?: string;
}

export const GameIcon = ({ as = 'a', iconUrl, tooltip, label, className, testId, children, ...rest }: GameIconProps) => {
	const look = {
		className: clsx('relative inline-block bg-cover bg-center bg-no-repeat', className),
		'aria-label': label,
		style: iconUrl ? { backgroundImage: `url('${iconUrl}')` } : undefined,
		...tooltip,
	};

	if (as === 'div')
		return (
			<div data-testid={testId} {...look}>
				{children}
			</div>
		);

	return (
		<GameAnchor testId={testId} {...look} {...rest}>
			{children}
		</GameAnchor>
	);
};
