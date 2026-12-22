import { BulkStatConstraint, BulkStatConstraintOp } from '@generated/proto/api';
import { Class, PseudoStat, Stat } from '@generated/proto/common';
import type { Player } from '@sim/player/player';
import { patchBulkState, seedBulkSettings } from '@sim/settings/bulk_settings';
import type { IndividualSimHost } from '@sim/sim_host';
import { createSimStore } from '@sim/state/sim_store';

/** A crit immunity and a fire resistance constraint, as a tank sets them for a raid. */
export const tankStatConstraints = (): BulkStatConstraint[] => [
	BulkStatConstraint.create({
		unitStat: { oneofKind: 'pseudoStat', pseudoStat: PseudoStat.PseudoStatReducedCritTakenPercent },
		op: BulkStatConstraintOp.BulkStatConstraintOpGreaterThanOrEqual,
		value: 5.6,
	}),
	BulkStatConstraint.create({
		unitStat: { oneofKind: 'stat', stat: Stat.StatFireResistance },
		op: BulkStatConstraintOp.BulkStatConstraintOpGreaterThan,
		value: 175,
	}),
];

/** A warrior's host over a real store, whose batch holds `constraints`, so the rows stay editable. */
export const makeStatConstraintsHost = (constraints: BulkStatConstraint[] = tankStatConstraints()): IndividualSimHost<any> => {
	const player = { sim: { store: createSimStore() }, storeKey: 0, getClass: () => Class.ClassWarrior } as unknown as Player<any>;
	seedBulkSettings(player);
	patchBulkState(player, { statConstraints: constraints });
	return { player, sim: player.sim } as unknown as IndividualSimHost<any>;
};
