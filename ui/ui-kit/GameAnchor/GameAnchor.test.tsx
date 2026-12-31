import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { GameAnchor } from './GameAnchor';

const HREF = 'https://www.wowhead.com/item=19019';

const click = (element: HTMLElement, init: MouseEventInit = {}) => {
	const event = new MouseEvent('click', { bubbles: true, cancelable: true, ...init });
	element.dispatchEvent(event);
	return event;
};

describe('GameAnchor', () => {
	it('links out with the external rel and passes its dataset through', () => {
		render(<GameAnchor href={HREF} rel="nofollow" testId="anchor" data-item-tooltip="19019" />);
		const anchor = screen.getByTestId('anchor');

		expect(anchor.tagName).toBe('A');
		expect(anchor.getAttribute('href')).toBe(HREF);
		expect(anchor.getAttribute('rel')).toBe('nofollow noopener noreferrer');
		expect(anchor.dataset.itemTooltip).toBe('19019');
		expect(anchor.hasAttribute('role')).toBe(false);
	});

	it('writes no href or rel without a link', () => {
		render(<GameAnchor href="" testId="anchor" />);
		const anchor = screen.getByTestId('anchor');

		expect(anchor.hasAttribute('href')).toBe(false);
		expect(anchor.hasAttribute('rel')).toBe(false);
	});

	it('follows its link when nothing activates it', () => {
		const onClick = vi.fn();
		render(<GameAnchor href={HREF} testId="anchor" onClick={onClick} />);

		expect(click(screen.getByTestId('anchor')).defaultPrevented).toBe(false);
		expect(onClick).toHaveBeenCalledOnce();
	});

	it('cancels the navigation of a click and acts on it, then hands the click on', () => {
		const calls: Array<string | EventTarget> = [];
		render(
			<GameAnchor href={HREF} testId="anchor" onActivate={event => calls.push('activate', event.currentTarget)} onClick={() => calls.push('click')} />,
		);
		const anchor = screen.getByTestId('anchor');

		expect(click(anchor).defaultPrevented).toBe(true);
		expect(calls).toEqual(['activate', anchor, 'click']);
	});

	it.each(['ctrlKey', 'metaKey', 'shiftKey'] as const)('leaves a %s click on a link that acts to the browser, for a new tab or window', modifier => {
		const onActivate = vi.fn();
		const onClick = vi.fn();
		render(<GameAnchor href={HREF} testId="anchor" onActivate={onActivate} onClick={onClick} />);

		expect(click(screen.getByTestId('anchor'), { [modifier]: true }).defaultPrevented).toBe(false);
		expect(onActivate).not.toHaveBeenCalled();
		expect(onClick).not.toHaveBeenCalled();
	});

	it('still acts on a modified click without a link to open', () => {
		const onActivate = vi.fn();
		render(<GameAnchor testId="anchor" onActivate={onActivate} />);

		expect(click(screen.getByTestId('anchor'), { ctrlKey: true }).defaultPrevented).toBe(true);
		expect(onActivate).toHaveBeenCalledOnce();
	});

	it('is a focusable button only when it acts without a link', () => {
		const { rerender } = render(<GameAnchor testId="anchor" onActivate={() => {}} />);
		expect(screen.getByTestId('anchor').getAttribute('role')).toBe('button');
		expect(screen.getByTestId('anchor').getAttribute('tabindex')).toBe('0');

		rerender(<GameAnchor href={HREF} testId="anchor" onActivate={() => {}} />);
		expect(screen.getByTestId('anchor').hasAttribute('role')).toBe(false);
		expect(screen.getByTestId('anchor').hasAttribute('tabindex')).toBe(false);

		rerender(<GameAnchor testId="anchor" />);
		expect(screen.getByTestId('anchor').hasAttribute('role')).toBe(false);
		expect(screen.getByTestId('anchor').hasAttribute('tabindex')).toBe(false);
	});

	it('activates a button on Enter as the key goes down, and on Space as it comes up', () => {
		const onActivate = vi.fn();
		const onKeyDown = vi.fn();
		const onKeyUp = vi.fn();
		render(<GameAnchor testId="anchor" onActivate={onActivate} onKeyDown={onKeyDown} onKeyUp={onKeyUp} />);
		const anchor = screen.getByTestId('anchor');

		expect(fireEvent.keyDown(anchor, { key: 'Enter' })).toBe(false);
		expect(onActivate).toHaveBeenCalledTimes(1);

		expect(fireEvent.keyDown(anchor, { key: ' ' })).toBe(false);
		expect(onActivate).toHaveBeenCalledTimes(1);
		expect(fireEvent.keyUp(anchor, { key: ' ' })).toBe(false);
		expect(onActivate).toHaveBeenCalledTimes(2);

		expect(onKeyDown).toHaveBeenCalledTimes(2);
		expect(onKeyUp).toHaveBeenCalledTimes(1);
	});

	it('leaves the keys of a link that only navigates to the browser', () => {
		const onKeyDown = vi.fn();
		render(<GameAnchor href={HREF} testId="anchor" onKeyDown={onKeyDown} />);
		const anchor = screen.getByTestId('anchor');

		expect(fireEvent.keyDown(anchor, { key: ' ' })).toBe(true);
		expect(fireEvent.keyDown(anchor, { key: 'Enter' })).toBe(true);
		expect(onKeyDown).toHaveBeenCalledTimes(2);
	});

	it('activates a link that acts on Space as it comes up, and leaves Enter to the link', () => {
		const onActivate = vi.fn();
		render(<GameAnchor href={HREF} testId="anchor" onActivate={onActivate} />);
		const anchor = screen.getByTestId('anchor');

		expect(fireEvent.keyDown(anchor, { key: ' ' })).toBe(false);
		expect(onActivate).not.toHaveBeenCalled();
		fireEvent.keyUp(anchor, { key: ' ' });
		expect(onActivate).toHaveBeenCalledTimes(1);

		expect(fireEvent.keyDown(anchor, { key: 'Enter' })).toBe(true);
		expect(onActivate).toHaveBeenCalledTimes(1);
	});

	it('cancels the click and stops there with navigate={false}, no role or tab index', () => {
		const onClick = vi.fn();
		render(<GameAnchor href={HREF} testId="anchor" navigate={false} onClick={onClick} />);
		const anchor = screen.getByTestId('anchor');

		expect(click(anchor).defaultPrevented).toBe(true);
		expect(onClick).toHaveBeenCalledOnce();
		expect(anchor.hasAttribute('role')).toBe(false);
		expect(anchor.hasAttribute('tabindex')).toBe(false);
	});

	it('cancels a modified click too with navigate={false}, so a talent never opens a tab', () => {
		const onClick = vi.fn();
		render(<GameAnchor href={HREF} testId="anchor" navigate={false} onClick={onClick} />);

		expect(click(screen.getByTestId('anchor'), { ctrlKey: true }).defaultPrevented).toBe(true);
		expect(onClick).toHaveBeenCalledOnce();
	});

	it('lets onActivate win on role when navigate={false} and onActivate are both given', () => {
		const onActivate = vi.fn();
		render(<GameAnchor testId="anchor" navigate={false} onActivate={onActivate} />);
		const anchor = screen.getByTestId('anchor');

		expect(anchor.getAttribute('role')).toBe('button');
		expect(anchor.getAttribute('tabindex')).toBe('0');
		expect(click(anchor).defaultPrevented).toBe(true);
		expect(onActivate).toHaveBeenCalledOnce();
	});

	it('is aria-disabled and out of the tab order, and never activates, while still cancelling the click', () => {
		const onActivate = vi.fn();
		render(<GameAnchor testId="anchor" disabled onActivate={onActivate} />);
		const anchor = screen.getByTestId('anchor');

		expect(anchor.getAttribute('aria-disabled')).toBe('true');
		expect(anchor.getAttribute('role')).toBe('button');
		expect(anchor.getAttribute('tabindex')).toBe('-1');
		expect(click(anchor).defaultPrevented).toBe(true);
		expect(onActivate).not.toHaveBeenCalled();

		fireEvent.keyDown(anchor, { key: 'Enter' });
		expect(onActivate).not.toHaveBeenCalled();
	});

	it('drops a linked acting anchor out of the tab order too, since it would otherwise be natively focusable', () => {
		const onActivate = vi.fn();
		render(<GameAnchor href={HREF} testId="anchor" disabled onActivate={onActivate} />);
		const anchor = screen.getByTestId('anchor');

		expect(anchor.getAttribute('aria-disabled')).toBe('true');
		expect(anchor.hasAttribute('role')).toBe(false);
		expect(anchor.getAttribute('tabindex')).toBe('-1');
		expect(click(anchor).defaultPrevented).toBe(true);
		expect(onActivate).not.toHaveBeenCalled();
	});
});
