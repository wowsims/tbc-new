import { getItem } from '../model/engine/items';
import type { PlayerStatsObservation } from '../model/engine/seams/sim-runner';
import type { EpWeights } from '../model/engine/stats';
import { epScore } from '../model/engine/stats';

export const statsOnlyItemEp =
	(weights: EpWeights) =>
	(itemId: number): number =>
		epScore(getItem(itemId)?.stats ?? [], weights);

export const zeroHitStats = (): Promise<PlayerStatsObservation> => Promise.resolve({ stats: [], pseudoStats: new Array<number>(25).fill(0) });
