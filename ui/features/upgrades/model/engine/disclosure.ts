import type { GemRecolor } from './meta-repair';
import type { SimOrderName } from './slots';
import type { ContentPhase } from './types';

export type Assumptions = {
	maxPhase: ContentPhase;
	seeds: number[];
	iterations: number;
};

export type RunNote = {
	field: string;
	detail: string;
	slot?: SimOrderName;
	error?: string;
};

export function notesFromMetaRepair(recolors: readonly GemRecolor[]): RunNote[] {
	if (recolors.length === 0) return [];
	return [
		{
			field: 'Meta gem',
			detail:
				`Your meta gem was not active, so the ranking swapped ${
					recolors.length === 1 ? '1 gem' : `${recolors.length} gems`
				} in its own copy of your gear to turn it on; your gear itself was not changed.\n` +
				`swaps: ${recolors.map(s => `gem ${s.from} -> gem ${s.to} on item ${s.itemId}`).join(', ')}`,
		},
	];
}
