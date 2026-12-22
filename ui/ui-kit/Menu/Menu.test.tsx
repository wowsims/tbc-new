import { act, fireEvent, render, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Menu } from './Menu';
import { MenuItem } from './MenuItem';

describe('Menu', () => {
	// Base UI's pointer highlight is a script focus, which Chrome paints as a keyboard focus ring until the page has had a
	// mouse focus. The pointer highlight is `:hover` in Menu.css instead; the keys still highlight.
	it('highlights an item from the keys, not from the pointer', () => {
		const { getByTestId, getByText } = render(
			<Menu trigger="Open" surface="menu" triggerProps={{ 'data-testid': 'trigger' }} popupProps={{ 'data-testid': 'popup' }} open>
				<MenuItem layout="row">First</MenuItem>
				<MenuItem layout="row">Second</MenuItem>
			</Menu>,
		);
		const second = getByText('Second');
		// A move with no movement reads as a stationary WebKit pointer, which Base UI ignores.
		act(() => void fireEvent.mouseMove(second, { movementX: 4, movementY: 4 }));
		expect(second.hasAttribute('data-highlighted')).toBe(false);

		act(() => void fireEvent.keyDown(getByTestId('popup'), { key: 'ArrowDown' }));
		expect(getByText('First').hasAttribute('data-highlighted') || second.hasAttribute('data-highlighted')).toBe(true);
	});
});

describe('Menu submenu', () => {
	const mountSubmenu = () =>
		render(
			<Menu trigger="Open" surface="menu" triggerProps={{ 'data-testid': 'trigger' }} open>
				<Menu
					submenu
					surface="menu"
					trigger={<span>Sub</span>}
					triggerRender={<button type="button" />}
					triggerProps={{ 'data-testid': 'submenu-trigger' }}
					popupProps={{ 'data-testid': 'submenu-popup' }}>
					<MenuItem layout="row">Nested item</MenuItem>
				</Menu>
			</Menu>,
		);

	it('renders the trigger element the caller asked for, with its props', () => {
		const { getByTestId } = mountSubmenu();

		const trigger = getByTestId('submenu-trigger');
		expect(trigger.tagName).toBe('BUTTON');
		expect(trigger.getAttribute('role')).toBe('menuitem');
		expect(trigger.getAttribute('aria-haspopup')).toBe('menu');
		expect(trigger.textContent).toBe('Sub');
	});

	it('opens the submenu popup from that trigger', () => {
		const { getByTestId, queryByTestId } = mountSubmenu();
		expect(queryByTestId('submenu-popup')).toBeNull();

		act(() => void fireEvent.click(getByTestId('submenu-trigger')));

		expect(within(getByTestId('submenu-popup')).getByText('Nested item')).toBeTruthy();
	});

	// With no pointer highlight in the parent menu, a hover still opens the submenu, and its open trigger row carries
	// `data-popup-open`, which Menu.css highlights.
	it('opens the submenu on hover and marks its trigger open', async () => {
		const { getByTestId, findByTestId } = mountSubmenu();
		const trigger = getByTestId('submenu-trigger');

		act(() => {
			fireEvent.mouseEnter(trigger);
			fireEvent.mouseMove(trigger, { movementX: 4, movementY: 4 });
		});

		expect(within(await findByTestId('submenu-popup')).getByText('Nested item')).toBeTruthy();
		expect(trigger.hasAttribute('data-popup-open')).toBe(true);
	});
});
