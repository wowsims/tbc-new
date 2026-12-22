import i18n from '@i18n/config';
import { CRIT_CAP_INFO } from '@testing/storybook/fixtures/character-stats';
import { fireEvent, render, screen } from '@testing-library/react';
import { Table } from '@ui-kit/Table';
import { describe, expect, it } from 'vitest';

import { CritCapRow } from './CritCapRow';

const renderRow = (info = CRIT_CAP_INFO) =>
	render(
		<Table>
			<tbody>
				<CritCapRow info={info} text="8.40% under" />
			</tbody>
		</Table>,
	);

const openRows = async (container: HTMLElement) => {
	fireEvent.mouseEnter(container.querySelector('[data-testid="stat-value-link"]')!);
	await screen.findByText(i18n.t('sidebar.character_stats.attack_table.can_raise_by'));
	return screen.getAllByTestId('character-stats-tooltip-row').map(row => [...row.children].map(cell => cell.textContent));
};

const label = (key: string) => i18n.t(`sidebar.character_stats.attack_table.${key}`);

describe('CritCapRow', () => {
	it('shows the text, and a breakdown ending in how far hit and expertise can raise the cap', async () => {
		const { container } = renderRow();
		expect(container.querySelector('[data-testid="stat-value-link"]')!.textContent).toBe('8.40% under ');

		const rows = await openRows(container);
		const labels = rows.map(([rowLabel]) => rowLabel);
		expect(labels).not.toContain(label('spec_offsets'));
		expect(labels).not.toContain(label('block'));
		expect(rows).toContainEqual([label('final_crit_cap'), '61.10%']);
		expect(rows.at(-1)).toEqual([label('can_raise_by'), '3.70%']);
		expect(screen.queryByTestId('crit-cap-heroic-strike-queued')).toBeNull();
	});

	it('notes when the hit left assumes a queued Heroic Strike, as for a dual-wield warrior', async () => {
		const { container } = renderRow({ ...CRIT_CAP_INFO, heroicStrikeQueued: true });
		await openRows(container);
		expect(screen.getByTestId('crit-cap-heroic-strike-queued').textContent).toBe(label('heroic_strike_queued'));
	});

	it('adds the spec offset row when there is one', async () => {
		const { container } = renderRow({ ...CRIT_CAP_INFO, specOffset: 14 });
		expect(await openRows(container)).toContainEqual([label('spec_offsets'), '14.00%']);
	});

	it('adds the block row when the target blocks, which hit and expertise cannot raise', async () => {
		const { container } = renderRow({ ...CRIT_CAP_INFO, block: 5 });
		const rows = await openRows(container);
		expect(rows).toContainEqual([label('block'), '5.00%']);
		expect(rows.at(-1)).toEqual([label('can_raise_by'), '3.70%']);
	});
});
