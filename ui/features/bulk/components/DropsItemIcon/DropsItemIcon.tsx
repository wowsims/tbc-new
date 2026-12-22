import type { UIItem } from '@generated/proto/ui';
import { ActionId } from '@sim/proto/action_id';
import { baseIlvl } from '@sim/proto/items';
import { wowheadIconUrl } from '@sim/proto/wowhead';
import { GameIcon, type GameIconProps } from '@ui-kit/GameIcon';
import { useActionId } from '@ui-kit/hooks/useActionId';
import { ItemCellIcon, type ItemCellIconProps } from '@ui-kit/ItemCell';
import clsx from 'clsx';
import type { ReactNode } from 'react';

export interface DropsItemIconProps extends Pick<GameIconProps, 'navigate' | 'tabIndex'> {
	id: number;
	/** The database's item. Undefined leaves out the item level. */
	item: UIItem | undefined;
	/** The random suffix the tooltip shows. */
	randomSuffixId?: number;
	/** The link's accessible name. */
	name: string;
	size?: ItemCellIconProps['size'];
	/** On the link. */
	className?: string;
	testId?: string;
	/** Laid over the icon, such as an equip button. */
	children?: ReactNode;
}

/**
 * An item's framed icon with its item level, linked to its Wowhead page. The link opens the item's tooltip, with the
 * suffix it names. `navigate={false}` keeps the tooltip and cancels the click. An item the database names no icon for
 * takes the one the tooltip files name, or else the one Wowhead's lookup gives. An item whose icon fails to load keeps
 * its tile.
 */
export const DropsItemIcon = ({ id, item, randomSuffixId, name, size, className, testId, navigate, tabIndex, children }: DropsItemIconProps) => {
	const fetched = useActionId(item?.icon ? undefined : ActionId.fromItemId(id));
	return (
		<ItemCellIcon ilvl={item && baseIlvl(item)} size={size}>
			<GameIcon
				className={clsx('size-full bg-surface', className)}
				testId={testId}
				href={ActionId.makeItemUrl(id, randomSuffixId)}
				navigate={navigate}
				tabIndex={tabIndex}
				label={name}
				tooltip={{ 'data-whtticon': 'false' }}
				iconUrl={item?.icon ? wowheadIconUrl(item.icon, 'medium') : fetched.iconUrl || undefined}
			/>
			{children}
		</ItemCellIcon>
	);
};
