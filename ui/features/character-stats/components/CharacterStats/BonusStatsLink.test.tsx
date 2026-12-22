import { PseudoStat, Stat } from '@generated/proto/common';
import { Stats, UnitStat } from '@sim/proto/stats';
import { createSimStore, patchKeyed, PLAYER_FIELDS, type PlayerSlice, seedKeyed, zeroVersions } from '@sim/state/sim_store';
import { renderWithHost } from '@testing/react';
import { act, fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { BonusStatsLink } from './BonusStatsLink';

const STRENGTH = UnitStat.fromStat(Stat.StatStrength);

const makePlayer = (initialBonusStats: Stats) => {
	let bonusStats = initialBonusStats;
	const store = createSimStore();
	seedKeyed(store, 'players', 0, { bonusStats, v: zeroVersions(PLAYER_FIELDS) } as unknown as PlayerSlice);
	const setBonusStats = vi.fn((next: Stats) => {
		bonusStats = next;
		patchKeyed(store, 'players', 0, { bonusStats }, ['bonusStats']);
	});
	const player = { storeKey: 0, sim: { store }, getBonusStats: () => bonusStats, setBonusStats };
	return { player, setBonusStats, bonusStats: () => bonusStats };
};

const openPicker = async (unitStat: UnitStat, stat: Stat, rating: number) => {
	const fake = makePlayer(new Stats().withStat(stat, rating));
	renderWithHost(<BonusStatsLink unitStat={unitStat} />, { player: fake.player });
	await act(async () => {
		fireEvent.click(screen.getByTestId('add-bonus-stats'));
	});
	return fake;
};
const textbox = () => screen.getByRole('textbox') as HTMLInputElement;

describe('BonusStatsLink', () => {
	it('opens a picker labelled with its stat, showing the bonus on it, and writes the entry', async () => {
		const fake = makePlayer(new Stats().withStat(Stat.StatStrength, 5));
		renderWithHost(<BonusStatsLink unitStat={STRENGTH} />, { player: fake.player });

		const button = screen.getByTestId('add-bonus-stats');
		expect(button.getAttribute('aria-label')).toMatch(/^sidebar\.character_stats\.bonus_prefix /);
		await act(async () => {
			fireEvent.click(button);
		});

		const input = (await screen.findByLabelText(button.getAttribute('aria-label')!, { selector: 'input' })) as HTMLInputElement;
		expect(input.id).toBe(`character-bonus-stat-${STRENGTH.getKey()}`);
		expect(input.value).toBe('5');
		await act(async () => {
			input.value = '20';
			fireEvent.change(input);
		});
		expect(fake.setBonusStats).toHaveBeenCalledTimes(1);
		expect(fake.setBonusStats.mock.calls[0][0].getStat(Stat.StatStrength)).toBe(20);
	});

	it('takes the rating of a stat its row shows as a percent, stored as typed', async () => {
		const { setBonusStats, bonusStats } = await openPicker(UnitStat.fromPseudoStat(PseudoStat.PseudoStatMeleeCritPercent), Stat.StatMeleeCritRating, 22);
		expect(textbox().value).toBe('22');

		textbox().value = '44';
		await act(async () => {
			fireEvent.change(textbox());
		});

		expect(setBonusStats).toHaveBeenCalledTimes(1);
		expect(bonusStats().getStat(Stat.StatMeleeCritRating)).toBe(44);
	});

	it('takes a school hit row as its own percent, which has no rating behind it', async () => {
		const pseudoStat = PseudoStat.PseudoStatSchoolHitPercentFire;
		const fake = makePlayer(new Stats().withPseudoStat(pseudoStat, 2));
		renderWithHost(<BonusStatsLink unitStat={UnitStat.fromPseudoStat(pseudoStat)} />, { player: fake.player });
		await act(async () => {
			fireEvent.click(screen.getByTestId('add-bonus-stats'));
		});
		expect(textbox().value).toBe('2');

		textbox().value = '3';
		await act(async () => {
			fireEvent.change(textbox());
		});

		expect(fake.bonusStats().getPseudoStat(pseudoStat)).toBe(3);
	});

	it.each([
		['defense', Stat.StatDefenseRating],
		['agility', Stat.StatAgility],
	])('takes points for %s', async (_name, stat) => {
		const { setBonusStats } = await openPicker(UnitStat.fromStat(stat), stat, 7);
		expect(textbox().value).toBe('7');

		textbox().value = '12';
		await act(async () => {
			fireEvent.change(textbox());
		});

		expect(setBonusStats.mock.calls[0][0].getStat(stat)).toBe(12);
	});
});
