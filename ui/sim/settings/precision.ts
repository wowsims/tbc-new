import type { SimOptions, StatSweepRequest, StatWeightsRequest } from '@generated/proto/api';
import { PrecisionMode as SavedPrecisionMode, type SavedStatWeightSettings } from '@generated/proto/ui';

import type { PrecisionMode, SimSettingsSlice } from '../state/sim_store';
import { ROUND_FLOOR_ITERATIONS } from '../wasm/rounds_constants_auto_gen';

export type PrecisionSettings = Pick<SimSettingsSlice, 'precisionMode' | 'iterations' | 'target' | 'maxIterationMultiplier'>;

// The most a request's int32 iterations hold.
export const MAX_ITERATIONS = 2 ** 31 - 1;

/** Whether a sim runs Target ±: it has a precision, as IsPrecisionRun in sim/core/precision.go reads it. */
export const isPrecisionRun = (simOptions?: SimOptions) => !!simOptions?.precision;

/**
 * A Target ± run's cap, as simMaxIterations in sim/core/precision.go: Max thousand iterations. Without a Max, the
 * request's iterations, where a request without the field carries its cap. With neither, the int32 range.
 */
export const simMaxIterations = ({ iterations, precision }: SimOptions) => {
	const multiplier = precision?.maxIterationMultiplier ?? 0;
	if (multiplier > 0) return Math.min(multiplier * ROUND_FLOOR_ITERATIONS, MAX_ITERATIONS);
	return iterations > 0 ? iterations : MAX_ITERATIONS;
};

export const isStatWeightsPrecisionRun = (request: StatWeightsRequest) => !!request.target;

export const isStatSweepPrecisionRun = (request: StatSweepRequest) => !!request.target;

/** Whether a run can start at `precision`: Target ± needs a target above 0. */
export const precisionRunnable = ({ precisionMode, target }: PrecisionSettings) => precisionMode !== 'target' || target > 0;

/** `unset` stands in for settings saved with no mode. */
export const precisionModeFromProto = (saved: SavedPrecisionMode, unset: PrecisionMode): PrecisionMode => {
	if (saved === SavedPrecisionMode.PrecisionModeUnknown) return unset;
	return saved === SavedPrecisionMode.PrecisionModeTarget ? 'target' : 'iterations';
};

export const precisionModeToProto = (mode: PrecisionMode): SavedPrecisionMode =>
	mode === 'target' ? SavedPrecisionMode.PrecisionModeTarget : SavedPrecisionMode.PrecisionModeIterations;

// The fields the saved stat weights and stat sweep settings share.
type SavedPrecision = Pick<SavedStatWeightSettings, 'precisionMode' | 'iterations' | 'targetCi' | 'maxIterationMultiplier'>;

// Proto3 cannot tell an unset field from 0. Saved precision always carries its mode, so settings without one were saved
// before the precision fields and read as the defaults. A zero target reads as the default too.
export const precisionFromProto = (saved: SavedPrecision, defaults: PrecisionSettings): PrecisionSettings =>
	saved.precisionMode === SavedPrecisionMode.PrecisionModeUnknown
		? { ...defaults }
		: {
				precisionMode: precisionModeFromProto(saved.precisionMode, defaults.precisionMode),
				iterations: saved.iterations,
				target: saved.targetCi || defaults.target,
				maxIterationMultiplier: saved.maxIterationMultiplier,
			};

export const precisionToProto = ({ precisionMode, iterations, target, maxIterationMultiplier }: PrecisionSettings): SavedPrecision => ({
	precisionMode: precisionModeToProto(precisionMode),
	iterations,
	targetCi: target,
	maxIterationMultiplier,
});
