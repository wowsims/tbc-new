import { useVirtualizer } from '@tanstack/react-virtual';
import { type RefObject, useCallback, useLayoutEffect, useState } from 'react';

const ESTIMATED_ROW_HEIGHT = 43;

const OVERSCAN = 10;

const IS_FIREFOX = typeof navigator !== 'undefined' && navigator.userAgent.includes('Firefox');

const SCROLL_BOX = '[data-testid="sim-ui"]';
const PANE = '[data-testid="tab-pane"]';

const scrollBoxOf = (tbody: HTMLElement | null) => tbody?.closest<HTMLElement>(SCROLL_BOX) ?? null;

export interface VirtualRows {
	indexes: readonly number[];
	paddingTop: number;
	paddingBottom: number;
	measureRow: (row: HTMLTableRowElement | null) => void;
}

export const useVirtualRows = (keys: readonly string[], tbodyRef: RefObject<HTMLTableSectionElement | null>): VirtualRows => {
	const [scrollMargin, setScrollMargin] = useState(0);

	const measureMargin = useCallback(() => {
		const tbody = tbodyRef.current;
		const scrollBox = scrollBoxOf(tbody);
		if (!tbody || !scrollBox || tbody.offsetParent === null) return;
		const next = tbody.getBoundingClientRect().top - scrollBox.getBoundingClientRect().top + scrollBox.scrollTop;
		setScrollMargin(current => (Math.abs(current - next) < 1 ? current : next));
	}, [tbodyRef]);

	useLayoutEffect(measureMargin);

	useLayoutEffect(() => {
		const tbody = tbodyRef.current;
		const scrollBox = scrollBoxOf(tbody);
		if (!tbody || !scrollBox) return;
		const observer = new ResizeObserver(measureMargin);
		for (const watched of [scrollBox.firstElementChild, tbody.closest(PANE)]) {
			if (watched) observer.observe(watched);
		}
		return () => observer.disconnect();
	}, [tbodyRef, measureMargin]);

	const getItemKey = useCallback((index: number) => keys[index] ?? index, [keys]);

	const virtualizer = useVirtualizer({
		count: keys.length,
		getScrollElement: () => scrollBoxOf(tbodyRef.current),
		getItemKey,
		estimateSize: () => ESTIMATED_ROW_HEIGHT,
		overscan: OVERSCAN,
		scrollMargin,
		measureElement: IS_FIREFOX ? undefined : row => row.getBoundingClientRect().height,
		initialRect: { width: 0, height: 900 },
		useFlushSync: false,
	});

	const items = virtualizer.getVirtualItems();
	const first = items[0];
	const last = items.at(-1);
	return {
		indexes: items.map(item => item.index),
		paddingTop: first ? first.start - scrollMargin : 0,
		paddingBottom: last ? virtualizer.getTotalSize() - (last.end - scrollMargin) : 0,
		measureRow: virtualizer.measureElement,
	};
};
