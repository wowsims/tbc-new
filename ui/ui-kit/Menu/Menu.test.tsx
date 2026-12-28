import { act, fireEvent, render } from '@testing-library/react';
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
