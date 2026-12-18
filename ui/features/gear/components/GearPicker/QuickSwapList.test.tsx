import type { UIEnchant } from '@generated/proto/ui';
import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@ui-kit/hooks/useActionId', () => ({ useActionId: () => ({ iconUrl: '', name: '', href: 'https://wowhead.test/spell=9', ready: true }) }));

const { QuickSwapList } = await import('./QuickSwapList');

const ENCHANT = { effectId: 4444, type: 0, name: 'Test Enchant', quality: 4, spellId: 9, itemId: 0 } as unknown as UIEnchant;

const click = (element: HTMLElement, init: MouseEventInit = {}) => {
	const event = new MouseEvent('click', { bubbles: true, cancelable: true, ...init });
	element.dispatchEvent(event);
	return event;
};

describe('QuickSwapList', () => {
	const setup = () => {
		const onItemClick = vi.fn();
		const view = render(
			<QuickSwapList
				title="Enchants"
				emptyMessage="None"
				entries={[{ item: ENCHANT, active: false }]}
				onItemClick={onItemClick}
				footerButton={{ label: 'Open', onClick: () => {} }}
			/>,
		);
		const anchor = view.container.querySelector<HTMLAnchorElement>('[data-testid="tooltip-quick-swap__anchor"]')!;
		return { anchor, onItemClick };
	};

	it('swaps on a plain click instead of following the link', () => {
		const { anchor, onItemClick } = setup();

		expect(click(anchor).defaultPrevented).toBe(true);
		expect(onItemClick).toHaveBeenCalledWith(ENCHANT);
	});

	// Linux Chromium takes cmd (meta) as no modifier at all, so leaving that click to the browser followed the link in the
	// sim's own tab.
	it.each(['ctrlKey', 'metaKey'] as const)('opens the link in a new tab on a %s click, never in this one', modifier => {
		const open = vi.spyOn(window, 'open').mockImplementation(() => null);
		const { anchor, onItemClick } = setup();

		expect(click(anchor, { [modifier]: true }).defaultPrevented).toBe(true);
		expect(open).toHaveBeenCalledExactlyOnceWith('https://wowhead.test/spell=9', '_blank', 'noopener,noreferrer');
		expect(onItemClick).not.toHaveBeenCalled();
		open.mockRestore();
	});

	it('leaves a shift click to the browser, for a new window', () => {
		const { anchor, onItemClick } = setup();

		expect(click(anchor, { shiftKey: true }).defaultPrevented).toBe(false);
		expect(onItemClick).not.toHaveBeenCalled();
	});
});
