import type { RefObject } from 'react';
import { useEffect, useRef } from 'react';

type WowheadTooltips = { triggerTooltip?: (element: Element) => void };

const wowheadTooltips = (): WowheadTooltips | undefined => (window as { WH?: { Tooltips?: WowheadTooltips } }).WH?.Tooltips;

let pointer: { x: number; y: number } | undefined;
// One document listener for every mounted instance, so the first to unmount does not stop it for the rest.
let pointerTrackers = 0;

const trackPointer = (event: MouseEvent) => {
	pointer = { x: event.clientX, y: event.clientY };
};

// From the last mousemove rather than `a:hover`, which a synthetic mouse never sets.
const linkUnderPointer = (): Element | null => {
	if (!pointer) return null;
	return document.elementFromPoint(pointer.x, pointer.y)?.closest('a') ?? null;
};

/**
 * Re-opens the wowhead tooltip of the link under the pointer inside `containerRef` whenever `token` changes, but not on
 * mount. tooltips.js reads a link's href on mouseover, but a tooltip already showing stays as it was while the pointer
 * rests on its link, so a talent clicked to its next rank kept the old rank's tooltip until the pointer left and came
 * back.
 */
export const useWowheadTooltipRefresh = (token: unknown, containerRef: RefObject<Element | null>) => {
	useEffect(() => {
		if (pointerTrackers++ === 0) document.addEventListener('mousemove', trackPointer, { passive: true });
		return () => {
			if (--pointerTrackers === 0) document.removeEventListener('mousemove', trackPointer);
		};
	}, []);

	// Against the last token rather than a mounted flag, which StrictMode's second effect run would get past.
	const previousToken = useRef(token);
	useEffect(() => {
		if (Object.is(previousToken.current, token)) return;
		previousToken.current = token;
		const triggerTooltip = wowheadTooltips()?.triggerTooltip;
		if (!triggerTooltip) return;
		const link = linkUnderPointer();
		if (link && containerRef.current?.contains(link)) triggerTooltip(link);
	}, [token, containerRef]);
};
