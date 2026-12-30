import { Stat } from '@generated/proto/common';

export { Stat };

export function statAt(stats: readonly number[], stat: Stat): number {
	return stats[stat] ?? 0;
}

export type EpWeights = Readonly<Record<string, number>> | readonly number[];

export function epScore(stats: readonly number[], weights: EpWeights): number {
	if (Array.isArray(weights)) {
		let total = 0;
		for (let i = 0; i < weights.length; i++) {
			total += (stats[i] ?? 0) * (weights[i] ?? 0);
		}
		return total;
	}
	let total = 0;
	for (const [k, w] of Object.entries(weights)) {
		total += (stats[Number(k)] ?? 0) * w;
	}
	return total;
}
