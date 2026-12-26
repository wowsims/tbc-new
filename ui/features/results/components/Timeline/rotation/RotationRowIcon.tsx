import { useActionId } from '@sim/hooks/useActionId';
import { useActionIdTooltip } from '@sim/hooks/useActionIdTooltip';
import type { ActionId } from '@sim/proto/action_id';
import { GameIcon } from '@ui-kit/GameIcon';

export interface RotationRowIconProps {
	actionId: ActionId;
	/** Absent for a section header, whose icon links out but carries no tooltip. */
	tooltip?: 'spell' | 'buffAura';
}

export const RotationRowIcon = ({ actionId, tooltip }: RotationRowIconProps) => {
	const { iconUrl, href } = useActionId(actionId);
	const tooltipProps = useActionIdTooltip(tooltip ? actionId : null, tooltip === 'buffAura');

	return <GameIcon testId="rotation-row-icon" className="ui-timeline-row-icon" href={href || undefined} iconUrl={iconUrl} tooltip={tooltipProps} />;
};
