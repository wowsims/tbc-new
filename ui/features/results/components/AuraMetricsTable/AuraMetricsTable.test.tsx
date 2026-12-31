import type { AuraMetrics } from '@sim/proto/sim_result';
import { render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { SimResultData } from '../../model/result_data';
import { AuraMetricsTable } from './AuraMetricsTable';

let result: SimResultData | null = null;

vi.mock('../../hooks/useSimResult', () => ({ useSimResult: () => result }));
vi.mock('../MetricsTable/MetricsActionCell', () => ({
	MetricsActionCell: ({ name, useBuffAura }: { name: string; useBuffAura?: boolean }) => <span data-buff-aura={String(!!useBuffAura)}>{name}</span>,
}));

const aura = (name: string, uptimePercent: number, isPet = false) =>
	({
		name,
		uptimePercent,
		averageProcs: 1,
		ppm: 1,
		unit: { isPet, petActionId: null },
		data: { uptimeSecondsAvg: uptimePercent },
		resultData: {},
		actionId: { name, toStringIgnoringTag: () => name, withoutTag: () => ({ name, toStringIgnoringTag: () => name }) },
	}) as unknown as AuraMetrics;

const playerResult = (auras: Array<AuraMetrics>, petAuras: Array<AuraMetrics> = []) =>
	({
		filter: {},
		result: { getRaidIndexedPlayers: () => [{ auras, pets: [{ auras: petAuras }] }] },
	}) as unknown as SimResultData;

const debuffResult = (auras: Array<AuraMetrics>) =>
	({
		filter: {},
		result: { getDebuffMetrics: () => auras },
	}) as unknown as SimResultData;

const rowNames = (container: HTMLElement) => [...container.querySelectorAll<HTMLTableRowElement>('tbody tr')].map(row => row.cells[0].textContent);

describe('AuraMetricsTable', () => {
	beforeEach(() => {
		result = null;
	});

	it('opens sorted by uptime descending', () => {
		result = playerResult([aura('Recklessness', 12), aura('Bloodbath', 40)]);
		const { container } = render(<AuraMetricsTable useDebuffs={false} />);
		expect(rowNames(container)).toEqual(['Bloodbath', 'Recklessness']);
	});

	it("drops a pet's aura from the player list but keeps it under that pet's own group", () => {
		result = playerResult([aura('Recklessness', 12), aura('Pet Only', 90, true)], [aura('Frenzy', 80, true), aura('Bite', 70, true)]);
		const { container } = render(<AuraMetricsTable useDebuffs={false} />);

		expect(rowNames(container)).toEqual(['Recklessness', 'Frenzy', 'Frenzy', 'Bite']);
		expect(container.querySelectorAll('[data-parent]')).toHaveLength(1);
		expect(container.querySelectorAll('[data-child]')).toHaveLength(2);
	});

	it('reads the debuff list rather than the player when the flag is set', () => {
		result = debuffResult([aura('Weakened Blows', 55)]);
		const { container } = render(<AuraMetricsTable useDebuffs={true} />);
		expect(rowNames(container)).toEqual(['Weakened Blows']);
	});
});
