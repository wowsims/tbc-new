import { fireEvent, render, screen } from '@testing-library/react';
import { Button } from '@ui-kit/Button';
import { PortalContainerContext } from '@ui-kit/hooks/usePortalContainer';
import { describe, expect, it, vi } from 'vitest';

import type { PopoverProps } from './Popover';
import { Popover } from './Popover';

const renderPopover = (props: Partial<PopoverProps> = {}) =>
	render(
		<Popover trigger="Settings" {...props}>
			<button type="button">Reset</button>
		</Popover>,
	);

const openPopover = (props: Partial<PopoverProps> = {}, triggerName = 'Settings') => {
	const result = renderPopover(props);
	const trigger = screen.getByRole('button', { name: triggerName });
	// A real press focuses the button it lands on. `fireEvent.click` does not.
	trigger.focus();
	fireEvent.click(trigger);
	return { ...result, trigger };
};

describe('Popover', () => {
	it('portals into the container from context when it is given none', () => {
		const host = document.createElement('div');
		document.body.appendChild(host);

		render(
			<PortalContainerContext value={host}>
				<Popover trigger="Settings">
					<button type="button">Reset</button>
				</Popover>
			</PortalContainerContext>,
		);
		fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
		expect(host.contains(screen.getByRole('dialog'))).toBe(true);

		host.remove();
	});

	it('renders the trigger as the kit Button it is given, and opens from it', () => {
		const error = vi.spyOn(console, 'error');
		const onOpenChange = vi.fn();
		const { trigger } = openPopover(
			{
				onOpenChange,
				triggerRender: <Button variant="primary" />,
				triggerTestId: 'settings-trigger',
				triggerProps: { 'aria-label': 'Reforge settings' },
				trigger: <span>Cog</span>,
			},
			'Reforge settings',
		);

		expect(trigger).toBe(screen.getByTestId('settings-trigger'));
		expect(trigger.tagName).toBe('BUTTON');
		expect(trigger.textContent).toBe('Cog');
		expect(onOpenChange).toHaveBeenCalledWith(true);
		expect(trigger.hasAttribute('data-popup-open')).toBe(true);
		expect(error).not.toHaveBeenCalled();
		error.mockRestore();
	});

	it('renders a kit Button trigger with an href as an anchor with an explicit role="button"', () => {
		const { trigger } = openPopover({ triggerRender: <Button href="https://x" />, triggerTestId: 'settings-trigger', trigger: <span>Cog</span> }, 'Cog');

		expect(trigger.tagName).toBe('A');
		expect(trigger.getAttribute('role')).toBe('button');
	});

	it('opens on hover when the trigger props ask for it', () => {
		const onOpenChange = vi.fn();
		renderPopover({ triggerProps: { openOnHover: true, delay: 0 }, onOpenChange });

		fireEvent.mouseEnter(screen.getByRole('button', { name: 'Settings' }));
		expect(onOpenChange).toHaveBeenCalledWith(true);
		expect(screen.getByRole('dialog')).toBeTruthy();
	});

	// The pickers this popover is for commit on their own events, so the default leaves focus on the
	// trigger. Escape still closes, because the dismiss listener is on the document rather than on
	// the popup.
	it('leaves focus on the trigger by default, and still closes on Escape', () => {
		const onOpenChange = vi.fn();
		const { trigger } = openPopover({ onOpenChange });
		expect(document.activeElement).toBe(trigger);

		onOpenChange.mockClear();
		fireEvent.keyDown(trigger, { key: 'Escape' });
		expect(onOpenChange).toHaveBeenCalledWith(false);
		expect(screen.getByRole('dialog').hasAttribute('data-open')).toBe(false);
	});

	// The outside button is created before the popover opens: floating-ui ignores presses on nodes that appear after it.
	it('closes on a press outside it', () => {
		const outside = document.body.appendChild(document.createElement('button'));
		const onOpenChange = vi.fn();
		openPopover({ onOpenChange });
		onOpenChange.mockClear();

		// A non-modal popover takes the whole press sequence: only the closing click dismisses.
		for (const press of [fireEvent.pointerDown, fireEvent.mouseDown, fireEvent.pointerUp, fireEvent.mouseUp, fireEvent.click]) press(outside);
		expect(onOpenChange).toHaveBeenCalledWith(false);
		expect(screen.getByRole('dialog').hasAttribute('data-open')).toBe(false);
		outside.remove();
	});

	// The bug class this pins: a popup whose portal node outlives the React tree that opened it. The
	// portal is a body child no ancestor unmount reaches, so nothing but Base UI's own cleanup removes it.
	it('takes its portal node with it when it unmounts', () => {
		const { unmount } = openPopover();
		expect(document.body.querySelectorAll('[data-base-ui-portal]').length).toBe(1);

		unmount();
		expect(document.body.querySelector('[data-base-ui-portal]')).toBeNull();
		expect(screen.queryByRole('dialog')).toBeNull();
	});
});
