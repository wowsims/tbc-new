// What this pins is the split the dialog is built on: the stage is dialog state and everything that
// moves with a worker message is state local to `HandleProgressBar`, so a tick renders that leaf and not the
// `keepMounted` dialog that outlives every run. The measured rate is ~10 progress callbacks a second
// on wasm and ~2/s on the native host, which is why the bar renders per message instead of coalescing
// across frames.
import '@i18n/config';

import { act, fireEvent, render, screen } from '@testing-library/react';
import { Profiler, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ElapsedTime } from './ElapsedTime';
import { ProgressTrackerDialog } from './ProgressTrackerDialog';
import type { ProgressTrackerHandle, ProgressTrackerState } from './types';

let handle: ProgressTrackerHandle | null = null;
let harnessRenders = 0;

const Harness = ({ open = true }: { open?: boolean }) => {
	const [state] = useState<ProgressTrackerState>({ stage: 'initializing' });
	harnessRenders++;

	return (
		<ProgressTrackerDialog
			ref={value => {
				handle = value;
			}}
			open={open}
			title="Calculate Stat Weights"
			className="ep-weights-progress"
			state={state}
			hasProgressBar
		/>
	);
};

const renderDialog = () => {
	const commits = vi.fn();
	const result = render(
		<Profiler id="progress" onRender={commits}>
			<Harness />
		</Profiler>,
	);
	return { commits, result };
};

const bar = () => screen.getByRole('progressbar');
const barFill = () => screen.getByTestId('progress-tracker-bar-indicator');
const barText = () => screen.queryByTestId('progress-tracker-modal-progress-text');
const barTitle = () => screen.queryByTestId('progress-tracker-modal-progress-title');

describe('ProgressTrackerDialog', () => {
	beforeEach(() => {
		handle = null;
	});

	it('shows a count with no total as the count alone over an unmeasured bar, then the fraction once a total comes', () => {
		renderDialog();
		act(() => handle!.setProgress({ current: 40, total: 0 }));

		expect(barText()!.textContent).toBe('40');
		expect(bar().hasAttribute('data-indeterminate')).toBe(true);
		expect(bar().hasAttribute('aria-valuenow')).toBe(false);
		expect(barFill().style.width).toBe('');

		act(() => handle!.setProgress({ current: 60, total: 240 }));
		expect(barText()!.textContent).toBe('60/240');
		expect(barFill().style.width).toBe('25%');
	});

	it('shows a readout in place of the count, with the bar still on the count, and the count again without one', () => {
		renderDialog();
		act(() => handle!.setProgress({ current: 60, total: 240, readout: '±0.12 → 0.05 EP' }));
		expect(barText()!.textContent).toBe('±0.12 → 0.05 EP');
		expect(barFill().style.width).toBe('25%');

		act(() => handle!.setProgress({ current: 40, total: 0, readout: '→ 0.05 EP' }));
		expect(barText()!.textContent).toBe('→ 0.05 EP');
		expect(bar().hasAttribute('aria-valuenow')).toBe(false);

		act(() => handle!.setProgress({ current: 120, total: 240 }));
		expect(barText()!.textContent).toBe('120/240');
	});

	// Sim progress bypasses the store.
	it('renders once for a hundred progress ticks in one batch, and shows the last of them', () => {
		const { commits } = renderDialog();
		const atMount = commits.mock.calls.length;
		const dialogRenders = harnessRenders;

		act(() => {
			for (let i = 1; i <= 100; i++) handle!.setProgress({ title: `${i} / 100`, current: i, total: 100 });
		});

		expect(commits.mock.calls.length).toBe(atMount + 1);
		// The one commit is the bar alone: the component that owns the dialog never reconciled.
		expect(harnessRenders).toBe(dialogRenders);
		expect(barText()!.textContent).toBe('100/100');
		expect(barFill().style.width).toBe('100%');
		expect(bar().hasAttribute('data-complete')).toBe(true);
	});

	it('keeps what is pushed the moment the handle attaches', () => {
		const pushOnAttach = (value: ProgressTrackerHandle | null) => value?.setProgress({ current: 2, total: 8 });
		render(<ProgressTrackerDialog ref={pushOnAttach} open title="Bulk Sim" state={{ stage: 'running' }} hasProgressBar />);

		expect(barText()!.textContent).toBe('2/8');
		expect(barFill().style.width).toBe('25%');
	});

	// A consumer that keeps the dialog mounted between runs would otherwise open the next one showing
	// the last one's numbers.
	it('clears the bar when the next run opens it', () => {
		const view = render(<Harness />);
		act(() => handle!.setProgress({ title: '5 / 5 simulations complete', current: 5, total: 5 }));
		expect(barText()!.textContent).toBe('5/5');

		view.rerender(<Harness open={false} />);
		view.rerender(<Harness />);

		expect(barText()).toBeNull();
		expect(barTitle()).toBeNull();
		expect(bar().hasAttribute('data-indeterminate')).toBe(true);
	});

	it('restarts the elapsed readout when the next run opens it', () => {
		vi.useFakeTimers();
		const view = render(<Harness />);
		act(() => {
			vi.advanceTimersByTime(3200);
		});
		expect(screen.getByTestId('time-elapsed').textContent).toBe('3s');

		view.rerender(<Harness open={false} />);
		act(() => {
			vi.advanceTimersByTime(10_000);
		});
		view.rerender(<Harness />);

		expect(screen.getByTestId('time-elapsed').textContent).toBe('0s');
		vi.useRealTimers();
	});

	it('cannot be closed, and cancels through its own button', () => {
		const onCancel = vi.fn();
		render(<ProgressTrackerDialog open title="Bulk Sim" state={{ stage: 'running' }} onCancel={onCancel} />);

		expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
		fireEvent.keyDown(screen.getByRole('dialog', { name: 'Bulk Sim' }), { key: 'Escape' });
		expect(screen.getByRole('dialog')).toBeTruthy();

		fireEvent.click(screen.getByTestId('progress-tracker-modal-cancel-btn'));
		expect(onCancel).toHaveBeenCalledTimes(1);
	});

	it('stays mounted but hidden while closed, with no timer running', () => {
		vi.useFakeTimers();
		render(<Harness open={false} />);

		expect(screen.getByRole('dialog', { hidden: true }).hasAttribute('hidden')).toBe(true);
		expect(screen.queryByTestId('progress-tracker-modal-cancel-btn')).toBeNull();
		act(() => {
			vi.advanceTimersByTime(5000);
		});
		expect(screen.getByTestId('time-elapsed').textContent).toBe('0s');
		vi.useRealTimers();
	});

	it('hides the message until there is one', () => {
		const dialog = (message?: string) => <ProgressTrackerDialog open title="Bulk Sim" state={{ stage: 'running', message }} />;
		const { rerender } = render(dialog());
		const message = screen.getByTestId('progress-tracker-modal-message');
		expect(message.hidden).toBe(true);

		rerender(dialog('done'));
		expect(message.hidden).toBe(false);
		expect(message.textContent).toBe('done');
	});
});

describe('ElapsedTime', () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	const text = () => screen.getByTestId('time-elapsed').textContent;

	// `keepMounted` is what makes this a leak rather than a tidy-up: without the cleanup the interval
	// outlives every run and keeps writing for the life of the page.
	it('stops its interval when the dialog closes and when it unmounts', () => {
		const firstRun = Date.now();
		const { rerender, unmount } = render(<ElapsedTime running startedAt={firstRun} />);
		act(() => {
			vi.advanceTimersByTime(1400);
		});
		expect(text()).toBe('1s');

		rerender(<ElapsedTime running={false} startedAt={firstRun} />);
		act(() => {
			vi.advanceTimersByTime(5000);
		});
		expect(text()).toBe('1s');
		expect(vi.getTimerCount()).toBe(0);

		rerender(<ElapsedTime running startedAt={Date.now()} />);
		expect(text()).toBe('0s');
		act(() => {
			vi.advanceTimersByTime(1400);
		});
		expect(text()).toBe('1s');
		unmount();
		expect(vi.getTimerCount()).toBe(0);
	});

	it('counts from the start it is given, not from when it mounted', () => {
		render(<ElapsedTime running startedAt={Date.now() - 65_000} />);
		expect(text()).toBe('1m 05s');

		act(() => {
			vi.advanceTimersByTime(1000);
		});
		expect(text()).toBe('1m 06s');
	});
});
