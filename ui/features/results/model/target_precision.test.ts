import i18n from '@i18n/config';
import type { SimResult } from '@sim/proto/sim_result';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import english from '../../../../assets/locales/en/translation.json';
import { finishedPrecisionLine, runningPrecisionLine, runningReadout } from './target_precision';

const run = (errorPct: number, targetErrorPct?: number) =>
	({
		request: { simOptions: targetErrorPct === undefined ? {} : { precision: { targetErrorPct } } },
		result: { errorPct, iterationsDone: 8400 },
	}) as unknown as SimResult;

describe('finishedPrecisionLine', () => {
	beforeAll(() => i18n.addResourceBundle('en', 'translation', english, true, true));
	afterAll(() => i18n.removeResourceBundle('en', 'translation'));

	it('reads the ± and the iterations of a Target ± run that reached its target', () => {
		expect(finishedPrecisionLine(run(0.2, 0.2))).toBe('±0.20% · 8,400 iterations');
	});

	it('marks a run the cap ended above its target', () => {
		expect(finishedPrecisionLine(run(0.35, 0.2))).toBe('±0.35% · cap reached · 8,400 iterations');
	});

	it('reads nothing for a fixed count', () => {
		expect(finishedPrecisionLine(run(0.2))).toBeUndefined();
	});
});

describe('runningPrecisionLine', () => {
	beforeAll(() => i18n.addResourceBundle('en', 'translation', english, true, true));
	afterAll(() => i18n.removeResourceBundle('en', 'translation'));
	const line = (precisionError: number, precisionTarget: number, unit?: string) => runningPrecisionLine({ precisionError, precisionTarget }, unit);

	it('reads the target at the decimals it was entered with, two to four, and the ± at one more', () => {
		expect(line(0.3125, 0.2)).toBe('±0.313% → 0.20%');
		expect(line(1.234, 1, 'DPS')).toBe('±1.234 → 1.00 DPS');
		expect(line(0.0141, 0.0125, 'EP')).toBe('±0.01410 → 0.0125 EP');
		expect(line(0.00512, 0.004, 'EP')).toBe('±0.0051 → 0.004 EP');
	});

	it('reads the target alone before a ±, and nothing without a target', () => {
		expect(line(0, 0.004, 'EP')).toBe('→ 0.004 EP');
		expect(line(0, 0.2)).toBe('→ 0.20%');
		expect(line(0.3, 0)).toBeUndefined();
	});
});

describe('runningReadout', () => {
	beforeAll(() => i18n.addResourceBundle('en', 'translation', english, true, true));
	afterAll(() => i18n.removeResourceBundle('en', 'translation'));
	const at = (completedIterations: number, totalIterations: number, precisionError = 0.3125, precisionTarget = 0.2) => ({
		precisionError,
		precisionTarget,
		completedIterations,
		totalIterations,
	});

	it('reads the ± against the target with power tools', () => {
		expect(runningReadout(at(500, 1000), true)).toBe('±0.313% → 0.20%');
		expect(runningReadout(at(500, 1000, 0.1234, 0.05), true, 'EP')).toBe('±0.123 → 0.05 EP');
	});

	it('reads how far the run is in whole percent without power tools, rounded down, and calculating before it has a total', () => {
		expect(runningReadout(at(500, 1000), false)).toBe('50%');
		expect(runningReadout(at(999, 1000), false)).toBe('99%');
		expect(runningReadout(at(1000, 1000), false, 'EP')).toBe('100%');
		expect(runningReadout(at(0, 0), false)).toBe('calculating');
	});

	it('reads nothing for a run with no target, with power tools or without', () => {
		expect(runningReadout(at(500, 1000, 0, 0), true)).toBeUndefined();
		expect(runningReadout(at(500, 1000, 0, 0), false)).toBeUndefined();
	});
});
