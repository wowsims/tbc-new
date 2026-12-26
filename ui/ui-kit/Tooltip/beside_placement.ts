interface PositionState {
	rects: { reference: { x: number; y: number }; floating: { width: number; height: number } };
	elements: {
		reference: {
			getBoundingClientRect: () => { top: number; right: number; bottom: number; left: number };
			getClientRects: () => { length: number };
		};
		floating: { getBoundingClientRect: () => { top: number; left: number } };
	};
}

/** Between the tooltip and its anchor, in pixels. */
const GAP = 4;
/** Between the tooltip and the edge of the window, in pixels. */
const EDGE = 4;

const clamp = (value: number, size: number, available: number) => Math.max(EDGE, Math.min(value, available - EDGE - size));

/**
 * On the anchor's right, or its left where there is no room, with their tops level. A tooltip that would run past the
 * bottom of the window slides up until it fits. In a window too narrow for either side it goes above the anchor, or below.
 * Once the anchor has no box, as an option of a list that just closed, the tooltip stays where it is while it fades out.
 */
export const besidePlacement = [
	{
		name: 'beside',
		fn: ({ rects, elements }: PositionState) => {
			const anchor = elements.reference.getBoundingClientRect();
			// Back from the window's coordinates to those of the tooltip's offset parent.
			const inParent = (left: number, top: number) => ({ x: rects.reference.x + left - anchor.left, y: rects.reference.y + top - anchor.top });
			if (!elements.reference.getClientRects().length) {
				const now = elements.floating.getBoundingClientRect();
				return inParent(now.left, now.top);
			}
			const { width, height } = rects.floating;
			const { clientWidth, clientHeight } = document.documentElement;
			const right = anchor.right + GAP;
			const fitsRight = right + width + EDGE <= clientWidth;
			const left = fitsRight ? right : anchor.left - GAP - width;
			const above = anchor.top - GAP - height;
			const top = fitsRight || left >= EDGE ? anchor.top : above >= EDGE ? above : anchor.bottom + GAP;
			return inParent(clamp(left, width, clientWidth), clamp(top, height, clientHeight));
		},
	},
];
