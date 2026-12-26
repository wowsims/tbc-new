import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ProgressTrackerBar } from './ProgressTrackerBar';

const falls = () => screen.getByTestId('progress-tracker-bar-indicator').hasAttribute('data-falls');

describe('ProgressTrackerBar', () => {
	it('marks the fill as falling from a change that lowers it to the next change of the fill', () => {
		const { rerender } = render(<ProgressTrackerBar running progress={0.2} />);
		expect(falls()).toBe(false);

		rerender(<ProgressTrackerBar running progress={0.5} />);
		expect(falls()).toBe(false);

		rerender(<ProgressTrackerBar running progress={0.1} />);
		expect(falls()).toBe(true);

		rerender(<ProgressTrackerBar running progress={0.1} readout="again" />);
		expect(falls()).toBe(true);

		rerender(<ProgressTrackerBar running progress={0.3} />);
		expect(falls()).toBe(false);
	});
});
