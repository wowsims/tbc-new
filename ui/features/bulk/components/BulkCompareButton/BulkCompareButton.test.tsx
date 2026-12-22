import { SimHostProvider } from '@sim/context/SimHostContext';
import { patchSlice } from '@sim/state/sim_store';
import { BULK_COMPARE_BEST_ENTRIES, BULK_COMPARE_ENTRIES, makeBulkCompareHost } from '@testing/storybook/fixtures/bulk-compare';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { BulkCompareButton } from './BulkCompareButton';

const mount = (powerTools: boolean, entries = BULK_COMPARE_ENTRIES) => {
	const host = makeBulkCompareHost(entries);
	patchSlice(host.sim.store, 'ui', { showPowerTools: powerTools });
	render(
		<SimHostProvider host={host}>
			<BulkCompareButton />
		</SimHostProvider>,
	);
	return host;
};

const open = async () => {
	await act(async () => {
		fireEvent.click(screen.getByTestId('bulk-compare-button'));
	});
};

describe('BulkCompareButton', () => {
	it('shows only with power tools on', () => {
		mount(false);
		expect(screen.queryByTestId('bulk-compare-button')).toBeNull();
	});

	it('compares every encounter, shortest first, with the current gear first and a gap where an encounter did not rank a set', async () => {
		mount(true);
		await open();

		const headers = [...screen.getByTestId('bulk-compare-table').querySelectorAll('thead th')].map(th => th.firstChild?.textContent);
		expect(headers.slice(1)).toEqual(['Council', 'Patchwerk', 'Ragnaros']);
		const rows = screen.getAllByTestId('bulk-compare-row');
		expect(rows[0].querySelector('th')!.textContent).toContain('bulk_tab.results.current');
		// Set 5 shows only under Patchwerk.
		expect([...rows.at(-2)!.querySelectorAll('td')].map(td => td.hasAttribute('data-gap'))).toEqual([true, false, true]);
	});

	it('measures each column against its best set with no current gear row when the batch did not sim the current setup', async () => {
		mount(true, BULK_COMPARE_BEST_ENTRIES);
		await open();

		expect(screen.getByTestId('bulk-compare-table').textContent).toContain('bulk_tab.compare.table_caption_best');
		expect(screen.getAllByTestId('bulk-compare-row')).toHaveLength(3);
	});
});
