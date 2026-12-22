import i18n from '@i18n/config';
import { Button } from '@ui-kit/Button';
import { Popover } from '@ui-kit/Popover';
import clsx from 'clsx';
import { type ReactNode, useEffect, useState } from 'react';

export interface MoreSourcesPopoverProps {
	count: number;
	/** On the trigger. */
	className?: string;
	triggerTestId?: string;
	/** The sources list, rendered only while the popover is open. */
	children: ReactNode;
}

/**
 * A `+N` that opens a list of an item's sources on hover, a tap or Tab. A popover, because a react-tooltip in hover
 * mode opens on touchstart and closes on the click that follows, so a tap shows nothing.
 */
export const MoreSourcesPopover = ({ count, className, triggerTestId, children }: MoreSourcesPopoverProps) => {
	const [open, setOpen] = useState(false);
	// When focus is elsewhere in a dialog around the trigger and the list is open under the pointer, the dialog takes Escape first.
	useEffect(() => {
		if (!open) return;
		const closeList = (event: KeyboardEvent) => {
			if (event.key !== 'Escape') return;
			event.stopPropagation();
			setOpen(false);
		};
		window.addEventListener('keydown', closeList, true);
		return () => window.removeEventListener('keydown', closeList, true);
	}, [open]);
	return (
		<Popover
			open={open}
			onOpenChange={setOpen}
			align="start"
			trigger={`+${count}`}
			triggerRender={<Button variant="outline-secondary" size="none" className={clsx('shrink-0 px-1 text-xs', className)} />}
			triggerTestId={triggerTestId}
			triggerProps={{
				'aria-label': i18n.t('gear_tab.gear_picker.more_sources', { count }),
				openOnHover: true,
				delay: 0,
				// When Tab brought the focus, Tab's release lands here. A focus handler would also fire on a tap, whose click then
				// closes what it opened, and when Escape hands the focus back.
				onKeyUp: event => {
					if (event.key === 'Tab') setOpen(true);
				},
				// The pointer already holds the list open. Base UI would close it under the pointer, or within 500 ms of the
				// hover keep it open after the pointer leaves.
				onClick: event => {
					if (open && (event.nativeEvent as PointerEvent).pointerType === 'mouse') event.preventBaseUIHandler();
				},
			}}>
			{children}
		</Popover>
	);
};
