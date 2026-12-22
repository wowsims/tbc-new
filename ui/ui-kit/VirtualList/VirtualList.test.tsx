import { act, render, within } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { VirtualList } from './VirtualList';

const ROW_HEIGHT = 20;
const VIEWPORT = 200;
const OVERSCAN = 10;

// happy-dom reports every element as 0x0. `virtual-core`'s `getRect` reads `offsetWidth`/`offsetHeight`,
// so those are the two properties a test has to answer.
const scroller = () => {
	const element = document.createElement('div');
	Object.defineProperty(element, 'offsetHeight', { value: VIEWPORT, configurable: true });
	Object.defineProperty(element, 'offsetWidth', { value: 400, configurable: true });
	document.body.appendChild(element);
	return element;
};

const renderList = (count: number, scrollMargin = 0) => {
	const element = scroller();
	const view = render(
		<VirtualList
			count={count}
			rowHeight={ROW_HEIGHT}
			scrollMargin={scrollMargin}
			getScrollElement={() => element}
			renderRow={index => <span>row {index}</span>}
		/>,
		{ container: element },
	);
	return { ...view, element };
};

const scrollTo = async (element: HTMLElement, top: number) => {
	Object.defineProperty(element, 'scrollTop', { value: top, configurable: true });
	await act(async () => {
		element.dispatchEvent(new Event('scroll'));
	});
};

const rows = (container: HTMLElement) => within(container).queryAllByTestId('virtual-list-row');

describe('VirtualList', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('reserves the full scroll height while rendering only a window of rows', () => {
		const { container } = renderList(1000);

		const list = within(container).getByTestId('virtual-list');
		expect(list.style.height).toBe(`${1000 * ROW_HEIGHT}px`);
		// A 200px viewport over 20px rows is ten rows, plus `overscan` on each side.
		expect(rows(container).length).toBe(VIEWPORT / ROW_HEIGHT + OVERSCAN);
		expect(rows(container).map(row => Number(row.dataset.index))).toEqual([...Array(VIEWPORT / ROW_HEIGHT + OVERSCAN).keys()]);
	});

	// Rows are absolutely positioned, so a row's position among its siblings is its position in the
	// *window*, not in the list. At the top of the list the two happen to agree, so this scrolls first.
	it('stripes from the absolute index, not the sibling position', async () => {
		const { container, element } = renderList(1000);
		await scrollTo(element, 15 * ROW_HEIGHT);

		const rendered = rows(container);
		expect(rendered.length).toBeGreaterThan(1);
		expect(Number(rendered[0].dataset.index)).toBeGreaterThan(0);
		// The window no longer starts at 0, so a sibling-based stripe would make the first row 'even'.
		expect(rendered.map(row => row.dataset.stripe)).toEqual(rendered.map(row => (Number(row.dataset.index) % 2 === 0 ? 'even' : 'odd')));
		expect(rendered.some(row => row.dataset.stripe === 'odd' && rendered.indexOf(row) % 2 === 0)).toBe(true);
	});

	// A shared scroller has a sticky header above the rows, and `scrollMargin` is how the virtualiser
	// is told about it. Without subtracting it back out of the transform every row sits that far too low.
	it.each([0, 120])('offsets each row by its own start, less a scroll margin of %ipx, so the window lands where the scroller is', margin => {
		const { container } = renderList(1000, margin);

		const rendered = rows(container);
		expect(rendered.length).toBeGreaterThan(1);
		for (const row of rendered) {
			expect(row.style.transform).toBe(`translateY(${Number(row.dataset.index) * ROW_HEIGHT}px)`);
		}
	});

	it('follows a scroller its parent holds in a ref, which React attaches after the list first looks for it', async () => {
		let scrollerElement: HTMLDivElement | null = null;
		const Harness = () => {
			const ref = useRef<HTMLDivElement | null>(null);
			return (
				<div
					ref={element => {
						if (element) {
							Object.defineProperty(element, 'offsetHeight', { value: VIEWPORT, configurable: true });
							Object.defineProperty(element, 'offsetWidth', { value: 400, configurable: true });
						}
						ref.current = element;
						scrollerElement = element;
					}}>
					<VirtualList count={1000} rowHeight={ROW_HEIGHT} getScrollElement={() => ref.current} renderRow={index => <span>row {index}</span>} />
				</div>
			);
		};
		const { container } = render(<Harness />);
		await act(async () => {});

		await scrollTo(scrollerElement!, 100 * ROW_HEIGHT);
		expect(Math.min(...rows(container).map(row => Number(row.dataset.index)))).toBe(100 - OVERSCAN);
	});

	it('renders nothing but keeps its height at zero for an empty list', () => {
		const { container } = renderList(0);

		expect(within(container).getByTestId('virtual-list').style.height).toBe('0px');
		expect(rows(container)).toHaveLength(0);
	});

	// A list whose nearest scrolling ancestor is the page reports `window`. Without the window observers
	// a scroll of the page is never heard.
	describe('window mode', () => {
		const renderWindowList = (scrollMargin = 0) =>
			render(
				<VirtualList
					count={1000}
					rowHeight={ROW_HEIGHT}
					scrollMargin={scrollMargin}
					getScrollElement={() => window}
					renderRow={index => <span>row {index}</span>}
				/>,
			);

		const scrollWindowTo = async (top: number) => {
			Object.defineProperty(window, 'scrollY', { value: top, configurable: true });
			await act(async () => {
				window.dispatchEvent(new Event('scroll'));
			});
		};

		it('measures the viewport off window.innerHeight', () => {
			const { container } = renderWindowList();

			// `window.innerHeight` is real, so window mode needs no stub.
			expect(rows(container).length).toBe(Math.ceil(window.innerHeight / ROW_HEIGHT) + OVERSCAN);
			expect(Number(rows(container)[0].dataset.index)).toBe(0);
		});

		it('follows window.scrollY', async () => {
			const { container } = renderWindowList();
			await scrollWindowTo(40 * ROW_HEIGHT);

			expect(Number(rows(container)[0].dataset.index)).toBe(40 - OVERSCAN);
		});

		// The list starts partway down the document, so its own offset comes off the window position
		// it reacts to, and off the transform it writes.
		it('takes the list offset out of the window position with scrollMargin', async () => {
			const margin = 30 * ROW_HEIGHT;
			const { container } = renderWindowList(margin);
			await scrollWindowTo(50 * ROW_HEIGHT);

			expect(Number(rows(container)[0].dataset.index)).toBe(50 - 30 - OVERSCAN);
			for (const row of rows(container)) {
				expect(row.style.transform).toBe(`translateY(${Number(row.dataset.index) * ROW_HEIGHT}px)`);
			}
		});
	});

	// The virtualiser reads `offsetHeight` on a row's first render and then trusts its ResizeObserver, which happy-dom
	// answers with 0 for every box, so the observer is stubbed out and the first measurement stands.
	it('lays measured rows out at the heights they render at', () => {
		vi.stubGlobal(
			'ResizeObserver',
			class {
				observe() {}
				unobserve() {}
				disconnect() {}
			},
		);
		const tall = (row: Element) => (Number((row as HTMLElement).dataset.index) % 2 === 0 ? 2 * ROW_HEIGHT : ROW_HEIGHT);
		vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
			return this.dataset.testid === 'virtual-list-row' ? tall(this) : 0;
		});
		const element = scroller();
		const { container } = render(
			<VirtualList measured count={4} rowHeight={ROW_HEIGHT} getScrollElement={() => element} renderRow={index => <span>row {index}</span>} />,
			{ container: element },
		);

		const rendered = rows(container);
		expect(rendered.every(row => row.style.height === '')).toBe(true);
		expect(rendered.map(row => row.style.transform)).toEqual(['translateY(0px)', 'translateY(40px)', 'translateY(60px)', 'translateY(100px)']);
		expect(within(container).getByTestId('virtual-list').style.height).toBe('120px');
	});

	// happy-dom measures every row at 0, as a browser does a row inside a hidden panel.
	it('keeps the estimate for a measured row that measures 0, as one in a hidden panel does', () => {
		const element = scroller();
		const { container } = render(
			<VirtualList measured count={2000} rowHeight={ROW_HEIGHT} getScrollElement={() => element} renderRow={index => <span>row {index}</span>} />,
			{ container: element },
		);

		expect(rows(container).length).toBeLessThan(50);
		expect(within(container).getByTestId('virtual-list').style.height).toBe(`${2000 * ROW_HEIGHT}px`);
	});
});
