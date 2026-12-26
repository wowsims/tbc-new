// A batch constraint compares the number the stats panel shows, for every stat the picker offers: the row's first
// number, or its percent where the row is a percent with the rating it comes from in front.
import { SELECTABLE_STATS, withConstraintUnitStat } from '@features/bulk/model/gear/stat_constraint_options';
import { statDisplayString } from '@features/character-stats/components/CharacterStats/utils/stat_display';
import { PseudoStat } from '@generated/proto/common';
import { constraintStatValue, newStatConstraint } from '@sim/bulk/stat_constraints';
import type { Player } from '@sim/player/player';
import { Stats, UnitStat } from '@sim/proto/stats';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@i18n/config', () => ({ default: { t: (key: string) => (key === 'sidebar.character_stats.percent_suffix' ? '%' : key) } }));

const PLAYER = { getBaseDefense: () => 350 } as unknown as Player<any>;

// A different value in every stat and pseudo stat, so that no two of them can stand in for each other.
const filled = [...UnitStat.getAll()].reduce((stats, unitStat, i) => stats.withUnitStat(unitStat, 100 + 7 * i), new Stats());
const FINAL_STATS = filled.withPseudoStat(PseudoStat.PseudoStatBlockValueMultiplier, 1.3);

// The sheet has no row for crit reduction: its Crit Immunity row holds it against the cap.
const ROWS = SELECTABLE_STATS.filter(unitStat => !unitStat.equalsPseudoStat(PseudoStat.PseudoStatReducedCritTakenPercent));

describe('a batch stat constraint', () => {
	it.each(ROWS.map(unitStat => [unitStat.getKey(), unitStat] as const))('on %s compares the number its row shows', (_key, unitStat) => {
		const shown = statDisplayString(PLAYER, FINAL_STATS, unitStat, true);
		const percent = unitStat.isPseudoStat() ? /([\d.]+)%/.exec(shown)?.[1] : undefined;
		const compared = constraintStatValue(withConstraintUnitStat(newStatConstraint(), unitStat), FINAL_STATS.toProto());

		expect(percent === undefined ? Math.round(compared) : compared.toFixed(2)).toBe(percent ?? Number.parseInt(shown));
	});
});
