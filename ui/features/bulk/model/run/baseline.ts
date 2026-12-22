// What a Drops run compares against: the worn gear with the gems Suggest Gems would put in it, so the baseline and
// each drop's sets are gemmed under the same rules.
import { suggestGems } from '@features/reforge/model/reforge_optimizer';
import type { BulkStatConstraint } from '@generated/proto/api';
import type { BulkBaselineGems } from '@sim/bulk/types';
import { throwIfAborted } from '@sim/bulk/utils';
import type { Player } from '@sim/player/player';
import type { Gear } from '@sim/proto/gear';
import type { ReforgeOptimizeConfig } from '@sim/sim';

export interface DropsBaseline {
	gear: Gear;
	gems: BulkBaselineGems;
}

/**
 * Regems `config.gear` under the batch's stat constraints. If no gems meet them, it solves once more without, and if a
 * solve fails, the worn gems stay. The worn gear itself never changes.
 */
export const solveDropsBaseline = async (
	player: Player<any>,
	config: ReforgeOptimizeConfig,
	statConstraints: BulkStatConstraint[],
	abortSignal: AbortSignal,
): Promise<DropsBaseline> => {
	const solve = (constraints: BulkStatConstraint[]) => suggestGems(player.sim, player, { ...config, statConstraints: constraints });
	try {
		const constrained = await solve(statConstraints);
		throwIfAborted(abortSignal);
		if (constrained) return { gear: constrained, gems: 'regemmed' };
		const unconstrained = await solve([]);
		throwIfAborted(abortSignal);
		if (unconstrained) return { gear: unconstrained, gems: 'regemmed_unconstrained' };
	} catch (error) {
		// A cancelled solve reports an error too, and it must not start the batch on the worn gems.
		throwIfAborted(abortSignal);
		console.warn('[Bulk Sim] Suggest Gems failed for the worn gear.', error);
	}
	return { gear: config.gear, gems: 'failed' };
};
