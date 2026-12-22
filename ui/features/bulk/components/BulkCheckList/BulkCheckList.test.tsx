import { act, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { BulkBundleList } from '../BulkBundleList';
import { EncounterListView } from '../EncounterList';
import type { BulkCheckRow } from './BulkCheckList';

const row = (name: string, summary: string, preset: boolean, extra: Partial<BulkCheckRow> = {}): BulkCheckRow => ({
	ref: { name, preset },
	name,
	summary,
	checked: true,
	duplicate: false,
	...extra,
});
const box = (name: string) => screen.getByRole('checkbox', { name });
// react-tooltip mounts a tooltip 10 ms before it shows it, and one closed inside that window stays mounted, so a test waits
// for the show class before it blurs.
const shownTooltips = () => screen.queryAllByRole('tooltip').filter(tooltip => tooltip.classList.contains('react-tooltip__show'));

describe('the bulk check lists', () => {
	it('show a reason quoting a saved name as text', async () => {
		const reason = 'Same as <img src=x onerror=alert(1)>';
		render(
			<>
				<EncounterListView
					current={{ label: 'Current encounter', summary: '3:00 ±5s · 1 target', checked: true, onCheckedChange: vi.fn() }}
					presets={[]}
					saved={[row('Encounter copy', '5:00 ±5s · 1 target', false, { disabledReason: reason, tooltip: <span>Encounter card</span> })]}
					onCheckedChange={vi.fn()}
				/>
				<BulkBundleList
					current={{ label: 'Current bundle', checked: true, onCheckedChange: vi.fn() }}
					rows={[{ key: '0', label: 'Bundle copy', checked: true, disabledReason: reason }]}
					onCheckedChange={vi.fn()}
					onEdit={vi.fn()}
					onDelete={vi.fn()}
					onMove={vi.fn()}
					testIds={{ list: 'bulk-bundles', row: 'bulk-bundle', current: 'bulk-bundle-current' }}
				/>
			</>,
		);

		for (const name of ['Encounter copy', 'Bundle copy']) {
			act(() => box(name).focus());
			await waitFor(() => expect(shownTooltips()).toHaveLength(1));
			const [tooltip] = shownTooltips();
			expect(tooltip!.textContent).toBe(reason);
			expect(tooltip!.querySelector('img')).toBeNull();
			act(() => box(name).blur());
			await waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull());
		}
	});
});
