import { promisePool } from './promise-pool';
import { type Deps, RankError } from './rank-types';
import { type PlayerStatsObservation, type RaidSimRequest, SimAborted, simCacheKey, type SimObservation, type SimRunOpts } from './seams/sim-runner';
import { errorText, isSimFailure, type SimFailure } from './set-less-copies';
import { type DpsSample, sampleOf } from './set-value';

export async function readCachedSim(deps: Deps, req: RaidSimRequest, simVersion: string, opts: SimRunOpts): Promise<SimObservation | undefined> {
	return asInternal(() => deps.store.get<SimObservation>(simStoreKey(req, simVersion, opts)));
}

function simStoreKey(req: RaidSimRequest, simVersion: string, opts: SimRunOpts): string {
	return `sim:${simCacheKey(req, simVersion, opts)}`;
}

export async function cacheSimResult(deps: Deps, req: RaidSimRequest, simVersion: string, opts: SimRunOpts, observation: SimObservation): Promise<void> {
	await asInternal(() => deps.store.put(simStoreKey(req, simVersion, opts), observation));
}

export async function simOrFailure(
	deps: Deps,
	req: RaidSimRequest,
	simVersion: string,
	opts: SimRunOpts,
): Promise<{ observation: SimObservation; fromStore: boolean } | { simError: unknown }> {
	const cached = await readCachedSim(deps, req, simVersion, opts);
	if (cached) return { observation: cached, fromStore: true };
	let observation: SimObservation;
	try {
		observation = await deps.sim.run(req, opts);
	} catch (err) {
		return { simError: err };
	}
	await cacheSimResult(deps, req, simVersion, opts, observation);
	return { observation, fromStore: false };
}

export type SimCounter = { simmed: number; fromStore: number };

export type DeltaSims = {
	deps: Deps;
	simVersion: string;
	runOpts: SimRunOpts;
	baseline: DpsSample;
};

export type DeltaSample = { deltaDps: number; se: number };

export async function simDelta(sims: DeltaSims, request: RaidSimRequest, failure: string): Promise<DeltaSample | SimFailure> {
	const { deps, baseline, runOpts } = sims;
	const outcome = await simOrFailure(deps, request, sims.simVersion, runOpts);
	if ('simError' in outcome) {
		if (!deps.signal?.aborted) console.warn(failure, outcome.simError);
		return { simError: errorText(outcome.simError) };
	}
	const sample = sampleOf(outcome.observation, runOpts.iterations);
	return {
		deltaDps: sample.dps - baseline.dps,
		se: Math.sqrt(sample.se ** 2 + baseline.se ** 2),
	};
}

export async function simEachOnce(
	sims: DeltaSims,
	requests: ReadonlyMap<string, RaidSimRequest>,
	failure: string,
): Promise<{ deltas: Map<string, DeltaSample>; errors: Map<string, string> }> {
	const deltas = new Map<string, DeltaSample>();
	const errors = new Map<string, string>();
	await promisePool(
		[...requests].map(([key, request]) => async () => {
			const delta = await simDelta(sims, request, failure);
			if (isSimFailure(delta)) errors.set(key, delta.simError);
			else deltas.set(key, delta);
		}),
		sims.deps.concurrency ?? 1,
	);
	return { deltas, errors };
}

export class SimCancelled extends Error {
	override readonly name = 'SimCancelled';

	constructor() {
		super('sim not finished: Stop was pressed');
	}
}

export async function readStats(sim: Deps['sim'], req: RaidSimRequest, signal: AbortSignal | undefined): Promise<PlayerStatsObservation> {
	if (signal?.aborted) throw new SimCancelled();
	const started = performance.now();
	if (!signal) {
		const observed = await sim.computeStats(req);
		logStatsRead(started);
		return observed;
	}
	let onAbort: (() => void) | undefined;
	const stopped = new Promise<never>((_, reject) => {
		onAbort = () => reject(new SimCancelled());
		signal.addEventListener('abort', onAbort, { once: true });
	});
	try {
		const read = sim.computeStats(req);
		markRejectionHandled(read);
		const observed = await Promise.race([read, stopped]);
		logStatsRead(started);
		return observed;
	} finally {
		signal.removeEventListener('abort', onAbort!);
	}
}

function markRejectionHandled(promise: Promise<unknown>): void {
	promise.catch(() => {});
}

function logStatsRead(started: number): void {
	console.debug(`[upgrades] stats read ${Math.round(performance.now() - started)} ms`);
}

export function stopGuardedDeps(deps: Deps): Deps {
	const { signal, sim } = deps;
	if (!signal) return deps;
	return {
		...deps,
		sim: {
			version: () => sim.version(),
			run: async (req, opts) => {
				if (signal.aborted) throw new SimCancelled();
				try {
					return await sim.run(req, opts);
				} catch (err) {
					if (signal.aborted && err instanceof SimAborted) throw new SimCancelled();
					throw err;
				}
			},
			computeStats: async req => {
				if (signal.aborted) throw new SimCancelled();
				return sim.computeStats(req);
			},
			...(sim.activeSetBonuses
				? {
						activeSetBonuses: async (req: RaidSimRequest) => {
							if (signal.aborted) throw new SimCancelled();
							return sim.activeSetBonuses!(req);
						},
					}
				: {}),
		},
	};
}

export async function asInternal<T>(op: () => Promise<T>): Promise<T> {
	try {
		return await op();
	} catch (err) {
		throw new RankError('internal', err instanceof Error ? err.message : String(err));
	}
}
