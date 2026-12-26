import { useEffect } from 'react';

/**
 * Marks an anchor whose tap runs an action of its own, such as a gear slot's icon opening the gear picker or a buff's
 * icon turning it on.
 */
export const ACTS_ATTRIBUTE = 'data-acts';

// How long a press stays still before it opens the tooltip, and how far it may drift.
const HOLD_MS = 450;
const SLOP_PX = 10;

/**
 * Without hover, opens the tooltip of an anchor that acts on a press held still, as a tap there runs the action. The
 * click that ends the held press is swallowed, so the action does not run as well, and the phone's own long-press menu
 * stays shut. Any later press outside the tooltip calls `close` first, so an action never opens under it.
 */
export const useHoldToOpen = (enabled: boolean, selector: string, open: (anchor: Element) => void, close: (target: Element) => void) => {
	useEffect(() => {
		if (!enabled) return;
		let timer: ReturnType<typeof setTimeout> | undefined;
		let start = { x: 0, y: 0 };
		// Set once a press opened the tooltip, until the next press: the click that ends it, if one comes, is the press's own.
		let swallow: Element | null = null;
		const cancel = () => {
			clearTimeout(timer);
			timer = undefined;
		};
		const onPointerDown = (event: PointerEvent) => {
			cancel();
			swallow = null;
			if (event.pointerType === 'mouse' || !(event.target instanceof Element)) return;
			close(event.target);
			const anchor = event.target.closest(selector);
			if (!anchor?.hasAttribute(ACTS_ATTRIBUTE)) return;
			start = { x: event.clientX, y: event.clientY };
			timer = setTimeout(() => {
				timer = undefined;
				swallow = anchor;
				open(anchor);
			}, HOLD_MS);
		};
		const onPointerMove = (event: PointerEvent) => {
			if (timer && Math.hypot(event.clientX - start.x, event.clientY - start.y) > SLOP_PX) cancel();
		};
		const onClick = (event: MouseEvent) => {
			if (!swallow || !(event.target instanceof Node) || !swallow.contains(event.target)) return;
			swallow = null;
			event.preventDefault();
			event.stopPropagation();
		};
		const onContextMenu = (event: Event) => {
			if (timer || swallow) event.preventDefault();
		};
		// On the window, so the swallowed click reaches no handler on the document, React's and react-tooltip's included.
		window.addEventListener('pointerdown', onPointerDown, true);
		window.addEventListener('pointermove', onPointerMove, true);
		window.addEventListener('pointerup', cancel, true);
		window.addEventListener('pointercancel', cancel, true);
		window.addEventListener('click', onClick, true);
		window.addEventListener('contextmenu', onContextMenu, true);
		return () => {
			cancel();
			window.removeEventListener('pointerdown', onPointerDown, true);
			window.removeEventListener('pointermove', onPointerMove, true);
			window.removeEventListener('pointerup', cancel, true);
			window.removeEventListener('pointercancel', cancel, true);
			window.removeEventListener('click', onClick, true);
			window.removeEventListener('contextmenu', onContextMenu, true);
		};
	}, [enabled, selector, open, close]);
};
