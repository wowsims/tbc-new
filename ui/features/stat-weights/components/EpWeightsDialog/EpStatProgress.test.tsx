import { act, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { describe, expect, it } from 'vitest';

import { type EpStatProgressHandle, HandleEpStatProgress } from './EpStatProgress';

const lines = () => screen.getAllByTestId('ep-stat-progress-line').map(line => line.getAttribute('aria-valuenow'));

describe('HandleEpStatProgress', () => {
	it('shows nothing before the run names its stats', () => {
		render(<HandleEpStatProgress nameOf={unitStat => `stat ${unitStat}`} />);
		expect(screen.queryByTestId('ep-stat-progress')).toBeNull();
	});

	it('fills a row to the progress the run reports for its stat, holds it where that falls, and marks it done', () => {
		const ref = createRef<EpStatProgressHandle>();
		render(<HandleEpStatProgress ref={ref} nameOf={unitStat => `stat ${unitStat}`} />);
		const report = (progress: number, done = false) => act(() => ref.current!.setStats([{ unitStat: 4, progress, done }]));

		report(0);
		expect(lines()).toEqual(['0']);
		expect(screen.getByText('stat 4')).toBeTruthy();
		report(0.25);
		expect(lines()).toEqual(['0.25']);
		report(0.2);
		expect(lines()).toEqual(['0.25']);
		expect(screen.queryByTestId('ep-stat-progress-done')).toBeNull();
		report(1, true);
		expect(lines()).toEqual(['1']);
		expect(screen.getByTestId('ep-stat-progress-row').getAttribute('data-state')).toBe('done');
		expect(screen.getByTestId('ep-stat-progress-done')).toBeTruthy();
	});
});
