import { BUFFS_CONFIG, DEBUFFS_CONFIG, DEBUFFS_MISC_CONFIG, PARTY_BUFFS_CONFIG } from '@features/settings/model/buffs_debuffs';
import { type PickerStatOptions, relevantStatOptions, statOptionScope } from '@features/settings/model/stat_options';
import { shownStats } from '@features/stat-filters/model/stat_filters';
import type { Stat } from '@generated/proto/common';
import { DatabaseFilters } from '@generated/proto/ui';
import type { IndividualSimUIConfig, SpecDefinition } from '@sim/spec_config';
import { describe, expect, it } from 'vitest';

const modules = import.meta.glob<{ default: SpecDefinition<any> }>('./*/*/spec.ts');

const sections: Array<[string, Array<PickerStatOptions>]> = [
	['buffs', BUFFS_CONFIG as Array<PickerStatOptions>],
	['party buffs', PARTY_BUFFS_CONFIG as Array<PickerStatOptions>],
	['debuffs', DEBUFFS_CONFIG as Array<PickerStatOptions>],
	['misc debuffs', DEBUFFS_MISC_CONFIG as Array<PickerStatOptions>],
];

// What a spec lists with no filter: the options of the stats it displays, weighs or includes, and the ones without a
// stat, less those it excludes.
const listedBySpec = (options: Array<PickerStatOptions>, config: IndividualSimUIConfig<any>) => {
	const displayed: Array<Stat> = config.displayStats.filter(stat => stat.hasRootStat()).map(stat => stat.getRootStat());
	const listed = (list: ReadonlyArray<unknown>, option: PickerStatOptions) => list.includes(option.config) || option.stats.some(stat => list.includes(stat));
	return options.filter(
		option =>
			(!option.stats.length ||
				option.stats.some(stat => displayed.includes(stat) || config.epStats.includes(stat)) ||
				listed(config.includeBuffDebuffInputs, option)) &&
			!listed(config.excludeBuffDebuffInputs, option),
	);
};

describe.each(Object.entries(modules))('%s', (_path, load) => {
	it.each(sections)('offers the %s the spec lists while the filter is unset', async (_section, options) => {
		const config = (await load()).default;
		const shown = shownStats(DatabaseFilters.create(), 'buffs', statOptionScope(options, config)).map(stat => stat.getStat());
		const offered = relevantStatOptions(options, config, new Set(shown)).filter(option => !option.config.keptBy);

		const positions = (list: Array<PickerStatOptions>) => list.map(option => options.indexOf(option));
		expect(positions(offered)).toEqual(positions(listedBySpec(options, config)));
	});
});
