import { fireEvent, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ChartViewPicker } from './ChartViewPicker';

const mount = (value: 'rotation' | 'dps') => {
	const onChange = vi.fn();
	return { onChange, ...render(<ChartViewPicker value={value} onChange={onChange} />) };
};

const buttons = (container: HTMLElement) => [...container.querySelectorAll<HTMLButtonElement>('button')];
const pressed = (container: HTMLElement) => buttons(container).map(button => button.getAttribute('aria-pressed'));

describe('ChartViewPicker', () => {
	it('offers the two views and marks the one it is given, not the one that was clicked last', () => {
		const { container, onChange } = mount('rotation');
		expect(buttons(container).map(button => button.textContent)).toEqual([
			'results_tab.details.timeline.chart_types.rotation',
			'results_tab.details.timeline.chart_types.dps',
		]);
		expect(pressed(container)).toEqual(['true', 'false']);

		fireEvent.click(buttons(container)[1]);
		expect(onChange).toHaveBeenCalledWith('dps');
		expect(pressed(container)).toEqual(['true', 'false']);
	});
});
