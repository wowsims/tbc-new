export const PAIRED_REPLICATE_TOP_N = 8;

export const DEFAULT_SEED_COUNT = 5;

export function isReplicable(row: { readonly belowCutoff: boolean; readonly simmed?: false }): boolean {
	return !row.belowCutoff && row.simmed !== false;
}

export class DegenerateSeedsError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'DegenerateSeedsError';
	}
}

export function usesPairedReplication(seeds: readonly number[]): boolean {
	return seeds.length > 1;
}

export function assertDistinctSeeds(seeds: readonly number[]): void {
	if (!usesPairedReplication(seeds)) return;
	const seen = new Set<number>();
	const repeated = new Set<number>();
	for (const seed of seeds) {
		if (seen.has(seed)) repeated.add(seed);
		seen.add(seed);
	}
	if (repeated.size > 0) {
		const list = [...repeated].sort((a, b) => a - b).join(', ');
		throw new DegenerateSeedsError(
			`seeds must be distinct to measure a spread: ${list} repeated in [${seeds.join(', ')}]. ` +
				`Two runs from the same seed give identical results, so a repeated seed adds no ` +
				`spread and makes the standard error look smaller than it is.`,
		);
	}
}

export function assertUsableSeeds(seeds: readonly number[], iterations: number): void {
	assertDistinctSeeds(seeds);
	if (!usesPairedReplication(seeds)) return;
	const ordered = [...seeds].sort((a, b) => a - b);
	for (let i = 1; i < ordered.length; i += 1) {
		const lo = ordered[i - 1]!;
		const hi = ordered[i]!;
		const gap = hi - lo;
		if (gap >= iterations) continue;
		throw new DegenerateSeedsError(
			`seeds must be at least ${iterations} apart to be independent replicates: ` +
				`${lo} and ${hi} are ${gap} apart in [${seeds.join(', ')}]. ` +
				`A run of N iterations from seed S reseeds each iteration from S to S+N-1, ` +
				`so these two runs share ${iterations - gap} of their ${iterations} iterations' seeds ` +
				`and their spread measures that overlap, not simulation noise.`,
		);
	}
}

export function replicateSeeds(base: number, count: number, iterations: number): number[] {
	return Array.from({ length: count }, (_, k) => base + k * iterations);
}

export function pairedReplicateSe(deltas: readonly number[]): number {
	if (deltas.length < 2) {
		throw new Error(`paired-replicate SE needs at least two deltas, got ${deltas.length}`);
	}
	const n = deltas.length;
	const mean = deltas.reduce((sum, d) => sum + d, 0) / n;
	const variance = deltas.reduce((sum, d) => sum + (d - mean) ** 2, 0) / (n - 1);
	return Math.sqrt(variance) / Math.sqrt(n);
}
