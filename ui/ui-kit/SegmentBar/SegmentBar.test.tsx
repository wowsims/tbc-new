import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { SegmentBar } from './SegmentBar';

describe('SegmentBar', () => {
	it('adds a row above the bar with the summary and a legend of the labelled segments only when given either', () => {
		const unlabelled = [{ left: 10, width: 5, tone: 'warning' as const }];
		const { rerender } = render(<SegmentBar segments={unlabelled} ticks={[]} />);
		const root = screen.getByTestId('segment-bar');
		expect(root.children).toHaveLength(2);

		rerender(<SegmentBar summary="3:00" segments={unlabelled} ticks={[]} />);
		expect(root.children).toHaveLength(3);
		expect(root.firstElementChild!.textContent).toBe('3:00');

		rerender(
			<SegmentBar
				summary="3:00"
				segments={[{ left: 65, width: 15, tone: 'warning', label: '35%' }, ...unlabelled, { left: 80, width: 20, tone: 'danger', label: '20%' }]}
				ticks={[]}
			/>,
		);
		const [summary, legend] = [...root.firstElementChild!.children];
		expect(summary.textContent).toBe('3:00');
		expect([...legend.children].map(entry => entry.textContent)).toEqual(['35%', '20%']);
	});
});
