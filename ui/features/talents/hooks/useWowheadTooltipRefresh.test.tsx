import { render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useWowheadTooltipRefresh } from './useWowheadTooltipRefresh';

const Probe = ({ token, container }: { token: unknown; container: Element }) => {
	useWowheadTooltipRefresh(token, { current: container });
	return null;
};

const withWowhead = () => {
	const triggerTooltip = vi.fn();
	(window as unknown as { WH: unknown }).WH = { Tooltips: { triggerTooltip } };
	return triggerTooltip;
};

// A picker container holding one link, which the pointer is over (or over `hovered` of it).
const hoveredAnchor = (hovered: (anchor: HTMLAnchorElement) => Element = anchor => anchor) => {
	const container = document.createElement('div');
	const anchor = document.createElement('a');
	anchor.append(document.createElement('span'));
	container.append(anchor);
	document.body.append(container);
	vi.spyOn(document, 'elementFromPoint').mockReturnValue(hovered(anchor));
	return { anchor, container };
};

const movePointer = (clientX: number, clientY: number) => document.dispatchEvent(new MouseEvent('mousemove', { clientX, clientY }));

afterEach(() => {
	delete (window as unknown as { WH?: unknown }).WH;
	document.body.innerHTML = '';
	vi.restoreAllMocks();
});

describe('useWowheadTooltipRefresh', () => {
	it('re-opens the tooltip of the link under the pointer when the token changes, so it does not go stale mid-hover', () => {
		const triggerTooltip = withWowhead();
		const { anchor, container } = hoveredAnchor();

		const { rerender } = render(<Probe token="2552-" container={container} />);
		movePointer(12, 34);

		rerender(<Probe token="2552-" container={container} />);
		expect(triggerTooltip).not.toHaveBeenCalled();

		rerender(<Probe token="2553-" container={container} />);
		expect(triggerTooltip).toHaveBeenCalledTimes(1);
		expect(triggerTooltip).toHaveBeenCalledWith(anchor);
		expect(document.elementFromPoint).toHaveBeenCalledWith(12, 34);
	});

	// The token's first value is the page loading, not a rank the pointer clicked.
	it('leaves the tooltip alone on mount', () => {
		const triggerTooltip = withWowhead();
		const { container } = hoveredAnchor();
		// Another instance tracks the pointer, so the one mounting below has a link under it.
		render(<Probe token="other" container={container} />);
		movePointer(12, 34);

		render(<Probe token="2552-" container={container} />);

		expect(triggerTooltip).not.toHaveBeenCalled();
	});

	it('finds the link when the pointer is over something inside it', () => {
		const triggerTooltip = withWowhead();
		const { anchor, container } = hoveredAnchor(anchor => anchor.firstElementChild!);

		const { rerender } = render(<Probe token="2552-" container={container} />);
		movePointer(1, 2);
		rerender(<Probe token="2553-" container={container} />);

		expect(triggerTooltip).toHaveBeenLastCalledWith(anchor);
	});

	// Any other wowhead link on the page (a gear slot, a buff icon) has a tooltip of its own the token says nothing about.
	it('leaves a link outside its container alone', () => {
		const triggerTooltip = withWowhead();
		hoveredAnchor();

		const { rerender } = render(<Probe token="2552-" container={document.createElement('div')} />);
		movePointer(1, 2);
		rerender(<Probe token="2553-" container={document.createElement('div')} />);

		expect(triggerTooltip).not.toHaveBeenCalled();
	});

	it('keeps tracking the pointer for one instance after another unmounts', () => {
		const triggerTooltip = withWowhead();
		const { anchor, container } = hoveredAnchor();
		const first = render(<Probe token="a" container={container} />);
		const second = render(<Probe token="b" container={container} />);

		first.unmount();
		movePointer(56, 78);
		second.rerender(<Probe token="c" container={container} />);

		expect(document.elementFromPoint).toHaveBeenLastCalledWith(56, 78);
		expect(triggerTooltip).toHaveBeenCalledWith(anchor);
	});

	it('does nothing when the wowhead script is absent, or loaded without the tooltip api', () => {
		const { container } = hoveredAnchor();
		const { rerender } = render(<Probe token="2552-" container={container} />);
		movePointer(1, 2);
		expect(() => rerender(<Probe token="2553-" container={container} />)).not.toThrow();

		(window as unknown as { WH: unknown }).WH = {};
		expect(() => rerender(<Probe token="2554-" container={container} />)).not.toThrow();
	});
});
