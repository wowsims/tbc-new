import { act, fireEvent, render, screen } from '@testing-library/react';
import type { ResolvedIcon } from '@ui-kit/Field/types';
import { describe, expect, it, vi } from 'vitest';

import { IconMenu } from './IconMenu';
import { IconSwatch } from './IconSwatch';

const kings: ResolvedIcon = { iconUrl: 'kings.jpg', name: 'Kings', href: 'https://www.wowhead.com/spell=20217' };

describe('IconSwatch', () => {
	it('carries the wowhead opt-outs, on its badges as well', () => {
		render(<IconSwatch icon={kings} href={kings.href} badges={<IconSwatch icon={kings} href={kings.href} />} />);
		const anchors = Array.from(document.querySelectorAll('a'));
		expect(anchors).toHaveLength(2);
		for (const anchor of anchors) {
			expect(anchor.getAttribute('data-whtticon')).toBe('false');
			expect(anchor.getAttribute('data-disable-wowhead-touch-tooltip')).toBe('true');
		}
	});
});

describe('IconMenu', () => {
	const mount = (onOpenChange = vi.fn(), href?: string) => {
		render(
			<IconMenu
				side="bottom"
				onOpenChange={onOpenChange}
				trigger={{ icon: kings, href, testId: 'trigger' }}
				positionerProps={{ 'data-testid': 'positioner' }}
				popupProps={{ 'data-testid': 'popup' }}>
				<li data-testid="entry" />
			</IconMenu>,
		);
		return { onOpenChange, trigger: screen.getByTestId('trigger') };
	};

	it('opens on a click of a linked swatch without following the link, and closes on the next', async () => {
		const { trigger, onOpenChange } = mount(vi.fn(), kings.href);
		expect(trigger.getAttribute('href')).toBe(kings.href);

		const first = new MouseEvent('click', { bubbles: true, cancelable: true });
		act(() => {
			trigger.dispatchEvent(first);
		});
		expect(first.defaultPrevented).toBe(true);
		expect(onOpenChange.mock.calls.map(([open]) => open)).toEqual([true]);
		expect(screen.getByTestId('entry')).toBeTruthy();

		const second = new MouseEvent('click', { bubbles: true, cancelable: true });
		act(() => {
			trigger.dispatchEvent(second);
		});
		expect(second.defaultPrevented).toBe(true);
		expect(onOpenChange.mock.calls.map(([open]) => open)).toEqual([true, false]);

		await act(async () => {});
		expect(screen.queryByTestId('entry')).toBeNull();
	});

	it('opens once on Enter and once on Space from an unlinked swatch, never twice', () => {
		const { trigger, onOpenChange } = mount();
		const press = (key: string) => {
			act(() => {
				fireEvent.keyDown(trigger, { key });
			});
			act(() => {
				fireEvent.keyUp(trigger, { key });
			});
		};

		press('Enter');
		expect(onOpenChange.mock.calls.map(([open]) => open)).toEqual([true]);

		press(' ');
		expect(onOpenChange.mock.calls.map(([open]) => open)).toEqual([true, false]);
	});
});
