import { SimHostProvider } from '@sim/context/SimHostContext';
import { fakeHost } from '@testing/sim/fake_host';
import { mockSubscriptions } from '@testing/sim/subscriptions';
import { castItem, castRow, rotationModel } from '@testing/timeline_rotation';
import { act, fireEvent, render } from '@testing-library/react';
import { PortalContainerContext } from '@ui-kit/hooks/usePortalContainer';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DrStickySlotContext } from '../../DetailedResults/context/DrStickySlotContext';
import { RotationTrack } from './RotationTrack';

vi.mock('@sim/state/subscriptions', async () => mockSubscriptions());

// The row icon runs `useActionId`; letting it run here would put an icon fetch behind every row.
vi.mock('./RotationRowIcon', () => ({ RotationRowIcon: () => <a data-testid="rotation-row-icon" /> }));

const host = fakeHost({
	sim: { getShowDamageMetrics: () => true, getShowThreatMetrics: () => true, getShowHealingMetrics: () => true } as never,
});

let frames: Map<number, FrameRequestCallback>;
let nextHandle = 0;

beforeEach(() => {
	frames = new Map();
	nextHandle = 0;
	vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
		frames.set(++nextHandle, callback);
		return nextHandle;
	});
	vi.stubGlobal('cancelAnimationFrame', (handle: number) => frames.delete(handle));
	for (const name of ['ResizeObserver', 'IntersectionObserver']) {
		vi.stubGlobal(
			name,
			class {
				observe() {}
				unobserve() {}
				disconnect() {}
				takeRecords() {
					return [];
				}
			},
		);
	}
});

const MODEL = rotationModel([castRow('cast:a', 'Alpha', [castItem(0, 1), castItem(4, 5), castItem(25, 26)]), castRow('cast:b', 'Beta', [castItem(2, 3)])]);

/** Delivers frames the way a browser would — a cancelled one never arrives — until nothing asks for another. */
const settle = async () => {
	for (let generation = 0; frames.size; generation++) {
		if (generation === 8) throw new Error('the rotation view never stopped scheduling frames');
		const due = [...frames.values()];
		frames.clear();
		await act(async () => due.forEach(callback => callback(generation)));
	}
};

const Wrapper = ({ children }: { children: ReactNode }) => {
	const [slot, setSlot] = useState<HTMLDivElement | null>(null);
	const [portal, setPortal] = useState<HTMLDivElement | null>(null);
	return (
		<SimHostProvider host={host}>
			<div data-testid="dr-sticky-slot" ref={setSlot} />
			<PortalContainerContext value={portal}>
				<DrStickySlotContext.Provider value={slot}>{children}</DrStickySlotContext.Provider>
			</PortalContainerContext>
			<div data-testid="test-portal" ref={setPortal} />
		</SimHostProvider>
	);
};

const mount = async (model = MODEL) => {
	const view = render(
		<Wrapper>
			<RotationTrack model={model} active />
		</Wrapper>,
	);
	const scroller = view.container.querySelector<HTMLElement>('[data-testid="rotation-scroller"]')!;
	// happy-dom reports every element as 0x0, and a zero-width scroller is a frame the window
	// declines to measure.
	Object.defineProperty(scroller, 'clientWidth', { value: 800, configurable: true });
	await settle();
	fireEvent.scroll(scroller);
	await settle();
	return { ...view, scroller };
};

const rowKeys = (container: HTMLElement) => [...container.querySelectorAll('[data-testid="rotation-row"]')].map(row => row.getAttribute('data-row-key'));

describe('RotationTrack', () => {
	it('mounts the ordered rows between the two spacers, and only the items inside the track window', async () => {
		const { container } = await mount();
		expect(rowKeys(container)).toEqual(['header:player', 'cast:a', 'cast:b']);
		expect(container.querySelectorAll('[data-testid="rotation-content"] > [data-testid="rotation-vspacer"]')).toHaveLength(2);
		// 800px wide at the default 100 pps, padded 600 each way, is -6s..14s: the 25s cast is out.
		expect(container.querySelector('[data-row-key="cast:a"]')!.querySelectorAll('[data-testid="rotation-item-cast"]')).toHaveLength(2);
	});

	it('mounts only the rows near the scrollport, and keeps the content its full height through a toggle so the page cannot clamp the scroll', async () => {
		const tall = rotationModel(Array.from({ length: 60 }, (_, index) => castRow(`cast:${index}`, `Row ${index}`, [])));
		const { container } = await mount(tall);
		// 61 rows of 32px against a 768px viewport padded by 200: rows 0..30, and 30 × 32px below.
		expect(rowKeys(container)).toHaveLength(31);
		expect(rowKeys(container).at(-1)).toBe('cast:29');
		const spacers = () => [...container.querySelectorAll<HTMLElement>('[data-testid="rotation-content"] > [data-testid="rotation-vspacer"]')];
		expect(spacers()[0].style.getPropertyValue('--vspacer-h')).toBe('0');
		expect(spacers()[1].style.getPropertyValue('--vspacer-h')).toBe('960');

		const height = () => {
			const spacing = spacers().reduce((total, spacer) => total + Number(spacer.style.getPropertyValue('--vspacer-h')), 0);
			return spacing + container.querySelectorAll('[data-testid="rotation-row"]').length * 32;
		};
		expect(height()).toBe(61 * 32);

		// Read in the render the click causes, not after the next frame: emptying the container even
		// for one paint lets the browser clamp scrollTop and jump the view.
		fireEvent.click(container.querySelector('[data-row-key="cast:20"] [data-testid="rotation-row-hide"]')!);
		expect(container.querySelectorAll('[data-testid="rotation-row"]').length).toBeGreaterThan(0);
		expect(height()).toBe(60 * 32);
	});

	it('mounts a window of a 5 minute fight, not every row and every cast', async () => {
		const casts = Array.from({ length: 200 }, (_, index) => castItem(index * 1.5, index * 1.5 + 1));
		const fight = rotationModel(
			Array.from({ length: 80 }, (_, index) => castRow(`cast:${index}`, `Row ${index}`, casts)),
			300,
		);
		const { container } = await mount(fight);

		const rows = container.querySelectorAll('[data-testid="rotation-row"]');
		expect(rows.length).toBeGreaterThan(20);
		expect(rows.length).toBeLessThan(40);
		// -6s..14s at the default zoom holds the casts that start from 0s to 13.5s.
		expect(container.querySelectorAll('[data-row-key="cast:0"] [data-testid="rotation-item-cast"]')).toHaveLength(10);
		expect(container.querySelectorAll('[data-testid="rotation-item-cast"]').length).toBeLessThan(400);
	});

	it('takes each row out of the order as its eye toggle is clicked, drops the emptied section, and brings them all back from the floating bar', async () => {
		const { container } = await mount();

		fireEvent.click(container.querySelector('[data-row-key="cast:a"] [data-testid="rotation-row-hide"]')!);
		await settle();
		expect(rowKeys(container)).toEqual(['header:player', 'cast:b']);

		fireEvent.click(container.querySelector('[data-row-key="cast:b"] [data-testid="rotation-row-hide"]')!);
		await settle();
		expect(rowKeys(container)).toEqual([]);

		fireEvent.click(container.querySelector('[data-testid="rotation-floating-action-bar-show-all"]')!);
		await settle();
		expect(rowKeys(container)).toEqual(['header:player', 'cast:a', 'cast:b']);
	});

	it('opens one tooltip for the hovered item in the page’s portal, over the sidebar, and closes it when the pointer leaves the track', async () => {
		const { container, getByTestId } = await mount();
		const item = container.querySelector('[data-row-key="cast:a"] [data-testid="rotation-item-cast"]')!;
		fireEvent.mouseOver(item);
		await settle();
		expect(getByTestId('test-portal').textContent).toContain('results_tab.details.timeline.cast_tooltip.window');

		fireEvent.mouseOver(container.querySelector('[data-testid="rotation-content"]')!);
		await settle();
		expect(getByTestId('test-portal').querySelector('[data-testid="timeline-hover-tooltip"]')).toBeNull();
	});

	it('gives the portalled ruler row the pane timeline variables, and keeps its zoom in step', async () => {
		const { container } = await mount();
		const pane = container.querySelector<HTMLElement>('[data-testid="rotation-pane"]')!;
		const rulerRow = container.querySelector<HTMLElement>('[data-testid="rotation-ruler-track"]')!.parentElement!.parentElement!;
		expect(pane.contains(rulerRow)).toBe(false);
		expect(rulerRow.style.getPropertyValue('--duration')).toBe(pane.style.getPropertyValue('--duration'));
		expect(rulerRow.style.getPropertyValue('--label-w')).toBe(pane.style.getPropertyValue('--label-w'));

		fireEvent.click(container.querySelectorAll('[data-testid="rotation-zoom-button"]')[1]);
		await settle();

		expect(pane.style.getPropertyValue('--pps')).not.toBe('100px');
		expect(rulerRow.style.getPropertyValue('--pps')).toBe(pane.style.getPropertyValue('--pps'));
	});

	it('renders nothing but its own wrapper without a model', async () => {
		const { container } = await mount(null as never);
		expect(rowKeys(container)).toEqual([]);
		expect(container.querySelector('[data-testid="rotation-ruler-track"]')).not.toBeNull();
	});
});
