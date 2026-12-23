import { WorkerInterface } from './worker_interface';

type HighsLoader = typeof import('highs').default;
type Highs = Awaited<ReturnType<HighsLoader>>;

// highs's own solution type is a union whose every member allows Status: 'Infeasible', so it
// cannot be narrowed to the variants that carry Primal. Read the columns through this structural
// type instead; a variable missing from the result is already an error on the Go side (see
// sim/core/reforge_optimizer/highs_js.go).
type HighsSolutionColumns = Record<string, { Primal: number }>;

type SimRequestAsync = (data: Uint8Array, progress: (result: Uint8Array) => void, id: string) => Uint8Array;
type SimRequestSync = (data: Uint8Array) => Uint8Array;

const unsupportedBulkSimAsync = (): Uint8Array => {
	throw new Error('bulkSimAsync is only supported by the HTTP worker.');
};

let highs: Highs | null = null;
let highsInitPromise: Promise<void> | null = null;

async function initHiGHS(): Promise<void> {
	if (highs) {
		return;
	}
	if (highsInitPromise) {
		return highsInitPromise;
	}

	highsInitPromise = (async () => {
		// highs ships CommonJS, so which of these holds the loader depends on the interop the
		// bundler applies.
		const highsModule = await import('highs');
		const loadHighs = (highsModule.default ?? highsModule) as HighsLoader;
		// highs.wasm is copied next to this worker by vite.build-workers.mts.
		highs = await loadHighs({
			locateFile: file => (file.endsWith('.wasm') ? 'highs.wasm' : file),
		});
	})().catch(err => {
		highsInitPromise = null;
		// It rejects with a WebAssembly.RuntimeError, which WorkerInterface takes for a crash of the sim.
		throw new Error(`HiGHS failed to load: ${err instanceof Error ? err.message : String(err)}`);
	});
	return highsInitPromise;
}

function solveHiGHSLP(lp: string, timeoutSeconds: number, mipRelGap: number): string {
	try {
		if (!highs) {
			throw new Error('HiGHS has not been initialized.');
		}
		const options: { presolve: 'on'; time_limit?: number; mip_rel_gap?: number } = { presolve: 'on' };
		if (timeoutSeconds > 0) {
			options.time_limit = timeoutSeconds;
		}
		if (mipRelGap > 0) {
			options.mip_rel_gap = mipRelGap;
		}
		const solution = highs.solve(lp, options);
		const columns = solution.Columns as HighsSolutionColumns;
		return JSON.stringify({
			status: solution.Status,
			values: Object.fromEntries(Object.entries(columns).map(([name, column]) => [name, column.Primal])),
		});
	} catch (error) {
		return JSON.stringify({ error: error instanceof Error ? error.message : String(error) });
	}
}

// Functions provided or used by the wasm lib.
declare global {
	function wasmready(): void;
	const computeStats: SimRequestSync;
	const computeStatsJson: SimRequestSync;
	const reforgeOptimizeAsync: SimRequestAsync;
	const raidSim: SimRequestSync;
	const raidSimJson: SimRequestSync;
	const raidSimAsync: SimRequestAsync;
	const statWeights: SimRequestSync;
	const statWeightsAsync: SimRequestAsync;
	const statWeightRequests: SimRequestSync;
	const statWeightCompute: SimRequestSync;
	const statSweepAsync: SimRequestAsync;
	const statSweepRequests: SimRequestSync;
	var __wowsimsSolveHiGHSLP: (lp: string, timeoutSeconds: number, mipRelGap: number) => string;
	const bulkCombinationCount: SimRequestSync;
	const bulkCandidates: SimRequestSync;
	const roundDecide: SimRequestSync;
	const resolvePresims: SimRequestSync;
	const abortById: SimRequestSync;
	const simlNames: (table: Uint8Array) => string;
	const simlParse: SimRequestSync;
	const simlPrint: SimRequestSync;

	const bulkRankingOpen: SimRequestSync;
	const bulkRankingDecide: SimRequestSync;
	const bulkRankingClose: SimRequestSync;

	const raidSimResultCombinationOpen: SimRequestSync;
	const raidSimResultCombinationAdd: SimRequestSync;
	const raidSimResultCombinationClose: SimRequestSync;
}

// The name table SIML is read and written with, fetched and handed to the sim on the first SIML request: lib.wasm
// holds none of its own.
let simlNamesLoad: Promise<void> | null = null;
const loadSimlNames = (): Promise<void> =>
	(simlNamesLoad ??= (async () => {
		// Copied next to this worker by the makefile. The query is a hash of its contents (vite.build-workers.mts).
		const response = await fetch(`siml_names.json?v=${import.meta.env.VITE_SIML_NAMES_VERSION}`);
		if (!response.ok) throw new Error(`Failed to fetch the SIML name table: HTTP ${response.status}`);
		const error = simlNames(new Uint8Array(await response.arrayBuffer()));
		if (error) throw new Error(`The SIML name table does not read: ${error}`);
	})().catch(error => {
		simlNamesLoad = null;
		throw error;
	}));

const withSimlNames =
	(request: SimRequestSync) =>
	async (inputData: Uint8Array): Promise<Uint8Array> => {
		await loadSimlNames();
		return request(inputData);
	};

// Wasm binary calls this function when its done loading.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
globalThis.wasmready = function () {
	globalThis.__wowsimsSolveHiGHSLP = solveHiGHSLP;
	setupWorkerInterface();
};

let workerInterface: WorkerInterface | null = null;

function setupWorkerInterface() {
	workerInterface = new WorkerInterface(
		{
			computeStats: computeStats,
			computeStatsJson: computeStatsJson,
			reforgeOptimizeAsync: async (inputData, progress, id) => {
				await initHiGHS();
				reforgeOptimizeAsync(inputData, progress, id);
				return new Uint8Array();
			},
			raidSim: raidSim,
			raidSimJson: raidSimJson,
			raidSimAsync: raidSimAsync,
			bulkSimAsync: unsupportedBulkSimAsync,
			bulkCombinationCount: bulkCombinationCount,
			bulkCandidates: bulkCandidates,
			statWeights: statWeights,
			statWeightsAsync: statWeightsAsync,
			statWeightRequests: statWeightRequests,
			statWeightCompute: statWeightCompute,
			statSweepAsync: statSweepAsync,
			statSweepRequests: statSweepRequests,
			roundDecide: roundDecide,
			resolvePresims: resolvePresims,
			abortById: abortById,
			simlParse: withSimlNames(simlParse),
			simlPrint: withSimlNames(simlPrint),

			bulkRankingOpen: bulkRankingOpen,
			bulkRankingDecide: bulkRankingDecide,
			bulkRankingClose: bulkRankingClose,

			raidSimResultCombinationOpen: raidSimResultCombinationOpen,
			raidSimResultCombinationAdd: raidSimResultCombinationAdd,
			raidSimResultCombinationClose: raidSimResultCombinationClose,
		},
		() => go.exited,
	);
	workerInterface.ready(true);
}

const go = new Go();
let inst: WebAssembly.Instance | null = null;

// The sim module is fetched and compiled ONCE on the main thread and shared with every
// wasm worker as a compiled WebAssembly.Module (structured clone) - spawning N workers
// costs one download and one compile instead of N of each. See getSharedWasmModule in
// ui/core/worker_pool.ts.
const requestWasmModule = (): Promise<WebAssembly.Module> =>
	new Promise(resolve => {
		const onModule = ({ data }: MessageEvent<{ msg: string; module?: WebAssembly.Module }>) => {
			if (data?.msg !== 'wasmModule' || !data.module) return;
			removeEventListener('message', onModule);
			resolve(data.module);
		};
		addEventListener('message', onModule);
		postMessage({ msg: 'wasmModuleRequest' });
	});

requestWasmModule()
	.then(module => WebAssembly.instantiate(module, go.importObject))
	.then(async instance => {
		inst = instance;
		await go.run(inst);
		if (!workerInterface) throw new Error('The sim runtime stopped before it was ready.');
		// The runtime has stopped. A goroutine that panicked after its call returned leaves no call to report it, and a
		// run waiting on this worker would stay pending until the next call reached it.
		workerInterface.reportStopped();
	})
	// Reported, it reaches the page, which fails the requests waiting on this worker.
	.catch(error => reportError(new Error(`The sim worker failed to start: ${error instanceof Error ? error.message : String(error)}`)));

export {};
