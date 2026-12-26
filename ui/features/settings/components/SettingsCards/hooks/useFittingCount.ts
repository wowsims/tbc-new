import { type RefObject, useLayoutEffect, useState } from 'react';

// How many children as wide as the first one a row holds, or all of them while the row is not laid out.
const fittingCount = (row: HTMLElement): number => {
	const gap = parseFloat(getComputedStyle(row).columnGap) || 0;
	const size = (row.firstElementChild as HTMLElement).offsetWidth;
	return size ? Math.floor((row.clientWidth + gap) / (size + gap)) : Infinity;
};

export const useFittingCount = (rowRef: RefObject<HTMLElement | null>): number => {
	const [count, setCount] = useState(Infinity);
	useLayoutEffect(() => {
		const row = rowRef.current!;
		const measure = () => setCount(fittingCount(row));
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(row);
		return () => observer.disconnect();
	}, [rowRef]);
	return count;
};
