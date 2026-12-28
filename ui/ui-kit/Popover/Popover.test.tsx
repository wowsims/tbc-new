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
});
