import { BUFFS_CONFIG, DEBUFFS_CONFIG, PARTY_BUFFS_CONFIG } from '@features/settings/model/buffs_debuffs';
import { type PickerStatOptions, relevantStatOptions, statOptionScope } from '@features/settings/model/stat_options';
import type { SpecDefinition } from '@sim/spec_config';
import { fakeHost } from '@testing/sim/fake_host';
import { describe, expect, it } from 'vitest';

const modules = import.meta.glob<{ default: SpecDefinition<any> }>('./*/*/spec.ts');

const sections: Array<[string, Array<PickerStatOptions>]> = [
	['buffs', BUFFS_CONFIG as Array<PickerStatOptions>],
	['party buffs', PARTY_BUFFS_CONFIG as Array<PickerStatOptions>],
	['debuffs', DEBUFFS_CONFIG as Array<PickerStatOptions>],
];

describe.each(Object.entries(modules))('%s', (_path, load) => {
	it.each(sections)('has filter defaults that cover the %s the spec shows', async (_section, options) => {
		const config = (await load()).default;
		const { defaults } = statOptionScope(options, config);
		const shown = new Set(defaults.map(stat => stat.getStat()));
		const listed = (list: ReadonlyArray<unknown>, option: PickerStatOptions) =>
			list.includes(option.config) || option.stats.some(stat => list.includes(stat));

		const byDefaults = options.filter(
			option =>
				(!option.stats.length || option.stats.some(stat => shown.has(stat)) || config.includeBuffDebuffInputs.includes(option.config)) &&
				!listed(config.excludeBuffDebuffInputs, option),
		);

		const labels = (list: Array<PickerStatOptions>) => list.map(option => options.indexOf(option));
		expect(labels(byDefaults)).toEqual(labels(relevantStatOptions(options, fakeHost({ individualConfig: config }))));
	});
});
