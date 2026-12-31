import type { DistributionMetrics } from '@generated/proto/api';

import { halfWidth } from './math';

/** A metric's count, sum and sum of squares over iterations, as rounds.Sums in sim/core/rounds/sums.go. */
export interface Sums {
	n: number;
	sum: number;
	sumSq: number;
}

export const NO_SUMS: Sums = { n: 0, sum: 0, sumSq: 0 };

export const mergeSums = (a: Sums, b: Sums): Sums => ({ n: a.n + b.n, sum: a.sum + b.sum, sumSq: a.sumSq + b.sumSq });

export const sumsOfMetric = ({ avg, aggregatorData }: DistributionMetrics): Sums => {
	const n = aggregatorData?.n ?? 0;
	return { n, sum: avg * n, sumSq: aggregatorData?.sumSq ?? 0 };
};

export const meanOf = (s: Sums) => s.sum / s.n;

/** Not floored at 0, as Variance in sim/core/rounds/sums.go. */
const varianceOf = (s: Sums) => {
	const mean = meanOf(s);
	return s.sumSq / s.n - mean * mean;
};

export const stdevOf = (s: Sums) => Math.sqrt(Math.max(0, varianceOf(s)));

export const halfWidthOf = (z: number, s: Sums) => halfWidth(z, stdevOf(s), s.n);

export const ceilDiv = (a: number, b: number) => Math.ceil(a / b);
