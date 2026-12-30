import { promisePool } from './promise-pool';
import type { RaidSimRequest, SimObservation, SimRunOpts } from './seams/sim-runner';
import { type BuildFailure, errorText, isBuildFailure } from './set-less-copies';
import type { SimCounter } from './sim-calls';

export type SetScreenMode = 'off' | 'on';

export type ScreenOnRule = {
	measure: 'M2';
	iterations: number;
	keep: number;
	bandC: number;
	dropExactZero: boolean;
	sigmaBoundScale: number;
};

export const SCREEN_ON_RULE = {
	measure: 'M2',
	iterations: 300,
	keep: 2,
	bandC: 1,
	dropExactZero: true,
	sigmaBoundScale: 1,
} as const;

export type ScreenReason = 'exact-zero' | 'readings-absent' | 'below-zero' | 'top-k' | 'band' | 'outside-band';

export type SetScreenOnSet = {
	setId: number;
	worn: number;
	reach: number;
	addedPieceIds: number[];
	pair: { dps?: number; pairedSe?: number };
	bestStats?: number;
	measure?: number;
	kept: boolean;
	reason: ScreenReason;
};

export type SetScreen = {
	mode: 'on';
	seed: number;
	iterations: number;
	rule: Readonly<ScreenOnRule>;
	sigma?: number;
	sets: SetScreenOnSet[];
	simmed: number;
	fromStore: number;
};

export type ScreenGear = {
	added: ReadonlyArray<{ slotIndex: number; itemId: number }>;
	requestsFor: (copiesList: Array<{ setKept: number[]; setLess: number[] }>) => Promise<Array<RaidSimRequest | BuildFailure | undefined>>;
};

export type SetScreenInput = {
	sets: ReadonlyArray<{ setId: number; worn: number; reach: number }>;
	gearAt: (setId: number, threshold: number) => ScreenGear | undefined;
	runSimAt: (request: RaidSimRequest, opts: SimRunOpts) => Promise<{ observation: SimObservation; fromStore: boolean } | { simError: unknown }>;
	seed: number;
	signal?: AbortSignal;
	onSimFailed?: (setId: number, error: string) => void;
	onRequestNotBuilt?: (setId: number, error: string) => void;
	concurrency?: number;
};

export type SetScreenOnInput = SetScreenInput & {
	estimatedDeltaAt: (setId: number, threshold: number) => number | undefined;
	baselineStdev: number;
};

function screenGear(input: Pick<SetScreenInput, 'gearAt'>, setId: number, reach: number) {
	const gear = input.gearAt(setId, reach);
	const added = gear ? [...gear.added].sort((a, b) => a.slotIndex - b.slotIndex) : [];
	return { gear, added, slots: added.map(p => p.slotIndex) };
}

function countSimmer(
	input: Pick<SetScreenInput, 'runSimAt' | 'seed' | 'signal' | 'onSimFailed' | 'onRequestNotBuilt'>,
	setId: number,
	worn: number,
	gear: ScreenGear | undefined,
	slots: readonly number[],
	counter: SimCounter,
	counts: readonly number[],
): (k: number, iterations: number) => Promise<SimObservation | undefined> {
	const copiesAt = (k: number) => ({
		setKept: slots.slice(0, k),
		setLess: slots.slice(k),
	});
	let requests: Promise<Array<RaidSimRequest | BuildFailure | undefined>> | undefined;
	return async (k, iterations) => {
		if (!gear) return undefined;
		const what = `[upgrades] set screen: set ${setId} at ${worn + k} pieces, ${iterations} iterations, not measured`;
		requests ??= gear.requestsFor(counts.map(copiesAt));
		const index = counts.indexOf(k);
		if (index < 0) throw new Error(`${what}: count ${k} is not a screened count`);
		const request = (await requests)[index];
		if (request === undefined) return undefined;
		if (isBuildFailure(request)) {
			if (!input.signal?.aborted) {
				console.warn(what, request.buildError);
				input.onRequestNotBuilt?.(setId, request.buildError);
			}
			return undefined;
		}
		const outcome = await input.runSimAt(request, {
			seed: input.seed,
			iterations,
			saveAllValues: true,
		});
		if ('simError' in outcome) {
			counter.simmed += 1;
			if (!input.signal?.aborted) {
				console.warn(what, outcome.simError);
				input.onSimFailed?.(setId, errorText(outcome.simError));
			}
			return undefined;
		}
		if (outcome.fromStore) counter.fromStore += 1;
		else counter.simmed += 1;
		return outcome.observation;
	};
}

export async function runSetScreenOn(input: SetScreenOnInput): Promise<SetScreen> {
	const rule = SCREEN_ON_RULE;
	const iterations = rule.iterations;
	const counter: SimCounter = { simmed: 0, fromStore: 0 };
	const sets = [...input.sets].sort((a, b) => a.setId - b.setId).filter(({ worn, reach }) => reach - worn >= 2);
	const screened = await promisePool(
		sets.map(set => async () => {
			const notes: Array<() => void> = [];
			const reading = await screenOneSet(
				{
					...input,
					onSimFailed: (setId, error) => notes.push(() => input.onSimFailed?.(setId, error)),
					onRequestNotBuilt: (setId, error) => notes.push(() => input.onRequestNotBuilt?.(setId, error)),
				},
				set,
				counter,
				iterations,
			);
			return { reading, notes };
		}),
		input.concurrency ?? 1,
	);
	const readings = screened.map(({ reading, notes }) => {
		for (const note of notes) note();
		return reading;
	});

	const sigma = Number.isFinite(input.baselineStdev) ? (rule.sigmaBoundScale * Math.SQRT2 * input.baselineStdev) / Math.sqrt(iterations) : undefined;
	const verdicts = applyScreenRule(
		readings.map(r => ({
			setId: r.setId,
			...(r.pair.dps !== undefined ? { pairDps: r.pair.dps } : {}),
			...(r.measure !== undefined ? { measure: r.measure } : {}),
		})),
		sigma,
		rule,
	);

	return {
		mode: 'on',
		seed: input.seed,
		iterations,
		rule,
		...(sigma !== undefined ? { sigma } : {}),
		sets: readings.map(r => ({ ...r, ...verdicts.get(r.setId)! })),
		simmed: counter.simmed,
		fromStore: counter.fromStore,
	};
}

async function screenOneSet(
	input: SetScreenOnInput,
	{ setId, worn, reach }: { setId: number; worn: number; reach: number },
	counter: SimCounter,
	iterations: number,
): Promise<Omit<SetScreenOnSet, 'kept' | 'reason'>> {
	const { gear, added, slots } = screenGear(input, setId, reach);
	const simAtCount = countSimmer(input, setId, worn, gear, slots, counter, [0, reach - worn]);
	const low = await simAtCount(0, iterations);
	const high = await simAtCount(reach - worn, iterations);
	const pairDps = low && high ? high.dps - low.dps : undefined;

	let bestEstimate: number | undefined;
	for (let t = Math.max(2, worn + 1); t <= reach; t++) {
		const estimate = input.estimatedDeltaAt(setId, t);
		if (estimate !== undefined && (bestEstimate === undefined || estimate > bestEstimate)) {
			bestEstimate = estimate;
		}
	}
	const measure = bestEstimate !== undefined && pairDps !== undefined ? bestEstimate + pairDps : undefined;

	return {
		setId,
		worn,
		reach,
		addedPieceIds: added.map(p => p.itemId),
		pair: {
			...(pairDps !== undefined ? { dps: pairDps } : {}),
			...optionalPairedSe('pairedSe', high, low, iterations),
		},
		...(bestEstimate !== undefined ? { bestStats: bestEstimate } : {}),
		...(measure !== undefined ? { measure } : {}),
	};
}

export function applyScreenRule(
	sets: ReadonlyArray<{ setId: number; pairDps?: number; measure?: number }>,
	sigma: number | undefined,
	rule: Readonly<ScreenOnRule> = SCREEN_ON_RULE,
): Map<number, { kept: boolean; reason: ScreenReason }> {
	const out = new Map<number, { kept: boolean; reason: ScreenReason }>();
	const ranked: Array<{ setId: number; measure: number }> = [];
	for (const set of [...sets].sort((a, b) => a.setId - b.setId)) {
		if (rule.dropExactZero && set.pairDps === 0) {
			out.set(set.setId, { kept: false, reason: 'exact-zero' });
			continue;
		}
		if (set.measure === undefined || sigma === undefined || !Number.isFinite(sigma)) {
			out.set(set.setId, { kept: true, reason: 'readings-absent' });
			continue;
		}
		if (set.measure + 2 * sigma < 0) {
			out.set(set.setId, { kept: false, reason: 'below-zero' });
			continue;
		}
		ranked.push({ setId: set.setId, measure: set.measure });
	}
	ranked.sort((a, b) => (a.measure !== b.measure ? b.measure - a.measure : a.setId - b.setId));
	if (ranked.length <= rule.keep) {
		for (const r of ranked) out.set(r.setId, { kept: true, reason: 'top-k' });
		return out;
	}
	const lastKeptMeasure = ranked[rule.keep - 1]!.measure;
	const width = rule.bandC * Math.SQRT2 * sigma!;
	ranked.forEach((r, i) => {
		if (i < rule.keep) out.set(r.setId, { kept: true, reason: 'top-k' });
		else if (r.measure >= lastKeptMeasure - width) {
			out.set(r.setId, { kept: true, reason: 'band' });
		} else out.set(r.setId, { kept: false, reason: 'outside-band' });
	});
	return out;
}

function optionalPairedSe<K extends string>(field: K, a: SimObservation | undefined, b: SimObservation | undefined, iterations: number): { [P in K]?: number } {
	const se = pairedSe(a?.allValues, b?.allValues, iterations);
	return (se === undefined ? {} : { [field]: se }) as { [P in K]?: number };
}

export function pairedSe(a: readonly number[] | undefined, b: readonly number[] | undefined, iterations: number): number | undefined {
	if (!a || !b || iterations < 2 || a.length !== iterations || b.length !== iterations) {
		return undefined;
	}
	let sum = 0;
	for (let i = 0; i < iterations; i++) sum += a[i]! - b[i]!;
	const mean = sum / iterations;
	let squares = 0;
	for (let i = 0; i < iterations; i++) {
		const d = a[i]! - b[i]! - mean;
		squares += d * d;
	}
	return Math.sqrt(squares / (iterations - 1)) / Math.sqrt(iterations);
}
