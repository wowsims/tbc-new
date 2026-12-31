import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { besidePlacement } from './beside_placement';

const TOOLTIP = { width: 300, height: 200 };

/** Where the tooltip of a 40 by 40 anchor goes in a 1000 by 800 window: `scroll` is its offset parent's, `now` where the tooltip is. */
const place = (left: number, top: number, { floating = TOOLTIP, scroll = 0, hidden = false, now = { left: 0, top: 0 } } = {}) =>
	besidePlacement[0].fn({
		rects: { reference: { x: left, y: top + scroll }, floating },
		elements: {
			reference: {
				getBoundingClientRect: () => ({ top, left, right: left + (hidden ? 0 : 40), bottom: top + (hidden ? 0 : 40) }),
				getClientRects: () => (hidden ? [] : [{}]),
			},
			floating: { getBoundingClientRect: () => now },
		},
	});

describe('besidePlacement', () => {
	beforeEach(() => {
		vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(1000);
		vi.spyOn(document.documentElement, 'clientHeight', 'get').mockReturnValue(800);
	});
	afterEach(() => vi.restoreAllMocks());

	it('sets the tooltip on the right of the anchor with their tops level', () => {
		expect(place(100, 400)).toEqual({ x: 144, y: 400 });
	});

	it('goes left of an anchor near the right edge', () => {
		expect(place(900, 400)).toEqual({ x: 596, y: 400 });
	});

	it('slides up from the bottom of the window', () => {
		expect(place(100, 700)).toEqual({ x: 144, y: 596 });
	});

	it('goes above the anchor, or below it, where neither side has room', () => {
		const floating = { width: 900, height: 200 };
		expect(place(400, 400, { floating })).toEqual({ x: 4, y: 196 });
		expect(place(400, 50, { floating })).toEqual({ x: 4, y: 94 });
	});

	it('answers in the coordinates of a scrolled offset parent', () => {
		expect(place(100, 400, { scroll: 1000 })).toEqual({ x: 144, y: 1400 });
	});

	it('leaves the tooltip where it is once its anchor has no box, as a closed list hides its options', () => {
		expect(place(0, 0, { hidden: true, scroll: 1000, now: { left: 144, top: 400 } })).toEqual({ x: 144, y: 1400 });
	});
});
