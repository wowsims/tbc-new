import { Encounter, Target } from '@generated/proto/common';
import { describe, expect, it, vi } from 'vitest';

import { formatEncounterDuration, formatEncounterSummary } from './encounter_list';

vi.mock('@i18n/config', () => ({
	default: { t: (key: string, options?: { count?: number }) => (options?.count === undefined ? key : `${key}:${options.count}`) },
}));

const encounter = (duration: number, durationVariation = 5, targets = 1) =>
	Encounter.create({ duration, durationVariation, targets: Array.from({ length: targets }, () => Target.create()) });

describe('formatEncounterDuration', () => {
	it.each([
		[{ duration: 90, durationVariation: 10 }, '1:30 ±10s'],
		[{ duration: 300, durationVariation: null }, '5:00'],
	])('formats %#', (length, label) => {
		expect(formatEncounterDuration(length)).toBe(label);
	});
});

describe('formatEncounterSummary', () => {
	it.each([
		[encounter(180), '3:00 ±5s · settings_tab.encounter.summary_targets:1'],
		[encounter(90, 10, 3), '1:30 ±10s · settings_tab.encounter.summary_targets:3'],
		[encounter(600, 30, 0), '10:00 ±30s · settings_tab.encounter.summary_targets:1'],
	])('formats %#', (proto, summary) => {
		expect(formatEncounterSummary(proto)).toBe(summary);
	});
});
