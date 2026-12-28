import { fireEvent, render, screen, within } from '@testing-library/react';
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
});
