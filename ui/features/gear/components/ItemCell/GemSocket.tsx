import type { GemColor } from '@generated/proto/common';
import type { UIGem as Gem } from '@generated/proto/ui';
import { useActionId } from '@sim/hooks/useActionId';
import { ActionId } from '@sim/proto/action_id';
import { getEmptyGemSocketIconUrl } from '@sim/proto/gems';
import { GameAnchor, type GameAnchorProps } from '@ui-kit/GameAnchor';
import clsx from 'clsx';

export interface GemSocketProps extends Omit<GameAnchorProps, 'href' | 'children' | 'testId'> {
	socketColor: GemColor;
	gem: Gem | null;
}

export const GemSocket = ({ socketColor, gem, className, ...rest }: GemSocketProps) => {
	const actionId = gem ? ActionId.fromItemId(gem.id) : undefined;
	const { iconUrl, href } = useActionId(actionId);
	const emptyIconUrl = getEmptyGemSocketIconUrl(socketColor);

	return (
		<GameAnchor
			{...rest}
			className={clsx('ui-gem-socket ui-gem-socket-focus-scope relative size-(--gem-width) shrink-0 not-last:mr-px', className)}
			testId="gem-socket-container"
			href={href || undefined}>
			{gem && (
				<img
					className="absolute inset-gem z-1 inline-block size-gem-inner cursor-pointer rounded-full bg-cover bg-center bg-no-repeat"
					data-testid="gem-icon"
					src={iconUrl || undefined}
					alt=""
				/>
			)}
			<img
				className="absolute inset-0 inline-block size-full cursor-pointer bg-cover bg-center bg-no-repeat"
				data-testid="socket-icon"
				src={emptyIconUrl}
				alt=""
			/>
		</GameAnchor>
	);
};
