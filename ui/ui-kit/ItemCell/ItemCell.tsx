import { Box, type BoxBorder, type BoxPadding } from '@ui-kit/Box';
import type { ClassValue } from 'clsx';
import clsx from 'clsx';
import { isValidElement, type ReactNode } from 'react';

export interface ItemCellIconProps {
	ilvl?: ReactNode;
	/** The tile's side. `lg` is the item picker's, `md` and `sm` are smaller and carry a smaller item-level badge. */
	size?: 'lg' | 'md' | 'sm';
	children: ReactNode;
}

/** The framed item icon with its item-level badge, for an `ItemCell`'s `icon` or on its own. */
export const ItemCellIcon = ({ ilvl, size = 'lg', children }: ItemCellIconProps) => (
	<div className="ui-item-picker-icon-wrapper" data-size={size === 'lg' ? undefined : size} data-testid="item-picker-icon-wrapper">
		{ilvl !== undefined && (
			<span className="ui-item-picker-ilvl" data-testid="item-picker-ilvl">
				{ilvl}
			</span>
		)}
		{children}
	</div>
);

export interface ItemCellProps {
	icon: ReactNode;
	ilvl?: ReactNode;
	sockets?: ReactNode;
	name: ReactNode;
	labels?: ReactNode;
	action?: ReactNode;
	className?: ClassValue;
	testId?: string;
	border?: BoxBorder;
	padding?: BoxPadding;
	/** `end` right-aligns the name and labels from `md` up. */
	align?: 'start' | 'end';
	rootDataAttributes?: Record<string, string>;
}

export const ItemCell = ({ icon, ilvl, sockets, name, labels, action, className, testId, rootDataAttributes, border, padding, align }: ItemCellProps) => {
	const content = (
		<>
			{isValidElement(icon) && icon.type === ItemCellIcon ? (
				icon
			) : (
				<div className="ui-item-picker-icon-wrapper" data-testid="item-picker-icon-wrapper">
					{ilvl !== undefined && (
						<span className="ui-item-picker-ilvl" data-testid="item-picker-ilvl">
							{ilvl}
						</span>
					)}
					{icon}
					{sockets !== undefined && (
						<div className="ui-item-picker-sockets-container" data-testid="item-picker-sockets-container">
							{sockets}
						</div>
					)}
				</div>
			)}
			<div className="ui-item-picker-labels-container" data-align={align} data-testid="item-picker-labels-container">
				<div className="ui-item-picker-name-row flex gap-1 tracking-normal" data-testid="item-picker-name-row">
					{name}
				</div>
				{labels}
			</div>
			{action}
		</>
	);
	const rootProps = {
		className: clsx('ui-item-picker-root', className),
		'data-testid': testId ?? 'item-picker-root',
		...rootDataAttributes,
	};
	if (border === undefined && padding === undefined) return <div {...rootProps}>{content}</div>;
	return (
		<Box border={border ?? 'none'} padding={padding ?? 'none'} className={rootProps.className} testId={rootProps['data-testid']}>
			{content}
		</Box>
	);
};
