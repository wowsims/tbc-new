import { usePortalContainer } from '@ui-kit/hooks/usePortalContainer';
import clsx from 'clsx';
import { forwardRef, type ReactNode, type Ref, useCallback, useEffect, useReducer, useRef } from 'react';
import { createPortal } from 'react-dom';
import { type ITooltip, Tooltip as ReactTooltip, type TooltipRefProps } from 'react-tooltip';

import { hasHover } from '../../shared/pointer';
import { besidePlacement } from './beside_placement';
import { useFocusByScript } from './useFocusByScript';
import { ACTS_ATTRIBUTE, useHoldToOpen } from './useHoldToOpen';

export type TooltipPlace = 'top' | 'right' | 'bottom' | 'bottom-end' | 'left';

const DEFAULT_MAX_WIDTH = 'max-w-tooltip max-xl:max-w-tooltip-lg max-md:max-w-tooltip-sm';

export interface TooltipProps {
	/** Anchors opt in with `data-tooltip-id={id}`, and one Tooltip can serve many of them. */
	id: string;
	/** A selector for the anchors in place of `data-tooltip-id`, for a tooltip every element of a kind opens. */
	anchorSelect?: string;
	content?: ReactNode;
	/** Per-anchor content, for one Tooltip serving a whole column: read the row off `activeAnchor`. Returning nothing renders no tooltip at all. */
	render?: ITooltip['render'];
	/** `beside` sets it on the anchor's right, or its left where there is no room, with their tops level. */
	place?: TooltipPlace | 'beside';
	/** Lets the pointer enter the tooltip, for content with links or buttons in it. */
	clickable?: boolean;
	/**
	 * The content brings its own frame and, without hover, links to the page the anchor shows, as the game tooltips do.
	 * There a tap on a link anchor opens the tooltip instead of following the link, and the link in it can be tapped. An
	 * anchor with an action of its own (`ACTS_ATTRIBUTE`, which `GameAnchor` sets with `onActivate`) runs it on a tap and
	 * opens the tooltip on a held press instead. With hover the pointer passes through the tooltip, which closes once the
	 * pointer leaves the anchor. Focus opens it only when Tab or another navigation key moved it, or when it lands on what
	 * the pointer is over.
	 */
	carriesLink?: boolean;
	/** A popover: opens on click instead of hover, and closes on a click outside itself or Escape. */
	openOnClick?: boolean;
	/** Keeps a hover tooltip open when its anchor is clicked, for a toggle whose tooltip tells its state. */
	staysOnClick?: boolean;
	/** Unmounts the tooltip. Use it to suppress one while a popover on the same control is open. */
	hidden?: boolean;
	/** Fires after the open and close transitions, not at the request — see `BonusStatsLink`. */
	onOpenChange?: (open: boolean) => void;
	widthClassName?: string;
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

type RenderTooltip = NonNullable<ITooltip['render']>;

const setForwarded = <T,>(ref: Ref<T> | undefined, value: T | null) => {
	if (typeof ref === 'function') ref(value);
	else if (ref) ref.current = value;
};

// react-tooltip sets it on an anchor as it opens, and no render reads it.
const OWN_ATTRIBUTE = 'aria-describedby';

/** A function to call with each anchor a render reads: from then on, open or closed, a change to that anchor's attributes calls `onChange`. */
const useAnchorWatch = (onChange: () => void) => {
	const watched = useRef<{ anchor: Element; observer: MutationObserver } | null>(null);
	useEffect(
		() => () => {
			watched.current?.observer.disconnect();
			watched.current = null;
		},
		[],
	);
	return useCallback(
		(anchor: Element | null) => {
			if (watched.current?.anchor === anchor) return;
			watched.current?.observer.disconnect();
			watched.current = null;
			if (!anchor) return;
			const observer = new MutationObserver(records => {
				if (records.some(record => record.attributeName !== OWN_ATTRIBUTE)) onChange();
			});
			observer.observe(anchor, { attributes: true });
			watched.current = { anchor, observer };
		},
		[onChange],
	);
};

/** Content is `children`, which react-tooltip does not render until the tooltip first opens — so a picker built inside one costs nothing until it is shown. */
export const Tooltip = forwardRef<TooltipRefProps, TooltipProps>(
	(
		{
			id,
			anchorSelect,
			content,
			render,
			place = 'top',
			clickable,
			carriesLink,
			openOnClick,
			staysOnClick,
			hidden,
			onOpenChange,
			widthClassName,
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
		// Without hover, react-tooltip opens a hover tooltip on `touchstart`, so a swipe that starts on an anchor opens it and no
		// `mouseleave` ever closes it. There a tap opens it and a tap anywhere else closes it.
		const touch = !hasHover();
		const tapsLink = carriesLink && touch;
		// The tooltip's own link matches the anchors it opens on, but is none of them.
		const inTooltip = useCallback((element: Element | null) => !!element && !!document.getElementById(id)?.contains(element), [id]);
		useEffect(() => {
			if (!tapsLink) return;
			const selector = anchorSelect ?? `[data-tooltip-id="${id}"]`;
			const tapLink = (event: MouseEvent) => {
				const anchor = event.target instanceof Element ? event.target.closest(selector) : null;
				if (anchor instanceof HTMLAnchorElement && anchor.href && !inTooltip(anchor)) event.preventDefault();
			};
			document.addEventListener('click', tapLink, true);
			return () => document.removeEventListener('click', tapLink, true);
		}, [tapsLink, anchorSelect, id, inTooltip]);
		const focusByScript = useFocusByScript(!!carriesLink && !touch);
		// The anchor a held press opened the tooltip on, the one acting anchor a tap does not leave to its action.
		const heldSelector = `[data-tooltip-held="${CSS.escape(id)}"]`;
		const ignoresAnchor = useCallback(
			(anchor: Element | null) =>
				focusByScript() || inTooltip(anchor) || (!!tapsLink && !!anchor?.hasAttribute(ACTS_ATTRIBUTE) && !anchor.matches(heldSelector)),
			[focusByScript, inTooltip, tapsLink, heldSelector],
		);
		const tooltipRef = useRef<TooltipRefProps | null>(null);
		const setRef = useCallback(
			(value: TooltipRefProps | null) => {
				tooltipRef.current = value;
				setForwarded(ref, value);
			},
			[ref],
		);
		const releaseHeld = useCallback(() => document.querySelector(heldSelector)?.removeAttribute('data-tooltip-held'), [heldSelector]);
		const openHeld = useCallback(
			(anchor: Element) => {
				releaseHeld();
				anchor.setAttribute('data-tooltip-held', id);
				tooltipRef.current?.open({ anchorSelect: heldSelector });
			},
			[releaseHeld, id, heldSelector],
		);
		const closeHeld = useCallback(
			(target: Element) => {
				if (document.querySelector(heldSelector) && !inTooltip(target)) tooltipRef.current?.close();
			},
			[heldSelector, inTooltip],
		);
		useHoldToOpen(!!tapsLink, anchorSelect ?? `[data-tooltip-id="${id}"]`, openHeld, closeHeld);
		// react-tooltip renders again only for a new anchor or a changed data-tooltip-* attribute, and a row a virtual list
		// recycles keeps its element and changes the rest in place. A change to any attribute of the anchor makes a new
		// function here, which react-tooltip calls.
		const [anchorVersion, anchorChanged] = useReducer((count: number) => count + 1, 0);
		const watchAnchor = useAnchorWatch(anchorChanged);
		const renderFollowingAnchor = useCallback<RenderTooltip>(
			args => {
				watchAnchor(args.activeAnchor);
				return render?.(args);
			},
			// eslint-disable-next-line react-hooks/exhaustive-deps -- `anchorVersion` is the invalidation key, which makes the function new.
			[render, watchAnchor, anchorVersion],
		);
		const tooltip = (
			<ReactTooltip
				ref={setRef}
				id={id}
				anchorSelect={anchorSelect}
				render={render && renderFollowingAnchor}
				place={place === 'beside' ? 'right' : place}
				middlewares={place === 'beside' ? besidePlacement : undefined}
				clickable={clickable || tapsLink}
				disableTooltip={carriesLink ? ignoresAnchor : undefined}
				openOnClick={openOnClick || touch}
				closeEvents={openOnClick ? undefined : touch ? TAP_CLOSE : staysOnClick ? TOGGLE_CLOSE : HOVER_CLOSE}
				globalCloseEvents={GLOBAL_CLOSE}
				hidden={hidden}
				afterShow={onOpenChange && (() => onOpenChange(true))}
				afterHide={() => {
					releaseHeld();
					onOpenChange?.(false);
				}}
				delayHide={0}
				delayShow={0}
				className={clsx(
					'sim-tooltip',
					'ui-tooltip',
					maxWidthClassName,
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
