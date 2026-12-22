import { buildRows } from '@features/character-stats/components/CharacterStats/utils/rows';
import { STAT_GROUPS } from '@features/stat-filters';
import { shownStats } from '@features/stat-filters/model/stat_filters';
import { DatabaseFilters } from '@generated/proto/ui';
import type { Player } from '@sim/player/player';
import { PlayerSpecs } from '@sim/player/specs';
import type { UnitStat } from '@sim/proto/stats';
import type { SpecDefinition } from '@sim/spec_config';
import { describe, expect, it } from 'vitest';

const modules = import.meta.glob<{ default: SpecDefinition<any> }>('./*/*/spec.ts');

const universe = STAT_GROUPS.flatMap(group => group.stats);
const keysOf = (stats: ReadonlyArray<UnitStat>) => stats.map(stat => stat.getKey());

describe.each(Object.entries(modules))('%s', (_path, load) => {
	it('gives every stat the spec displays a row while the character stats filter is unset, and a melee damage spec its crit cap', async () => {
		const config = (await load()).default;
		const playerSpec = PlayerSpecs.fromProto(config.spec);
		const player = { getPlayerSpec: () => playerSpec } as unknown as Player<any>;

		const layout = buildRows(player, shownStats(DatabaseFilters.create(), 'characterStats', { defaults: config.displayStats, universe }));

		expect(keysOf(layout.shownStats).sort()).toEqual(keysOf(config.displayStats).sort());
		expect(layout.groups.some(group => group.rows.some(row => row.kind === 'melee-crit-cap'))).toBe(playerSpec.isMeleeDpsSpec);
	});
});
