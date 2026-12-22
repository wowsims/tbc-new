import { Drawer as BaseDrawer } from '@base-ui/react/drawer';
import { FieldContext } from '@ui-kit/Field/context/FieldContext';
import { usePortalContainer } from '@ui-kit/hooks/usePortalContainer';
import clsx from 'clsx';
import type { CSSProperties, ReactElement, ReactNode } from 'react';

export type DrawerSide = 'left' | 'bottom' | 'right';

const SWIPE_TO_CLOSE = { left: 'left', bottom: 'down', right: 'right' } as const satisfies Record<DrawerSide, BaseDrawer.Root.Props['swipeDirection']>;

export interface DrawerProps {
	trigger: ReactElement;
	open?: boolean;
	onOpenChange?: (open: boolean) => void;
	ignoreOutsidePress?: (event: Event) => boolean;
	modal?: boolean;
	/** Pins the drawer to that edge as a sheet the kit paints, which a swipe toward the edge closes. */
	side?: DrawerSide;
	/** Keeps the popup's content mounted while closed. */
	keepMounted?: boolean;
	className?: string;
	/** Positions the portalled popup, since it no longer shares a containing block with its anchor. */
	style?: CSSProperties;
	children?: ReactNode;
	testId?: string;
}

export const Drawer = ({
	trigger,
	open,
	onOpenChange,
	ignoreOutsidePress,
	modal = true,
	side,
	keepMounted,
	className,
	style,
	children,
	testId,
}: DrawerProps) => {
	const portalContainer = usePortalContainer();
	// Out of any Field the dialog is opened from, so its controls take no size from that field.
	return (
		<FieldContext.Provider value={null}>
			<BaseDrawer.Root
				open={open}
				modal={modal}
				swipeDirection={side ? SWIPE_TO_CLOSE[side] : undefined}
				onOpenChange={(nextOpen, eventDetails) => {
					if (!nextOpen && eventDetails.reason === 'outside-press' && ignoreOutsidePress?.(eventDetails.event)) {
						eventDetails.cancel();
						return;
					}
					onOpenChange?.(nextOpen);
				}}>
				<BaseDrawer.Trigger render={trigger} />
				<BaseDrawer.Portal container={portalContainer ?? undefined} keepMounted={keepMounted}>
					<BaseDrawer.Viewport className="contents">
						<BaseDrawer.Popup
							className={side ? clsx('ui-drawer', className) : className}
							data-side={side}
							style={style}
							data-testid={testId ?? 'sim-drawer-popup'}>
							{children}
						</BaseDrawer.Popup>
					</BaseDrawer.Viewport>
				</BaseDrawer.Portal>
			</BaseDrawer.Root>
		</FieldContext.Provider>
	);
};
