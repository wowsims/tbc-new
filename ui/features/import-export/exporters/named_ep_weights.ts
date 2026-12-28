import type { PseudoStat, Stat } from '@generated/proto/common';
import type { Player } from '@sim/player/player';
import { withAverageHitInDps } from '@sim/proto/equipped_item';
import { UnitStat } from '@sim/proto/stats';

/** The player's EP weights as a site takes them, with a weapon's average hit in its DPS. */
export const exportedEpWeights = (player: Player<any>) =>
	withAverageHitInDps(player.getEpWeights(), slot => player.getEquippedItem(slot)?.item.weaponSpeed ?? 0);

/** Each EP weight under the site's name for its stat, stats sharing a name summed. A stat without a name, or worth nothing, is left out. */
export const namedEpWeights = (player: Player<any>, stats: Record<Stat, string>, pseudoStats: Partial<Record<PseudoStat, string>>): Record<string, number> => {
	const epValues = exportedEpWeights(player);
	const namesToWeights: Record<string, number> = {};
	UnitStat.getAll().forEach(stat => {
		const statName = stat.isStat() ? stats[stat.getStat()] : (pseudoStats[stat.getPseudoStat()] ?? '');
		if (statName == '') {
			return;
		}
		const weight = epValues.getUnitStat(stat);
		if (weight == 0) {
			return;
		}

		if (namesToWeights[statName]) {
			namesToWeights[statName] += weight;
		} else {
			namesToWeights[statName] = weight;
		}
	});
	return namesToWeights;
};
