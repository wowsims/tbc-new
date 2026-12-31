import { act, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { describe, expect, it } from 'vitest';

import { type EpStatProgressHandle, HandleEpStatProgress } from './EpStatProgress';

const lines = () => screen.getAllByTestId('ep-stat-progress-line').map(line => line.querySelector('[role="progressbar"]')!.getAttribute('aria-valuenow'));

describe('HandleEpStatProgress', () => {
	it('fills a row to the progress the run reports for its stat, and holds it where that falls', () => {
		const ref = createRef<EpStatProgressHandle>();
		render(<HandleEpStatProgress ref={ref} nameOf={unitStat => `stat ${unitStat}`} />);
		const report = (progress: number, done = false) => act(() => ref.current!.setStats([{ unitStat: 4, progress, done }]));

		report(0);
		expect(lines()).toEqual(['0']);
		report(0.25);
		expect(lines()).toEqual(['0.25']);
		report(0.2);
		expect(lines()).toEqual(['0.25']);
		report(1, true);
		expect(lines()).toEqual(['1']);
	});
});
