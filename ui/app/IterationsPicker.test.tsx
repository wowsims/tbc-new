import type { Sim } from '@sim/sim';
import { createSimStore, patchSlice } from '@sim/state/sim_store';
import { act, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { IterationsPicker } from './IterationsPicker';

vi.mock('@i18n/config', () => ({ default: { t: (key: string) => key } }));

describe('IterationsPicker', () => {
	it('shows the precision settings only with power tools on', () => {
		const store = createSimStore();
		render(<IterationsPicker sim={{ store } as unknown as Sim} />);
		expect(screen.queryByTestId('iterations-picker')).toBeNull();

		act(() => patchSlice(store, 'ui', { showPowerTools: true }));
		expect(screen.getByTestId('iterations-picker')).toBeTruthy();
		expect(screen.getByTestId('sim-precision-settings')).toBeTruthy();
	});
});
