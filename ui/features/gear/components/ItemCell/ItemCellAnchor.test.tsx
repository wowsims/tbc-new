import { fireEvent, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ItemCellAnchor } from './ItemCellAnchor';

const anchor = (container: HTMLElement) => container.querySelector('a')!;

const click = (element: HTMLElement, init: MouseEventInit = {}) => {
	const event = new MouseEvent('click', { bubbles: true, cancelable: true, ...init });
	element.dispatchEvent(event);
	return event;
};

describe('ItemCellAnchor', () => {
	// An `<a href>` is a link: Enter activates it, Space scrolls the page, and it still offers
	// middle-click and "open in new tab". `role="button"` promised a Space activation that never
	// worked, so it is dropped rather than faked.
	it('drops role=button when it has an href, whatever the caller passed', () => {
		const { container } = render(
			<ItemCellAnchor href="https://wowhead.test/item=1" role="button" onActivate={() => {}}>
				Item
			</ItemCellAnchor>,
		);

		expect(anchor(container).getAttribute('role')).toBeNull();
		expect(anchor(container).getAttribute('href')).toBe('https://wowhead.test/item=1');
	});

	// The hrefless anchor is the one that really behaves as a button: it takes focus and wires its
	// own keys, so the role describes it accurately.
	it('keeps role=button on an anchor with no href, and activates on Space', () => {
		const onActivate = vi.fn();
		const { container } = render(
			<ItemCellAnchor role="button" onActivate={onActivate}>
				Empty
			</ItemCellAnchor>,
		);

		expect(anchor(container).getAttribute('role')).toBe('button');
		expect(anchor(container).tabIndex).toBe(0);

		fireEvent.keyDown(anchor(container), { key: ' ' });
		expect(onActivate).toHaveBeenCalledTimes(1);
	});

	it('cancels a plain click on a link and acts instead', () => {
		const onActivate = vi.fn();
		const { container } = render(<ItemCellAnchor href="https://wowhead.test/item=1" onActivate={onActivate} />);

		expect(click(anchor(container)).defaultPrevented).toBe(true);
		expect(onActivate).toHaveBeenCalledOnce();
	});

	// Linux Chromium takes cmd (meta) as no modifier at all, so leaving that click to the browser followed the link in the
	// sim's own tab.
	it.each(['ctrlKey', 'metaKey'] as const)('opens the link in a new tab on a %s click, never in this one', modifier => {
		const open = vi.spyOn(window, 'open').mockImplementation(() => null);
		const onActivate = vi.fn();
		const { container } = render(<ItemCellAnchor href="https://wowhead.test/item=1" onActivate={onActivate} />);

		expect(click(anchor(container), { [modifier]: true }).defaultPrevented).toBe(true);
		expect(open).toHaveBeenCalledExactlyOnceWith('https://wowhead.test/item=1', '_blank', 'noopener,noreferrer');
		expect(onActivate).not.toHaveBeenCalled();
		open.mockRestore();
	});

	it('leaves a shift click on a link to the browser, for a new window', () => {
		const onActivate = vi.fn();
		const { container } = render(<ItemCellAnchor href="https://wowhead.test/item=1" onActivate={onActivate} />);

		expect(click(anchor(container), { shiftKey: true }).defaultPrevented).toBe(false);
		expect(onActivate).not.toHaveBeenCalled();
	});

	it('still acts on a modified click without a link to open', () => {
		const onActivate = vi.fn();
		const { container } = render(<ItemCellAnchor onActivate={onActivate} />);

		expect(click(anchor(container), { ctrlKey: true }).defaultPrevented).toBe(true);
		expect(onActivate).toHaveBeenCalledOnce();
	});
});
