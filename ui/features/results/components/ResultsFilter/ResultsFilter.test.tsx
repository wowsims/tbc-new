import i18n from '@i18n/config';
import { describe, expect, it, vi } from 'vitest';

import type { SimResultData } from '../../model/result_data';
import { ALL_UNITS, hasTarget, simResultFilter, targetOptions } from './utils';

const resultWith = (...targets: Array<{ index: number }>) =>
	({
		result: { raidMetrics: { parties: [] } },
		getRaidIndexedPlayers: () => [],
		getTargets: () => targets,
		getTargetWithEncounterIndex: (index: number) => targets.find(target => target.index === index) ?? null,
	}) as never as SimResultData['result'];

// A healer in raid slot 0 and nine target dummies after it. Unit indexes count the encounter target
// first, so the healer is unit 1 and the dummies units 2-10. The result's player list leaves the
// dummies out. Only the raw party metrics carry them, under the names the sim gives them.
const HEALER_INDEX = 1;
const healerMetrics = { name: 'Healer', unitIndex: HEALER_INDEX, pets: [{ name: 'Wolf', unitIndex: 11, pets: [] }] };
const dummyMetrics = Array.from({ length: 9 }, (_, i) => ({ name: `Target Dummy ${i + 1}`, unitIndex: HEALER_INDEX + 1 + i, pets: [] }));

const healingResultWith = (heals: Array<{ unitIndex: number; healing: number; shielding: number }>) =>
	({
		result: {
			raidMetrics: {
				parties: [{ players: [healerMetrics, ...dummyMetrics.slice(0, 4)] }, { players: dummyMetrics.slice(4) }],
			},
		},
		getRaidIndexedPlayers: () => [
			{
				spec: { isHealingSpec: true },
				unitIndex: HEALER_INDEX,
				getPlayerAndPetActions: () => [
					{
						targets: heals.map(({ unitIndex, healing, shielding }) => ({ data: { unitIndex }, healing: healing + shielding, shielding })),
					},
				],
			},
		],
		getTargets: () => [{ index: 0 }],
		getTargetWithEncounterIndex: () => null,
	}) as never as SimResultData['result'];

describe('the filter the pane emits', () => {
	it('is a null target for all units and the index otherwise', () => {
		expect(simResultFilter(ALL_UNITS)).toEqual({ target: null });
		expect(simResultFilter(0)).toEqual({ target: 0 });
		expect(simResultFilter(3)).toEqual({ target: 3 });
	});

	it('knows a target the run no longer has', () => {
		const result = resultWith({ index: 0 }, { index: 1 });

		expect(hasTarget(result, ALL_UNITS)).toBe(true);
		expect(hasTarget(result, 1)).toBe(true);
		expect(hasTarget(result, 2)).toBe(false);
	});
});

describe('healing target options', () => {
	it('labels the healer separately and numbers targets that received healing or shielding', () => {
		const result = healingResultWith([
			{ unitIndex: 1, healing: 20, shielding: 0 },
			{ unitIndex: 2, healing: 50, shielding: 0 },
			{ unitIndex: 4, healing: 0, shielding: 35 },
			{ unitIndex: 6, healing: 0, shielding: 0 },
		]);

		expect(targetOptions(result).map(option => [option.value, option.label])).toEqual([
			[ALL_UNITS, 'results_tab.details.all_targets'],
			[0, 'results_tab.details.target_number'],
			[1, 'results_tab.details.healer_target'],
			[2, 'results_tab.details.heal_target_number'],
			[4, 'results_tab.details.heal_target_number'],
		]);
	});

	it('numbers a heal target as the rotation does when an earlier dummy got no healing', () => {
		const t = vi.spyOn(i18n, 't');
		targetOptions(
			healingResultWith([
				{ unitIndex: 3, healing: 20, shielding: 0 },
				{ unitIndex: 7, healing: 50, shielding: 0 },
			]),
		);
		expect(t).toHaveBeenCalledWith('results_tab.details.heal_target_number', { number: 2 });
		expect(t).toHaveBeenCalledWith('results_tab.details.heal_target_number', { number: 6 });
		t.mockRestore();
	});

	it('labels a healed friendly unit that is not a target dummy by its name', () => {
		const result = healingResultWith([{ unitIndex: 11, healing: 30, shielding: 0 }]);

		expect(targetOptions(result).find(option => option.value === 11)?.label).toBe('Wolf');
	});

	it('recognizes healed dummies as valid targets after a run', () => {
		const result = healingResultWith([{ unitIndex: 3, healing: 25, shielding: 0 }]);

		expect(hasTarget(result, 3)).toBe(true);
		expect(hasTarget(result, 2)).toBe(false);
	});
});
