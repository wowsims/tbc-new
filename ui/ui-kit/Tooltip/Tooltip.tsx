import { usePortalContainer } from '@ui-kit/hooks/usePortalContainer';
import clsx from 'clsx';
import { forwardRef, type ReactNode, useCallback, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { type ITooltip, Tooltip as ReactTooltip, type TooltipRefProps } from 'react-tooltip';

import { hasHover } from '../../shared/pointer';
import { besidePlacement } from './beside_placement';
import { useFocusByScript } from './useFocusByScript';

export type TooltipPlace = 'top' | 'right' | 'bottom' | 'left';

const DEFAULT_MAX_WIDTH = 'max-w-tooltip max-xl:max-w-tooltip-lg max-md:max-w-tooltip-sm';

export interface TooltipProps {
	/** Anchors opt in with `data-tooltip-id={id}`; one Tooltip can serve many of them. */
	id: string;
	content?: ReactNode;
	/** Per-anchor content, for one Tooltip serving a whole column: read the row off `activeAnchor`. Returning nothing renders no tooltip at all. */
	render?: ITooltip['render'];
	/** `beside` sets it on the anchor's right, or its left where there is no room, with their tops level. */
	place?: TooltipPlace | 'beside';
	/** A selector for the anchors in place of `data-tooltip-id`, for a tooltip every element of a kind opens. */
	anchorSelect?: string;
	/**
	 * The content brings its own frame and, without hover, links to the page the anchor shows. There a tap on a link
	 * anchor opens the tooltip instead of following the link. With hover, focus opens it only when a navigation key moved it.
	 */
	carriesLink?: boolean;
	/** The same as `width`. */
	widthClassName?: string;
	/** Lets the pointer enter the tooltip, for content with links or buttons in it. */
	clickable?: boolean;
	/** A popover: opens on click instead of hover, and closes on a click outside itself or Escape. */
	openOnClick?: boolean;
	/** Keeps a hover tooltip open when its anchor is clicked, for a toggle whose tooltip tells its state. */
	staysOnClick?: boolean;
	/** Unmounts the tooltip. Use it to suppress one while a popover on the same control is open. */
	hidden?: boolean;
	/** Fires after the open and close transitions, not at the request — see `BonusStatsLink`. */
	onOpenChange?: (open: boolean) => void;
	width?: string;
	maxWidth?: 'default' | 'none' | string;
	align?: 'start' | 'center';
	padded?: boolean;
	className?: string;
	testId?: string;
}

// react-tooltip splits click-close into an anchor half and a global half, and defaults the anchor half off (`closeEvents.click`), so without `HOVER_CLOSE` the bonus-stat icon's tooltip stayed open behind the popover its own button had just opened.
const GLOBAL_CLOSE = { clickOutsideAnchor: true, escape: true };
// `openEvents` is deliberately never passed.
const HOVER_CLOSE = { mouseleave: true, blur: true, click: true };
const TOGGLE_CLOSE = { mouseleave: true, blur: true };
// A tapped button that opens a dialog moves focus into it, which closes its label instead of leaving it over the dialog.
const TAP_CLOSE = { blur: true };

/** Content is `children`, which react-tooltip does not render until the tooltip first opens — so a picker built inside one costs nothing until it is shown. */
export const Tooltip = forwardRef<TooltipRefProps, TooltipProps>(
	(
		{
			id,
			content,
			render,
			place = 'top',
			anchorSelect,
			carriesLink,
			widthClassName,
			clickable,
			openOnClick,
			staysOnClick,
			hidden,
			onOpenChange,
			width,
			maxWidth = 'default',
			align,
			padded,
			className,
			testId,
		},
		ref,
	) => {
		const maxWidthClassName = maxWidth === 'default' ? DEFAULT_MAX_WIDTH : maxWidth === 'none' ? 'max-w-none' : maxWidth;
		const portalContainer = usePortalContainer();
		// Only a tooltip that carries a link changes how touch opens it.
		const touch = !!carriesLink && !hasHover();
		// The tooltip's own link matches the anchors it opens on, but is none of them.
		const inTooltip = useCallback((element: Element | null) => !!element && !!document.getElementById(id)?.contains(element), [id]);
		useEffect(() => {
			if (!touch) return;
			const selector = anchorSelect ?? `[data-tooltip-id="${id}"]`;
			const tapLink = (event: MouseEvent) => {
				const anchor = event.target instanceof Element ? event.target.closest(selector) : null;
				if (anchor instanceof HTMLAnchorElement && anchor.href && !inTooltip(anchor)) event.preventDefault();
			};
			document.addEventListener('click', tapLink, true);
			return () => document.removeEventListener('click', tapLink, true);
		}, [touch, anchorSelect, id, inTooltip]);
		const focusByScript = useFocusByScript(!!carriesLink && !touch);
		const ignoresAnchor = useCallback((anchor: Element | null) => focusByScript() || inTooltip(anchor), [focusByScript, inTooltip]);
		const tooltip = (
			<ReactTooltip
				ref={ref}
				id={id}
				render={render}
				anchorSelect={anchorSelect}
				place={place === 'beside' ? 'right' : place}
				middlewares={place === 'beside' ? besidePlacement : undefined}
				disableTooltip={carriesLink ? ignoresAnchor : undefined}
				clickable={clickable || touch}
				openOnClick={openOnClick || touch}
				closeEvents={openOnClick ? undefined : touch ? TAP_CLOSE : staysOnClick ? TOGGLE_CLOSE : HOVER_CLOSE}
				globalCloseEvents={GLOBAL_CLOSE}
				hidden={hidden}
				afterShow={onOpenChange && (() => onOpenChange(true))}
				afterHide={onOpenChange && (() => onOpenChange(false))}
				delayHide={0}
				delayShow={0}
				className={clsx(
					'sim-tooltip',
					'ui-tooltip',
					'rounded-none bg-overlay text-sm text-white',
					maxWidthClassName,
					width,
					widthClassName,
					align === 'start' && 'text-left',
					(padded === false || carriesLink) && 'sim-tooltip--unpadded',
					carriesLink && 'border-0 bg-transparent',
					testId,
					className,
				)}
				noArrow
				disableStyleInjection="core">
				{content}
			</ReactTooltip>
		);
		return portalContainer ? createPortal(tooltip, portalContainer) : tooltip;
	},
);
Tooltip.displayName = 'Tooltip';
