import i18n from '@i18n/config';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { MultiIconPicker, type MultiIconPickerProps } from './MultiIconPicker';

const mount = (props: Partial<MultiIconPickerProps> = {}) =>
	render(
		<MultiIconPicker label="Stats" active={false} onClear={() => {}} {...props}>
			{props.children ?? [<span key="kings" data-testid="child" />, <span key="mark" data-testid="child" />, <span key="emperor" data-testid="child" />]}
		</MultiIconPicker>,
	);

const trigger = () => screen.getByTestId('multi-icon-picker-root') as HTMLAnchorElement;
const clearOption = () => screen.getByTestId('icon-picker-clear') as HTMLAnchorElement;
// The menu mounts when it opens, so every test that reads an option has to open it first.
const open = () =>
	act(() => {
		fireEvent.mouseEnter(trigger());
		fireEvent.mouseMove(trigger());
	});

describe('MultiIconPicker', () => {
	it('clears from a right-click on the button and from the clear option, and not from a left-click', () => {
		const onClear = vi.fn();
		mount({ onClear });

		fireEvent.mouseDown(trigger(), { button: 0 });
		expect(onClear).not.toHaveBeenCalled();

		fireEvent.mouseDown(trigger(), { button: 2 });
		expect(onClear).toHaveBeenCalledTimes(1);

		open();
		fireEvent.click(clearOption());
		expect(onClear).toHaveBeenCalledTimes(2);
	});

	it('names the group and its trigger by the label, and the clear option, which is an empty swatch', () => {
		mount();
		const group = screen.getByRole('group', { name: 'Stats' });
		expect(within(group).getByRole('button', { name: 'Stats' })).toBe(trigger());

		open();
		expect(screen.getByLabelText(i18n.t('common.clear'))).toBe(clearOption());
	});

	it('suppresses the browser context menu on the button', () => {
		mount();
		// fireEvent returns false when preventDefault() was called.
		expect(fireEvent.contextMenu(trigger())).toBe(false);
	});

	it('links its button nowhere, even while an icon with a link stands for the group, and places its menu against the viewport', async () => {
		mount({ active: true, icon: { iconUrl: 'kings.jpg', name: 'Kings', href: 'https://www.wowhead.com/tbc/spell=20217' } });
		expect(trigger().hasAttribute('href')).toBe(false);

		open();
		await act(async () => {});
		expect(screen.getByTestId('multi-icon-picker-positioner').style.position).toBe('fixed');
	});
});
