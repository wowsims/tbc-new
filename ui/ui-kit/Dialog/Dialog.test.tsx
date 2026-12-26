import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useRef, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { Dialog } from './Dialog';

describe('Dialog', () => {
	it('removes the close button and refuses Escape when preventClose is set', () => {
		const onOpenChange = vi.fn();
		render(
			<Dialog open onOpenChange={onOpenChange} preventClose title="Simulating">
				body
			</Dialog>,
		);

		expect(screen.queryByRole('button', { name: 'common.close' })).toBeNull();
		fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
		expect(onOpenChange).not.toHaveBeenCalled();
		expect(screen.getByRole('dialog')).toBeTruthy();
	});

	it('stays open on a backdrop press when disableBackdropClose is set, and still closes on Escape', async () => {
		const onOpenChange = vi.fn();
		render(
			<Dialog open onOpenChange={onOpenChange} disableBackdropClose title="Import">
				body
			</Dialog>,
		);

		const backdrop = screen.getByTestId('sim-dialog-backdrop');
		fireEvent.pointerDown(backdrop);
		fireEvent.mouseDown(backdrop);
		fireEvent.click(backdrop);
		expect(onOpenChange).not.toHaveBeenCalled();

		fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
		expect(onOpenChange).toHaveBeenCalledWith(false);
	});

	// With `preventClose` there is nothing to put in the header at all, so there is no header.
	it('drops the header bar rather than emptying it', () => {
		render(
			<Dialog open onOpenChange={() => {}} preventClose>
				body
			</Dialog>,
		);
		expect(within(screen.getByRole('dialog')).queryByTestId('sim-dialog-header')).toBeNull();
	});

	// Base UI suppresses the backdrop of a *nested* dialog, so this only reproduces with one dialog
	// inside another.
	it('gives a dialog nested inside another its own raised backdrop', () => {
		render(
			<Dialog open onOpenChange={() => {}} title="Outer">
				<Dialog open onOpenChange={() => {}} elevated title="Working">
					body
				</Dialog>
			</Dialog>,
		);

		expect(screen.getAllByTestId('sim-dialog-backdrop').filter(el => el.getAttribute('data-elevated') === 'true')).toHaveLength(1);
		expect(screen.getAllByTestId('sim-dialog-viewport').filter(el => el.getAttribute('data-elevated') === 'true')).toHaveLength(1);
	});

	it('draws a backdrop of its own for a nested dialog even when it is not elevated', () => {
		render(
			<Dialog open onOpenChange={() => {}} title="Outer">
				<Dialog open onOpenChange={() => {}} title="Working">
					body
				</Dialog>
			</Dialog>,
		);

		expect(screen.getAllByTestId('sim-dialog-backdrop').filter(el => el.getAttribute('data-elevated') === 'true')).toHaveLength(1);
	});

	// Base UI puts the dialog role on the popup and wires `aria-labelledby` to its own `<h2>` title.
	it('names the dialog from its title', () => {
		render(
			<Dialog open onOpenChange={() => {}} title="Advanced Encounter">
				body
			</Dialog>,
		);

		const popup = screen.getByRole('dialog', { name: 'Advanced Encounter' });
		const title = screen.getByRole('heading', { name: 'Advanced Encounter' });
		expect(title.tagName).toBe('H2');
		expect(popup.getAttribute('aria-labelledby')).toBe(title.id);
	});

	it('focuses the initialFocus element on open, not the close button', async () => {
		const Probe = () => {
			const inputRef = useRef<HTMLInputElement>(null);
			return (
				<Dialog open onOpenChange={() => {}} title="Name" initialFocus={inputRef}>
					<input ref={inputRef} aria-label="name" />
				</Dialog>
			);
		};
		render(<Probe />);

		await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'name' })));
	});

	it('closes on the close button and on Escape', () => {
		const onOpenChange = vi.fn();
		render(
			<Dialog open onOpenChange={onOpenChange} title="Options">
				body
			</Dialog>,
		);

		const close = screen.getByRole('button', { name: 'common.close' });
		// The tree has several <button>s inside forms with no type, so this one needs `type="button"` set explicitly.
		expect(close.getAttribute('type')).toBe('button');
		expect(close.tagName).toBe('BUTTON');
		expect(close.getAttribute('aria-label')).toBe('common.close');

		fireEvent.click(close);
		expect(onOpenChange).toHaveBeenCalledWith(false);

		onOpenChange.mockClear();
		fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
		expect(onOpenChange).toHaveBeenCalledWith(false);
	});

	// Base UI makes the popup the focus target, guards it either side, and hides everything else.
	// (Which element receives focus first is layout-dependent and so is not measurable here; Base UI
	// documents it as the first tabbable element in the popup.)
	it('makes the popup the focus target and hides the rest of the document', () => {
		render(
			<Dialog open onOpenChange={() => {}} title="Options">
				<button type="button">Reset</button>
			</Dialog>,
		);

		const popup = screen.getByRole('dialog');
		expect(popup.getAttribute('tabindex')).toBe('-1');
		// Not `aria-modal`. Base UI marks the siblings instead, which is the stronger version of the same claim.
		expect(popup.getAttribute('aria-modal')).toBeNull();
		expect(popup.parentElement?.querySelectorAll('[data-base-ui-focus-guard]').length).toBe(2);

		const outside = Array.from(document.body.children).filter(el => !el.hasAttribute('data-base-ui-portal'));
		expect(outside.length).toBeGreaterThan(0);
		expect(outside.every(el => el.getAttribute('aria-hidden') === 'true')).toBe(true);
	});

	it('closes only the innermost of two nested dialogs on Escape, and the outer one on a second Escape', () => {
		const outerChange = vi.fn();
		const innerChange = vi.fn();
		const NestedDialogs = () => {
			const [innerOpen, setInnerOpen] = useState(true);
			return (
				<Dialog open onOpenChange={outerChange} title="Outer">
					<Dialog
						open={innerOpen}
						onOpenChange={next => {
							innerChange(next);
							setInnerOpen(next);
						}}
						elevated
						title="Inner">
						body
					</Dialog>
				</Dialog>
			);
		};
		render(<NestedDialogs />);

		fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
		expect(innerChange).toHaveBeenCalledWith(false);
		expect(outerChange).not.toHaveBeenCalled();

		fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
		expect(outerChange).toHaveBeenCalledWith(false);
	});
});
