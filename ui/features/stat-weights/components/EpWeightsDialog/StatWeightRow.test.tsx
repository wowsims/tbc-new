import type { StatWeightsResult } from '@generated/proto/api';
import { Class, PseudoStat, Stat } from '@generated/proto/common';
import i18n from '@i18n/config';
import * as Mechanics from '@sim/constants/mechanics';
import type { Player } from '@sim/player/player';
import { Stats, UnitStat } from '@sim/proto/stats';
import { StatWeightActionSettings } from '@sim/settings/stat_weight_settings';
import { createSimStore } from '@sim/state/sim_store';
import { stDevToConf90 } from '@sim/utils/math';
import { act, fireEvent, render } from '@testing-library/react';
import { Table } from '@ui-kit/Table';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import english from '../../../../../assets/locales/en/translation.json';
import { emptyStatWeightsResult } from '../../model/ep_math';
import { StatWeightRow } from './StatWeightRow';

const AGILITY = UnitStat.fromStat(Stat.StatAgility);

// The settings are the real class on a real store. The player only answers what the row reads.
const setup = (editResult: (result: StatWeightsResult) => void = () => {}, stat: UnitStat = AGILITY) => {
	const store = createSimStore();
	const storage = new Map<string, string>();
	const player = {
		storeKey: 0,
		sim: {
			store,
			env: { storage: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) } },
		},
		playerClass: { classID: Class.ClassWarrior },
		getClass: () => Class.ClassWarrior,
		getEpWeights: () => new Stats(),
		setEpWeights: () => {},
	} as unknown as Player<any>;
	const settings = new StatWeightActionSettings(player, 'stat-weight-row-test');

	const result = emptyStatWeightsResult();
	AGILITY.setProtoValue(result.dps!.weights!, 1.9);
	AGILITY.setProtoValue(result.dps!.epValues!, 0.79);
	editResult(result);

	const view = render(
		<Table>
			<tbody>
				<StatWeightRow
					stat={stat}
					result={result}
					epRatios={[1, 0, 0, 0, 0, 0]}
					epWeights={new Stats()}
					settings={settings}
					player={player}
					isReferenceStat={() => false}
					includable
					showThreatMetrics={false}
					displayMetrics={{ damage: true, healing: false, threat: false }}
				/>
			</tbody>
		</Table>,
	);
	return { ...view, settings };
};

describe('StatWeightRow', () => {
	it('names its toggle and its EP field by the stat', () => {
		const { getByRole } = setup();
		const name = AGILITY.getFullName(Class.ClassWarrior);

		expect(getByRole('checkbox', { name: `${i18n.t('sidebar.buttons.stat_weights.modal.column_headers.update')} ${name}` })).toBeTruthy();
		expect(getByRole('textbox', { name })).toBeTruthy();
	});

	it('switches its cells to N/A when its stat is toggled out after a result, and back when toggled in, from the same result', () => {
		const { container, settings } = setup();
		const epCell = () => container.querySelector('[data-column-type="ep"] [data-testid="results-avg"]')!;
		const toggle = () => container.querySelector('[data-testid="swcalc-include-toggle"] [data-testid="boolean-picker-input"]')!;
		expect(epCell().textContent).toBe('0.79');

		act(() => {
			fireEvent.click(toggle());
		});
		expect(settings.isStatExcludedFromCalc(Stat.StatAgility)).toBe(true);
		expect(container.querySelectorAll('[data-notapplicable]')).toHaveLength(2);

		act(() => {
			fireEvent.click(toggle());
		});
		expect(settings.isStatExcludedFromCalc(Stat.StatAgility)).toBe(false);
		expect(container.querySelector('[data-notapplicable]')).toBeNull();
		expect(epCell().textContent).toBe('0.79');
	});

	it('leaves a weapon speed row out with its weapon DPS row, and locks its toggle', () => {
		const { container, settings } = setup(undefined, UnitStat.fromPseudoStat(PseudoStat.PseudoStatMainHandWeaponSpeed));
		const toggle = container.querySelector('[data-testid="swcalc-include-toggle"] [data-testid="boolean-picker-input"]') as HTMLButtonElement;
		expect(toggle.getAttribute('aria-checked')).toBe('true');
		expect(toggle.hasAttribute('disabled') || toggle.hasAttribute('data-disabled')).toBe(true);

		act(() => settings.setStatExcluded(UnitStat.fromPseudoStat(PseudoStat.PseudoStatMainHandDps), true));
		expect(toggle.getAttribute('aria-checked')).toBe('false');
	});

	describe('with the locale loaded', () => {
		beforeAll(() => {
			i18n.addResourceBundle('en', 'translation', english, true, true);
		});
		afterAll(() => {
			i18n.removeResourceBundle('en', 'translation');
		});

		const helpText = (stat: UnitStat, stepBelow = 0, stepAbove = 0) => {
			const view = setup(result => {
				result.stepBelow = new Stats().withUnitStat(stat, stepBelow).toProto();
				result.stepAbove = new Stats().withUnitStat(stat, stepAbove).toProto();
			}, stat);
			const text = view.queryByRole('button')?.getAttribute('aria-label');
			view.unmount();
			return text;
		};

		it('has no help icon before a run', () => {
			expect(helpText(UnitStat.fromStat(Stat.StatMeleeHitRating))).toBeUndefined();
			expect(helpText(AGILITY)).toBeUndefined();
			expect(helpText(UnitStat.fromStat(Stat.StatDefenseRating))).toBeUndefined();
		});

		it('gives only the step the sim moved the stat, in the unit its row is shown in', () => {
			expect(helpText(UnitStat.fromStat(Stat.StatMeleeCritRating), -10, 10)).toBe('Simulated step: ±10');
			expect(helpText(UnitStat.fromStat(Stat.StatMeleeHitRating), 0, 10)).toBe('Simulated step: +10');
			expect(helpText(UnitStat.fromPseudoStat(PseudoStat.PseudoStatRangedCritPercent), -0.5, 0.5)).toBe('Simulated step: ±0.5%');
			// A school's hit is weighed per spell hit rating point.
			const onePercent = Mechanics.SPELL_HIT_RATING_PER_HIT_PERCENT;
			expect(helpText(UnitStat.fromPseudoStat(PseudoStat.PseudoStatSchoolHitPercentFire), -10 / onePercent, 10 / onePercent)).toBe('Simulated step: ±10');
			expect(helpText(UnitStat.fromPseudoStat(PseudoStat.PseudoStatMainHandDps), -5, 5)).toBe('Simulated step: ±5');
			// Both sides of a weapon speed row run at the one speed.
			expect(helpText(UnitStat.fromPseudoStat(PseudoStat.PseudoStatMainHandWeaponSpeed), -1.1, -1.1)).toBe('Simulated step: -1.1');
			expect(helpText(UnitStat.fromPseudoStat(PseudoStat.PseudoStatMainHandWeaponSpeed), 0.8, 0.8)).toBe('Simulated step: +0.8');
		});
	});

	it("sizes the ± by the stat's own sample count, and shows none when the result has none", () => {
		const epInterval = (container: HTMLElement) => container.querySelector('[data-column-type="ep"]')!.textContent;
		const withStdev = (result: StatWeightsResult) => AGILITY.setProtoValue(result.dps!.epValuesStdev!, 6);

		const counted = setup(result => {
			withStdev(result);
			result.sampleCounts = new Stats().withStat(Stat.StatAgility, 500).toProto();
		});
		expect(epInterval(counted.container)).toContain(`(${stDevToConf90(6, 500).toFixed(2)})`);
		counted.unmount();

		const uncounted = setup(withStdev);
		expect(epInterval(uncounted.container)).toBe('0.79');
	});
});
