import { CRIT_CAP_INFO } from '@testing/storybook/fixtures/character-stats';
import { fireEvent, render, screen } from '@testing-library/react';
import { Table } from '@ui-kit/Table';
import { describe, expect, it } from 'vitest';

import { CritCapRow } from './CritCapRow';

const TABLE = 'sidebar.character_stats.attack_table';
const CAP = 'sidebar.character_stats.crit_cap';

const renderRow = (info = CRIT_CAP_INFO, pending = false) =>
	render(
		<Table>
			<tbody>
				<CritCapRow info={info} pending={pending} />
			</tbody>
		</Table>,
	);

const openRows = async (container: HTMLElement) => {
	fireEvent.mouseEnter(container.querySelector('[data-testid="stat-value-link"]')!);
	await screen.findByText(`${TABLE}.description`);
	return screen.getAllByTestId('character-stats-tooltip-row').map(row => [...row.children].map(cell => cell.textContent));
};

const warning = () => screen.queryByRole('button', { name: 'common.list_picker.warnings' });

describe('CritCapRow', () => {
	it('takes the white hit table from 100% down to the cap, then sets the crit against it', async () => {
		const { container } = renderRow();
		expect(container.querySelector('[data-testid="stat-value-link"]')!.textContent).toBe(`${CAP}.under_by 8.40% `);

		expect(await openRows(container)).toEqual([
			[`${TABLE}.white_hits`, '100.00%'],
			[`${TABLE}.glancing`, '-24.00%'],
			[`${TABLE}.miss`, '-1.20%'],
			[`${TABLE}.dodge_parry`, '-2.50%'],
			[`${TABLE}.suppression`, '+4.80%'],
			[`${TABLE}.cap`, '77.10%'],
			[`${TABLE}.your_crit`, '68.70%'],
			[`${CAP}.under_by`, '8.40%'],
		]);
		expect(screen.queryByText(`${TABLE}.can_raise_by`)).not.toBeNull();
	});

	it('adds the block and proc crit rows when they take a share', async () => {
		const { container } = renderRow({ ...CRIT_CAP_INFO, block: 5, specOffset: 1.5, critCap: 70.6 });
		const rows = await openRows(container);
		expect(rows).toContainEqual([`${TABLE}.block`, '-5.00%']);
		expect(rows).toContainEqual([`${TABLE}.proc_crit`, '-1.50%']);
	});

	it('notes when the miss left assumes a queued Heroic Strike, as for a dual-wield warrior', async () => {
		const { container, unmount } = renderRow({ ...CRIT_CAP_INFO, heroicStrikeQueued: true });
		await openRows(container);
		expect(screen.getByTestId('crit-cap-heroic-strike-queued').textContent).toBe(`${TABLE}.heroic_strike_queued`);
		unmount();

		await openRows(renderRow().container);
		expect(screen.queryByTestId('crit-cap-heroic-strike-queued')).toBeNull();
	});

	it('gives a share of zero no sign, and leaves out raising the cap once hit and expertise are capped', async () => {
		const { container } = renderRow({ ...CRIT_CAP_INFO, remainingHit: 7e-16, remainingExpertise: 0, critCap: 80.8 });
		const rows = await openRows(container);
		expect(rows).toContainEqual([`${TABLE}.miss`, '0.00%']);
		expect(screen.queryByText(`${TABLE}.can_raise_by`)).toBeNull();
	});

	it('takes suppression away once a debuff on the target adds more crit than its level removes', async () => {
		const { container } = renderRow({ ...CRIT_CAP_INFO, suppression: -0.2, critCap: 72.1 });
		expect(await openRows(container)).toContainEqual([`${TABLE}.suppression`, '-0.20%']);
	});

	it('warns only over the cap, and not while the stats load', async () => {
		const over = { ...CRIT_CAP_INFO, delta: 0.8 };
		const { container, unmount } = renderRow(over);
		expect(warning()).not.toBeNull();
		expect((await openRows(container)).at(-1)).toEqual([`${CAP}.over_by`, '0.80%']);
		unmount();

		renderRow(over, true);
		expect(warning()).toBeNull();
		renderRow();
		expect(warning()).toBeNull();
	});
});
