import type { MeleeCritCapInfo } from '@generated/proto/api';
import i18n from '@i18n/config';
import { CRIT_CAP_INFO } from '@testing/storybook/fixtures/character-stats';
import { fireEvent, render, screen } from '@testing-library/react';
import { Table } from '@ui-kit/Table';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CritCapRow } from './CritCapRow';

const TABLE = 'sidebar.character_stats.attack_table';
const CAP = 'sidebar.character_stats.crit_cap';

const renderRow = (info = CRIT_CAP_INFO, offHandInfo?: MeleeCritCapInfo, pending = false) =>
	render(
		<Table>
			<tbody>
				<CritCapRow info={info} offHandInfo={offHandInfo} pending={pending} />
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
		expect(container.querySelector('[data-testid="stat-value-link"]')!.textContent).toBe(`${CAP}.under_by 8.40%`);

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

		renderRow(over, undefined, true);
		expect(warning()).toBeNull();
		renderRow();
		expect(warning()).toBeNull();
	});

	describe('dual wielding', () => {
		const HANDS = 'sidebar.character_stats.hands';
		const over = { ...CRIT_CAP_INFO, delta: 0.8 };
		const offHand = { ...CRIT_CAP_INFO, remainingHit: 0, critCap: 78.3, delta: -0.4 };
		const values = (container: HTMLElement) =>
			[...container.querySelectorAll('[data-testid="stat-value-link"]')].map(link => link.parentElement!.textContent);

		// The key with its values behind it, so the text shows which hand it names.
		beforeEach(() => {
			vi.spyOn(i18n, 't').mockImplementation(((key: string, options?: object) => [key, ...Object.values(options ?? {})].join(' ')) as never);
		});

		it('gives each hand a line and a tooltip of its own once their caps differ', async () => {
			const { container } = renderRow(over, offHand);
			expect(values(container)).toEqual([`${HANDS}.main ${CAP}.over_by 0.80%`, `${HANDS}.off ${CAP}.under_by 0.40%`]);

			fireEvent.mouseEnter(container.querySelectorAll('[data-testid="stat-value-link"]')[1]);
			await screen.findByText(`${TABLE}.description ${TABLE}.off_hand`);
			expect(screen.queryByText('78.30%')).not.toBeNull();
		});

		it('keeps one line, for both hands, while they read the same', async () => {
			const { container } = renderRow(over, { ...over, critCap: over.critCap + 1e-12 });
			expect(values(container)).toEqual([`${CAP}.over_by 0.80%`]);

			fireEvent.mouseEnter(container.querySelector('[data-testid="stat-value-link"]')!);
			expect(await screen.findByText(`${TABLE}.description ${TABLE}.both_hands`)).not.toBeNull();
		});

		it.each([
			['only the hand over its cap', offHand, over, [`0.80% ${TABLE}.off_hand`]],
			['each hand once both are over', over, { ...over, delta: 0.2 }, [`0.80% ${TABLE}.main_hand`, `0.20% ${TABLE}.off_hand`]],
		])('warns for %s', async (_case, mainHand, off, warned) => {
			renderRow(mainHand, off);
			fireEvent.mouseEnter(warning()!);
			const lines = await screen.findAllByText(/over_cap/);
			expect(lines.map(line => line.textContent)).toEqual(warned.map(text => `${TABLE}.over_cap ${text}`));
		});
	});
});
