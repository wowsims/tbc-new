import { act, fireEvent, render } from '@testing-library/react';
import { toastManager } from '@ui-kit/Toast';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CopyButton } from './CopyButton';

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

const button = (container: HTMLElement) => container.querySelector('button')!;

describe('CopyButton', () => {
	it('shows the payload in a sticky error toast when there is no clipboard, and never enters the copied window', () => {
		const add = vi.spyOn(toastManager, 'add').mockReturnValue('toast');
		vi.stubGlobal('navigator', {});
		const { container } = render(<CopyButton getContent={() => 'payload'} text="Copy me" />);

		act(() => void fireEvent.click(button(container)));
		act(() => void fireEvent.click(button(container)));

		expect(add).toHaveBeenCalledTimes(2);
		const options = add.mock.calls[0][0];
		expect(options).toMatchObject({ variant: 'error', autohide: false });
		expect(render(<>{options.body}</>).container.textContent).toBe('payload');
		expect(button(container).textContent).toContain('Copy me');
		expect(button(container).querySelector('svg')?.getAttribute('data-icon')).toBe('copy');
	});

	it('copies the content read at click time and swaps to the copied label for 1500ms', async () => {
		const writeText = vi.fn(() => Promise.resolve());
		vi.stubGlobal('navigator', { clipboard: { writeText } });
		let payload = 'before';
		const { container } = render(<CopyButton getContent={() => payload} text="Copy me" />);
		payload = 'after';
		await act(async () => void fireEvent.click(button(container)));

		expect(writeText.mock.calls).toEqual([['after']]);
		expect(container.querySelector('svg')?.dataset.icon).toBe('check');
		expect(button(container).textContent).not.toContain('Copy me');

		act(() => void vi.advanceTimersByTime(1500));
		expect(container.querySelector('svg')?.dataset.icon).toBe('copy');
		expect(button(container).textContent).toContain('Copy me');
	});
});
