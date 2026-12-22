import { useActionId } from '@sim/hooks/useActionId';
import { useActionIdTooltip } from '@sim/hooks/useActionIdTooltip';
import type { ActionId } from '@sim/proto/action_id';
import { GameIcon } from '@ui-kit/GameIcon';

export interface ActionIdIconProps {
	actionId: ActionId;
	/** Aura sets show the buff's own tooltip rather than the spell that applies it. */
	useBuffAura: boolean;
}

/** The icon beside one spell or aura in an action-id menu. */
export const ActionIdIcon = ({ actionId, useBuffAura }: ActionIdIconProps) => {
	const { iconUrl, href } = useActionId(actionId);
	const tooltip = useActionIdTooltip(actionId, useBuffAura);

	return <GameIcon className="mr-1 size-4" href={href || undefined} iconUrl={iconUrl || undefined} {...tooltip} />;
};
