import { Database } from '@sim/proto/database';

import type { PoolEntry } from './pool';
import type { SimItemSpec } from './slots';
import { epScore, type EpWeights } from './stats';

export function withCandidateSuffixes(entries: readonly PoolEntry[], equipment: readonly SimItemSpec[], epWeights: EpWeights): PoolEntry[] {
	return entries.map(entry => {
		const options = Database.getSync().getItemById(entry.itemId)?.randomSuffixOptions ?? [];
		if (options.length === 0) return entry;
		const worn = equipment.find(spec => spec.id === entry.itemId);
		const suffixId = worn ? worn.randomSuffix : bestSuffix(options, epWeights);
		const suffix = suffixId ? Database.getSync().getRandomSuffixById(suffixId) : undefined;
		if (!suffix) return entry;
		return { ...entry, randomSuffix: suffix.id, name: `${entry.name} ${suffix.name}` };
	});
}

function bestSuffix(options: readonly number[], epWeights: EpWeights): number | undefined {
	let best: number | undefined;
	let bestEp = 0;
	for (const id of options) {
		const suffix = Database.getSync().getRandomSuffixById(id);
		if (!suffix) continue;
		const ep = epScore(suffix.stats, epWeights);
		if (ep > bestEp) {
			best = id;
			bestEp = ep;
		}
	}
	return best;
}
