import { ActionId } from '@sim/proto/action_id';
import { useActionId } from '@ui-kit/hooks/useActionId';
import { Icon, type IconName } from '@ui-kit/Icon';

export interface UnitIconProps {
	icon?: IconName;
	/** A `UnitValue.iconUrl`: an `ActionId` to resolve, or a plain image url. */
	iconUrl?: string | ActionId;
}

/** The three shapes a `UnitValue` icon takes, a kit glyph, an action or an image url, as one element. */
export const UnitIcon = ({ icon, iconUrl }: UnitIconProps) => {
	const { iconUrl: resolved } = useActionId(iconUrl instanceof ActionId ? iconUrl : undefined);

	if (iconUrl instanceof ActionId) return <img className="ui-unit-icon" data-testid="unit-picker-item-icon" src={resolved || undefined} alt="" />;
	if (icon) return <Icon name={icon} style="base" className="ui-unit-icon" data-testid="unit-picker-item-icon" />;
	return <img className="ui-unit-icon" data-testid="unit-picker-item-icon" src={iconUrl} alt="" />;
};
