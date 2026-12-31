import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { InlineToast } from './InlineToast';
import { createToastManager, DEFAULT_TOAST_DELAY, toastManager } from './manager';
import { ToastArea } from './ToastArea';

const standardViewport = () => screen.getAllByTestId('sim-toast-viewport').find(el => el.getAttribute('data-inline') !== 'true')!;

afterEach(() => {
	vi.useRealTimers();
});

describe('Toast', () => {
	it('gives a second area its own manager and keeps the two apart', () => {
		const noticeManager = createToastManager();

		render(
			<>
				<ToastArea manager={toastManager} />
				<div data-testid="notice-host">
					<ToastArea manager={noticeManager} inline />
				</div>
			</>,
		);
		act(() => {
			toastManager.add({ variant: 'info', body: 'standard body' });
			noticeManager.add({ variant: 'info', body: 'notice body' });
		});

		const standard = standardViewport();
		const notice = within(screen.getByTestId('notice-host')).getByTestId('sim-toast-viewport');

		expect(within(standard).getByText('standard body')).toBeTruthy();
		expect(within(standard).queryByText('notice body')).toBeNull();
		expect(within(notice).getByText('notice body')).toBeTruthy();
		expect(within(notice).queryByText('standard body')).toBeNull();
	});

	it('renders an inline area in place, not through a portal, and shows and closes its toasts there', async () => {
		const manager = createToastManager();
		const { container } = render(
			<div data-testid="toast-host">
				<ToastArea manager={manager} inline testId="in-place-area" />
			</div>,
		);
		const area = screen.getByTestId('in-place-area');
		expect(within(screen.getByTestId('toast-host')).getByTestId('in-place-area')).toBe(area);
		expect(container.querySelector('[data-testid="sim-toast-portal"]')).toBeNull();

		let id = '';
		act(() => {
			id = manager.add({ variant: 'info', body: 'in place body', canClose: true });
		});
		expect(within(area).getByText('in place body')).toBeTruthy();

		act(() => manager.close(id));
		await waitFor(() => expect(within(area).queryByText('in place body')).toBeNull());
	});

	it('renders no close button when canClose is false, and closes on it when it is true', async () => {
		const manager = createToastManager();
		render(<ToastArea manager={manager} />);
		act(() => {
			manager.add({ variant: 'warning', body: 'sealed', canClose: false, autohide: false });
		});
		expect(screen.queryByRole('button', { name: 'common.close' })).toBeNull();

		act(() => {
			manager.add({ variant: 'info', body: 'closable', autohide: false });
		});
		const close = screen.getByRole('button', { name: 'common.close' });
		expect(close.getAttribute('type')).toBe('button');
		expect(close.tagName).toBe('BUTTON');
		expect(close.getAttribute('aria-label')).toBe('common.close');

		fireEvent.click(close);
		await waitFor(() => expect(screen.queryByText('closable')).toBeNull());
		expect(screen.getByText('sealed')).toBeTruthy();
	});

	// The negative half is the control: without it the positive half passes even if no timer ever runs.
	it('auto-dismisses on the default delay but keeps a non-autohiding toast', async () => {
		vi.useFakeTimers();
		const manager = createToastManager();
		render(<ToastArea manager={manager} />);
		act(() => {
			manager.add({ variant: 'info', body: 'transient' });
			manager.add({ variant: 'info', body: 'sticky', autohide: false });
			manager.add({ variant: 'info', body: 'patient', delay: DEFAULT_TOAST_DELAY * 4 });
		});

		await act(async () => {
			await vi.advanceTimersByTimeAsync(DEFAULT_TOAST_DELAY + 100);
		});

		expect(screen.queryByText('transient')).toBeNull();
		expect(screen.getByText('sticky')).toBeTruthy();
		expect(screen.getByText('patient')).toBeTruthy();
	});
});

describe('InlineToast', () => {
	it('shows its toast in flow, in place, and keeps the content it mounted with', () => {
		const { rerender } = render(<InlineToast variant="warning" title="First" body="first body" canClose={false} testId="note" />);
		const area = screen.getByTestId('note');
		expect(area.getAttribute('data-inline')).toBe('true');
		expect(within(area).getByTestId('sim-toast-title').textContent).toBe('First');
		expect(within(area).queryByRole('button', { name: 'common.close' })).toBeNull();

		rerender(<InlineToast variant="warning" title="Second" body="second body" canClose={false} testId="note" />);
		expect(
			within(area)
				.getAllByTestId('sim-toast-body')
				.map(body => body.textContent),
		).toEqual(['first body']);
	});

	it('stays until it is closed, and reports the close', async () => {
		vi.useFakeTimers();
		const onClose = vi.fn();
		render(<InlineToast variant="info" body="notice" onClose={onClose} testId="note" />);
		await act(async () => {
			await vi.advanceTimersByTimeAsync(DEFAULT_TOAST_DELAY * 2);
		});
		expect(screen.getByText('notice')).toBeTruthy();
		vi.useRealTimers();

		fireEvent.click(screen.getByRole('button', { name: 'common.close' }));
		await waitFor(() => expect(screen.queryByText('notice')).toBeNull());
		expect(onClose).toHaveBeenCalledOnce();
	});

	it('reports no close when it unmounts', () => {
		const onClose = vi.fn();
		const { unmount } = render(<InlineToast variant="info" body="notice" onClose={onClose} testId="note" />);
		unmount();
		expect(onClose).not.toHaveBeenCalled();
	});
});
