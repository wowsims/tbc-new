import { Icon } from '@ui-kit/Icon';
import { Popover } from '@ui-kit/Popover';
import type { ReactNode } from 'react';

export interface ListItemPopoverProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	children?: ReactNode;
}

const overlapTrigger = ({ anchor }: { anchor: { width: number } }) => -(anchor.width + 10);

export const ListItemPopover = ({ open, onOpenChange, children }: ListItemPopoverProps) => (
	<Popover
		trigger={<Icon name="ellipsis" size="xl" />}
		triggerClassName="ui-list-picker-item-action"
		triggerTestId="list-picker-item-actions"
		triggerProps={{ openOnHover: true, delay: 0 }}
		open={open}
		onOpenChange={onOpenChange}
		side="left"
		sideOffset={overlapTrigger}
		className="ui-list-picker-item-popover"
		testId="list-picker-item-popover">
		{children}
	</Popover>
);
