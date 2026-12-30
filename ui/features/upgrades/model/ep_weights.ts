import type { Stats } from '@sim/proto/stats';

const nonZeroByIndex = (values: readonly number[]): Record<string, number> =>
	Object.fromEntries(values.flatMap((weight, index) => (weight === 0 ? [] : [[String(index), weight]])));

export function epWeightRecord(epWeights: Stats): Record<string, number> {
	return nonZeroByIndex(epWeights.toProto().stats);
}
