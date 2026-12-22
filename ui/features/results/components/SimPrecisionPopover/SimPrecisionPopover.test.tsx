import { Sim } from '@sim/sim';
import { renderWithHost } from '@testing/react';
import { makePrecisionSim } from '@testing/sim/precision_sim';
import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { SimPrecisionPopover } from './SimPrecisionPopover';

const tracked = vi.hoisted(() => vi.fn());
vi.mock('../../../../tracking/utils', () => ({ trackEvent: tracked }));

const mount = (settings: Parameters<typeof makePrecisionSim>[0]) => {
	const sim = makePrecisionSim(settings);
	renderWithHost(<SimPrecisionPopover />, { sim });
	return sim;
};

const field = (label: string) => screen.getByLabelText<HTMLInputElement>(label);
const enter = (label: string, value: string) => fireEvent.change(field(label), { target: { value } });
const presets = () => screen.getAllByTestId('sim-precision-preset').map(button => [button.textContent, button.getAttribute('aria-pressed')]);

describe('SimPrecisionPopover', () => {
	it('in Target ± shows the target in percent and Max, and writes them', () => {
		const sim = mount({ precisionMode: 'target', target: 0.2, maxIterationMultiplier: 0 });

		expect(field('sidebar.precision.target').value).toBe('0.20');
		expect(field('common.precision.max_multiplier').value).toBe('');
		expect(screen.queryByTestId('sim-precision-preset')).toBeNull();
		enter('sidebar.precision.target', '0.5');
		enter('common.precision.max_multiplier', '4');

		expect([sim.getPrecisionTarget(), sim.getMaxIterationMultiplier()]).toEqual([0.5, 4]);
	});

	it('keeps the target when the field is cleared', () => {
		const sim = mount({ precisionMode: 'target', target: 0.3 });

		enter('sidebar.precision.target', '');

		expect(sim.getPrecisionTarget()).toBe(0.3);
	});

	it('in Iterations shows the count with the 12.5k and 25k presets, and writes the count', () => {
		const sim = mount({ precisionMode: 'iterations', iterations: Sim.DEFAULT_ITERATIONS });

		expect(field('common.precision.iterations').value).toBe(String(Sim.DEFAULT_ITERATIONS));
		expect(presets()).toEqual([
			['12.5K', 'true'],
			['25K', 'false'],
		]);
		fireEvent.click(screen.getAllByTestId('sim-precision-preset')[1]);
		expect(sim.getIterations()).toBe(2 * Sim.DEFAULT_ITERATIONS);
		expect(tracked).toHaveBeenLastCalledWith(expect.objectContaining({ category: 'iterations', value: 2 * Sim.DEFAULT_ITERATIONS }));

		enter('common.precision.iterations', '3000');
		expect(sim.getIterations()).toBe(3000);
		expect(presets().map(([, pressed]) => pressed)).toEqual(['false', 'false']);

		enter('common.precision.iterations', '');
		expect(sim.getIterations()).toBe(3000);
	});

	it('switches the mode', () => {
		const sim = mount({ precisionMode: 'target' });

		fireEvent.click(screen.getByRole('button', { name: 'common.precision.mode_iterations' }));

		expect(sim.getPrecisionMode()).toBe('iterations');
		expect(field('common.precision.iterations')).toBeTruthy();
	});
});
