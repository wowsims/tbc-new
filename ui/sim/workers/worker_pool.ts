import {
	AbortRequest,
	AbortResponse,
	BulkCandidatesRequest,
	BulkCandidatesResult,
	BulkCombinationCountRequest,
	BulkCombinationCountResult,
	BulkRankingCloseRequest,
	BulkRankingDecideRequest,
	BulkRankingDecideResult,
	BulkRankingOpenRequest,
	BulkRankingOpenResult,
	BulkSimRequest,
	BulkSimResult,
	ComputeStatsRequest,
	ComputeStatsResult,
	PresimResolveResult,
	ProgressMetrics,
	RaidSimRequest,
	RaidSimResult,
	RaidSimResultCombinationAddRequest,
	RaidSimResultCombinationAddResult,
	RaidSimResultCombinationCloseRequest,
	RaidSimResultCombinationOpenRequest,
	RaidSimResultCombinationOpenResult,
	ReforgeOptimizeMode,
	ReforgeOptimizeRequest,
	ReforgeOptimizeResult,
	RoundDecideRequest,
	RoundDecideResult,
	type SimOptions,
	StatSweepRequest,
	StatSweepRequestsData,
	StatSweepResult,
	StatWeightRequestsData,
	StatWeightsCalcRequest,
	StatWeightsRequest,
	StatWeightsResult,
} from '@generated/proto/api';
import { SimlParseRequest, SimlParseResult, SimlPrintRequest, SimlPrintResult } from '@generated/proto/ui';
import { AsyncSimRequest, SimRequest, WorkerReceiveMessage, WorkerSendMessage } from '@worker/types';

import { REPO_NAME } from '../constants/other';
import { isPrecisionRun, simMaxIterations } from '../settings/precision';
import { SimSignals } from '../sim_signal_manager';
import { isDevMode } from '../utils/env';
import { noop } from '../utils/misc';
import { WorkerPoolManager } from './concurrent_worker_pool';

// What a whole request books on its worker for load balancing. A Target ± request carries no count, so it books its
// cap: booked at 0 the worker would read as idle until its first progress message.
const workAmountOf = (simOptions?: SimOptions) => (simOptions && isPrecisionRun(simOptions) ? simMaxIterations(simOptions) : (simOptions?.iterations ?? 3000));

const SIM_WORKER_URL = `/${REPO_NAME}/sim_worker.js`;
const SIM_WASM_URL = `/${REPO_NAME}/lib.wasm.gz`;

// lib.wasm ships gzipped (Cloudflare Pages caps files at 25 MiB; the raw module exceeds it)
// and is fetched + compiled exactly once here, then shared with every wasm worker as a
// compiled WebAssembly.Module via structured clone - spawning N workers costs one download
// and one compile instead of N of each. Decompression streams, so compilation overlaps the
// download. The magic-byte sniff keeps this working behind servers that set
// Content-Encoding for .gz files and hand the browser already-decompressed bytes.
let sharedWasmModule: Promise<WebAssembly.Module> | undefined;
const getSharedWasmModule = (): Promise<WebAssembly.Module> => {
	sharedWasmModule ??= (async () => {
		if (typeof DecompressionStream === 'undefined') {
			throw new Error('This browser does not support DecompressionStream; the in-browser sim requires a current browser version.');
		}
		const response = await fetch(SIM_WASM_URL);
		if (!response.ok || !response.body) {
			throw new Error(`Failed to fetch sim wasm module: HTTP ${response.status}`);
		}
		const [peekStream, bodyStream] = response.body.tee();
		// Streams guarantee no minimum chunk size, so accumulate until the two magic bytes
		// are available (or the stream ends) before classifying.
		const reader = peekStream.getReader();
		const peeked: number[] = [];
		while (peeked.length < 2) {
			const { value, done } = await reader.read();
			if (done) break;
			peeked.push(...value.slice(0, 2 - peeked.length));
		}
		reader.cancel().catch(() => {});
		const isGzip = peeked[0] === 0x1f && peeked[1] === 0x8b;
		const wasmStream = isGzip ? bodyStream.pipeThrough(new DecompressionStream('gzip')) : bodyStream;
		return WebAssembly.compileStreaming(new Response(wasmStream, { headers: { 'Content-Type': 'application/wasm' } }));
	})().catch(error => {
		// Never memoize a failure: a transient fetch error must not brick every current and
		// future worker for the page lifetime (cf. initHiGHS in ui/worker/sim_worker.ts).
		sharedWasmModule = undefined;
		throw error;
	});
	return sharedWasmModule;
};
export type WorkerProgressCallback = (progressMetrics: ProgressMetrics) => void;

// The worker's sim runtime crashed or never loaded, so the request may run again on another one.
class SimCrash extends Error {}

// The worker never loaded and has left the pool, so the request has not run yet.
class WorkerLeft extends SimCrash {}

// These need a session their worker holds, which its crash ends.
const SESSION_CALLS = new Set<SimRequest>([
	SimRequest.bulkRankingDecide,
	SimRequest.bulkRankingClose,
	SimRequest.raidSimResultCombinationAdd,
	SimRequest.raidSimResultCombinationClose,
]);

// Runs the request a second time when its worker crashes. A run no worker has begun does not count: each of those took a
// worker out of the pool, and the last worker stays.
const retryAfterCrash = async <T>(name: SimRequest, run: () => Promise<T>, signals?: SimSignals): Promise<T> => {
	for (let crashed = false; ;) {
		try {
			const result = await run();
			if (crashed) console.warn(`${name} ran again after a sim crash.`);
			return result;
		} catch (error) {
			if (!(error instanceof SimCrash) || signals?.abort.isTriggered()) throw error;
			if (error instanceof WorkerLeft) continue;
			if (crashed) throw error;
			crashed = true;
		}
	}
};

/**
 * Create random id for requests.
 * @param type The request type to prepend.
 * @returns Random id in the format type-randomhex
 */
export const generateRequestId = (type: SimRequest) => {
	const chars = Array.from(Array(4)).map(() => Math.floor(Math.random() * 0x10000).toString(16));
	return type + '-' + chars.join('');
};

export class WorkerPool {
	private readonly concurrencyPool: WorkerPoolManager<SimWorker>;
	private readonly runningRequests = new Map<string, SimWorker>();
	private replacedLast = false;

	constructor(numWorkers: number, onWorkerCrash: () => void = noop) {
		this.concurrencyPool = new WorkerPoolManager<SimWorker>({
			create: i => new SimWorker(i, worker => this.onLoadFailure(worker), onWorkerCrash),
			getWorkAmount: worker => worker.getSimTaskWorkAmount(),
			enable: worker => worker.enable(),
			disable: worker => worker.disable(),
		});
		this.setNumWorkers(numWorkers);
	}

	setNumWorkers(numWorkers: number) {
		this.concurrencyPool.resize(numWorkers);
	}

	// The other workers do the work of one that failed to load. The last one is replaced once for the page, and a second
	// last one stays and fails its requests with the reason. Returns whether the worker left the pool.
	private onLoadFailure(worker: SimWorker): boolean {
		const isLast = this.concurrencyPool.getWorkers().every(other => other === worker);
		if (isLast && this.replacedLast) return false;
		this.concurrencyPool.remove(worker);
		worker.disable(true);
		if (isLast) {
			this.replacedLast = true;
			this.setNumWorkers(1);
		}
		return true;
	}

	getNumWorkers() {
		return this.concurrencyPool.getNumWorkers();
	}

	private getLeastBusyWorker(): SimWorker {
		return this.concurrencyPool.getLeastBusyWorker();
	}

	private workerAt(workerIndex?: number): SimWorker {
		return (workerIndex !== undefined && this.concurrencyPool.getWorkers()[workerIndex]) || this.getLeastBusyWorker();
	}

	/** Runs on the worker at workerIndex when given and the pool still has it, else on the least busy worker. */
	async makeApiCall(requestName: SimRequest, request: Uint8Array, workerIndex?: number): Promise<Uint8Array> {
		const run = () => this.workerAt(workerIndex).doApiCall(requestName, request, generateRequestId(requestName));
		return await (SESSION_CALLS.has(requestName) ? run() : retryAfterCrash(requestName, run));
	}

	async computeStats(request: ComputeStatsRequest): Promise<ComputeStatsResult> {
		const result = await this.makeApiCall(SimRequest.computeStats, ComputeStatsRequest.toBinary(request));
		return ComputeStatsResult.fromBinary(result);
	}

	async reforgeOptimizeAsync(request: ReforgeOptimizeRequest, signals?: SimSignals): Promise<ReforgeOptimizeResult> {
		const worker = this.getLeastBusyWorker();
		const id = request.requestId || generateRequestId(SimRequest.reforgeOptimizeAsync);
		const shouldLog = request.mode != ReforgeOptimizeMode.ReforgeOptimizeModeBulk;
		if (shouldLog) {
			worker.log(() => 'Reforge optimize request: ' + ReforgeOptimizeRequest.toJsonString(request));
		}

		const result = await this.doAsyncRequest(SimRequest.reforgeOptimizeAsync, ReforgeOptimizeRequest.toBinary(request), id, worker, noop, 1, signals);
		if (shouldLog) {
			worker.log(() => 'Reforge optimize result: ' + ReforgeOptimizeResult.toJsonString(result.finalReforgeResult!));
		}
		return result.finalReforgeResult!;
	}

	private getProgressName(id: string) {
		return `${id}progress`;
	}

	async statWeightsAsync(request: StatWeightsRequest, onProgress: WorkerProgressCallback, signals: SimSignals): Promise<StatWeightsResult> {
		const worker = this.getLeastBusyWorker();
		worker.log(() => 'Stat weights request: ' + StatWeightsRequest.toJsonString(request));
		const id = generateRequestId(SimRequest.statWeightsAsync);

		const iterations = request.simOptions ? request.simOptions.iterations * request.statsToWeigh.length : 30000;
		const result = await this.doAsyncRequest(
			SimRequest.statWeightsAsync,
			StatWeightsRequest.toBinary(request),
			id,
			worker,
			onProgress,
			iterations,
			signals,
		);

		worker.log(() => 'Stat weights result: ' + StatWeightsResult.toJsonString(result.finalWeightResult!));
		return result.finalWeightResult!;
	}

	async statSweepAsync(request: StatSweepRequest, onProgress: WorkerProgressCallback, signals: SimSignals): Promise<StatSweepResult> {
		const worker = this.getLeastBusyWorker();
		const id = request.baseRequest?.requestId || generateRequestId(SimRequest.statSweepAsync);
		const iterations = (request.baseRequest?.simOptions?.iterations ?? 1000) * request.bonusStats.length;
		const result = await this.doAsyncRequest(SimRequest.statSweepAsync, StatSweepRequest.toBinary(request), id, worker, onProgress, iterations, signals);
		return result.finalSweepResult!;
	}

	async statSweepRequests(request: StatSweepRequest): Promise<StatSweepRequestsData> {
		return StatSweepRequestsData.fromBinary(await this.makeApiCall(SimRequest.statSweepRequests, StatSweepRequest.toBinary(request)));
	}

	async statWeightRequests(request: StatWeightsRequest): Promise<StatWeightRequestsData> {
		const result = await this.makeApiCall(SimRequest.statWeightRequests, StatWeightsRequest.toBinary(request));
		return StatWeightRequestsData.fromBinary(result);
	}

	async statWeightCompute(request: StatWeightsCalcRequest): Promise<StatWeightsResult> {
		const result = await this.makeApiCall(SimRequest.statWeightCompute, StatWeightsCalcRequest.toBinary(request));
		return StatWeightsResult.fromBinary(result);
	}

	async roundDecide(request: RoundDecideRequest, workerIndex?: number): Promise<RoundDecideResult> {
		return RoundDecideResult.fromBinary(await this.makeApiCall(SimRequest.roundDecide, RoundDecideRequest.toBinary(request), workerIndex));
	}

	async resolvePresims(request: RaidSimRequest, workerIndex?: number): Promise<PresimResolveResult> {
		return PresimResolveResult.fromBinary(await this.makeApiCall(SimRequest.resolvePresims, RaidSimRequest.toBinary(request), workerIndex));
	}

	/** Runs on the worker at workerIndex when given and the pool still has it, else on the least busy worker. */
	async raidSimAsync(request: RaidSimRequest, onProgress: WorkerProgressCallback, signals: SimSignals, workerIndex?: number): Promise<RaidSimResult> {
		const worker = this.workerAt(workerIndex);
		// A bulk run issues one of these per candidate, and the request carries the merged
		// database, so this must stay lazy.
		worker.log(() => 'Raid sim request: ' + RaidSimRequest.toJsonString(request));
		const id = request.requestId;

		const iterations = workAmountOf(request.simOptions);
		const result = await this.doAsyncRequest(SimRequest.raidSimAsync, RaidSimRequest.toBinary(request), id, worker, onProgress, iterations, signals);

		worker.log(() => {
			// Don't print the logs because it just clogs the console.
			const resultJson = RaidSimResult.toJson(result.finalRaidResult!) as any;
			delete resultJson!['logs'];
			return 'Raid sim result: ' + JSON.stringify(resultJson);
		});
		return result.finalRaidResult!;
	}

	async bulkSimAsync(request: BulkSimRequest, onProgress: WorkerProgressCallback, signals: SimSignals): Promise<BulkSimResult> {
		const worker = this.getLeastBusyWorker();
		// A summary rather than the whole request even in dev: it carries every candidate's
		// EquipmentSpec plus the merged database, which for a large run is a
		// multi-hundred-megabyte string no console can usefully show.
		worker.log(`Bulk sim request: candidates=${request.candidates.length} optimizedCandidates=${request.optimizedCandidates.length}`);
		const id = request.requestId;

		const iterations = workAmountOf(request.baseRequest?.simOptions);
		const result = await this.doAsyncRequest(SimRequest.bulkSimAsync, BulkSimRequest.toBinary(request), id, worker, onProgress, iterations, signals);

		const bulkSimResult = result.finalBulkSimResult!;
		worker.log(
			`Bulk sim result: topResults=${bulkSimResult.topResults.length} optimizedCandidates=${bulkSimResult.optimizedCandidates.length} error=${
				bulkSimResult.error?.message ?? 'none'
			}`,
		);
		return bulkSimResult;
	}

	async bulkCombinationCount(request: BulkCombinationCountRequest): Promise<BulkCombinationCountResult> {
		const result = await this.makeApiCall(SimRequest.bulkCombinationCount, BulkCombinationCountRequest.toBinary(request));
		return BulkCombinationCountResult.fromBinary(result);
	}

	async bulkCandidates(request: BulkCandidatesRequest): Promise<BulkCandidatesResult> {
		const result = await this.makeApiCall(SimRequest.bulkCandidates, BulkCandidatesRequest.toBinary(request));
		return BulkCandidatesResult.fromBinary(result);
	}

	/** A Batch session lives in the worker at workerIndex, and every call of the run goes to that worker. */
	async bulkRankingOpen(request: BulkRankingOpenRequest, workerIndex: number): Promise<BulkRankingOpenResult> {
		return BulkRankingOpenResult.fromBinary(await this.makeApiCall(SimRequest.bulkRankingOpen, BulkRankingOpenRequest.toBinary(request), workerIndex));
	}

	async bulkRankingDecide(request: BulkRankingDecideRequest, workerIndex: number): Promise<BulkRankingDecideResult> {
		return BulkRankingDecideResult.fromBinary(
			await this.makeApiCall(SimRequest.bulkRankingDecide, BulkRankingDecideRequest.toBinary(request), workerIndex),
		);
	}

	async bulkRankingClose(request: BulkRankingCloseRequest, workerIndex: number): Promise<void> {
		await this.makeApiCall(SimRequest.bulkRankingClose, BulkRankingCloseRequest.toBinary(request), workerIndex);
	}

	/** A combination session lives in the worker at workerIndex, and every call of the run goes to that worker. */
	async raidSimResultCombinationOpen(request: RaidSimResultCombinationOpenRequest, workerIndex: number): Promise<RaidSimResultCombinationOpenResult> {
		return RaidSimResultCombinationOpenResult.fromBinary(
			await this.makeApiCall(SimRequest.raidSimResultCombinationOpen, RaidSimResultCombinationOpenRequest.toBinary(request), workerIndex),
		);
	}

	async raidSimResultCombinationAdd(request: RaidSimResultCombinationAddRequest, workerIndex: number): Promise<RaidSimResultCombinationAddResult> {
		return RaidSimResultCombinationAddResult.fromBinary(
			await this.makeApiCall(SimRequest.raidSimResultCombinationAdd, RaidSimResultCombinationAddRequest.toBinary(request), workerIndex),
		);
	}

	async raidSimResultCombinationClose(request: RaidSimResultCombinationCloseRequest, workerIndex: number): Promise<RaidSimResult> {
		return RaidSimResult.fromBinary(
			await this.makeApiCall(SimRequest.raidSimResultCombinationClose, RaidSimResultCombinationCloseRequest.toBinary(request), workerIndex),
		);
	}

	async simlParse(request: SimlParseRequest): Promise<SimlParseResult> {
		return SimlParseResult.fromBinary(await this.makeApiCall(SimRequest.simlParse, SimlParseRequest.toBinary(request)));
	}

	async simlPrint(request: SimlPrintRequest): Promise<SimlPrintResult> {
		return SimlPrintResult.fromBinary(await this.makeApiCall(SimRequest.simlPrint, SimlPrintRequest.toBinary(request)));
	}

	/**
	 * Asks the local server to abort every async request still running on it, with requests that outlive the page. The
	 * worker's own abort may not reach the server, as the browser stops the worker with the page. A wasm run stops with
	 * its worker, and a request on a worker still loading has not reached the server, so neither gets one.
	 */
	abortOnServer() {
		for (const [requestId, worker] of this.runningRequests) {
			if (!worker.runsNative) continue;
			const body = AbortRequest.toBinary(AbortRequest.create({ requestId })) as BodyInit;
			fetch(`/${SimRequest.abortById}`, { method: 'POST', body, keepalive: true }).catch(noop);
		}
	}

	/**
	 * Check if workers are net workers or wasm workers.
	 * @returns True if workers are running wasm.
	 */
	async isWasm(): Promise<boolean> {
		const firstWorker = this.concurrencyPool.getWorkers()[0];
		if (!firstWorker) {
			throw new Error('No workers available');
		}
		try {
			return await firstWorker.isWasmWorker();
		} catch (error) {
			if (this.concurrencyPool.getWorkers()[0] === firstWorker) throw error;
			return this.isWasm();
		}
	}

	/**
	 * Start an async request, handling progress and returning the final ProgressMetrics.
	 * @param requestName
	 * @param request
	 * @param id The task id used.
	 * @param worker
	 * @param onProgress
	 * @param totalIterations Used for initial work amount tracking for worker task.
	 * @returns The final ProgressMetrics.
	 */
	private doAsyncRequest(
		requestName: AsyncSimRequest,
		request: Uint8Array,
		id: string,
		worker: SimWorker,
		onProgress: WorkerProgressCallback,
		totalIterations: number,
		signals?: SimSignals,
	): Promise<ProgressMetrics> {
		const run = () => {
			// A resize may have taken the crashed worker out of the pool.
			const runsOn = this.concurrencyPool.getWorkers().includes(worker) ? worker : this.getLeastBusyWorker();
			return this.runAsyncRequest(requestName, request, id, runsOn, onProgress, totalIterations, signals);
		};
		return retryAfterCrash(requestName, run, signals);
	}

	private async runAsyncRequest(
		requestName: AsyncSimRequest,
		request: Uint8Array,
		id: string,
		worker: SimWorker,
		onProgress: WorkerProgressCallback,
		totalIterations: number,
		signals?: SimSignals,
	): Promise<ProgressMetrics> {
		// The abort subscription's lifetime is exactly this request's, so it belongs here
		// rather than at each call site. A bulk run issues one request per candidate against
		// the same signals object; leaving callbacks registered would grow the list for the
		// whole run and make a cancel fan out to every request that finished long ago.
		const unsubscribeAbort = signals?.abort.onTrigger(async () => {
			await worker.sendAbortById(id).catch(error => {
				// A crash ends the request too.
				if (!(error instanceof SimCrash)) throw error;
			});
		});
		try {
			this.runningRequests.set(id, worker);
			worker.addSimTaskRunning(id, totalIterations);
			const finalProgress: Promise<ProgressMetrics> = new Promise((resolve, reject) => {
				// Add handler for the progress events. Its reject is the request's, so a worker restart fails a
				// request that waits on its final progress instead of leaving it pending.
				worker.addPromiseFunc(this.getProgressName(id), this.newProgressHandler(id, worker, onProgress, resolve, reject), reject);
			});
			const apiCallResult = worker.doApiCall(requestName, request, id).then(outputData => {
				// WASM async handlers deliver their final result via the progress channel and may return no payload
				// on the request channel. In that case keep waiting for the final progress message instead of
				// trying to decode an empty response.
				if (!outputData?.length) {
					return finalProgress;
				}

				const progress = ProgressMetrics.fromBinary(outputData);
				if (this.isFinalProgress(progress)) {
					return progress;
				}

				throw new Error(`${requestName} completed without a final progress result.`);
			});
			return await Promise.race([finalProgress, apiCallResult]);
		} finally {
			this.runningRequests.delete(id);
			unsubscribeAbort?.();
			worker.updateSimTask(id, 0);
			worker.ignoreResultId(this.getProgressName(id));
		}
	}

	private isFinalProgress(progress: ProgressMetrics): boolean {
		return (
			progress.finalRaidResult != null ||
			progress.finalWeightResult != null ||
			progress.finalBulkSimResult != null ||
			progress.finalReforgeResult != null ||
			progress.finalSweepResult != null
		);
	}

	private newProgressHandler(
		id: string,
		worker: SimWorker,
		onProgress: WorkerProgressCallback,
		onFinal: (pm: ProgressMetrics) => void,
		onError: (error: Error) => void,
	): (progressData: Uint8Array) => void {
		return (progressData: any) => {
			const progress = ProgressMetrics.fromBinary(progressData);
			onProgress(progress);
			worker.updateSimTask(id, Math.max(1, progress.totalIterations - progress.completedIterations));
			// If we are done, stop adding the handler.
			if (this.isFinalProgress(progress)) {
				onFinal(progress);
				return;
			}

			worker.addPromiseFunc(this.getProgressName(id), this.newProgressHandler(id, worker, onProgress, onFinal, onError), onError);
		};
	}
}

class SimWorker {
	readonly workerId: number;
	private readonly simTasksRunning: Record<string, { workLeft: number }>;
	private taskIdsToPromiseFuncs: Record<string, [(result: any) => void, (error: any) => void]>;
	private readonly ignoredResultIds: Set<string>;
	private worker: Worker | undefined;
	private onReady: Promise<void> | undefined;
	private resolveReady: (() => void) | undefined;
	private rejectReady: ((error: Error) => void) | undefined;
	private wasmWorker: boolean;
	private ready: boolean;
	private shouldDestroy: boolean;

	constructor(
		id: number,
		private readonly onLoadFailure: (worker: SimWorker) => boolean,
		private readonly onCrash: () => void,
	) {
		this.workerId = id;
		this.simTasksRunning = {};
		this.taskIdsToPromiseFuncs = {};
		this.ignoredResultIds = new Set();
		this.wasmWorker = false;
		this.ready = false;
		this.shouldDestroy = false;
		this.setupWorker();
		this.log('Created.');
	}

	private setupWorker() {
		this.setTaskActive('setup', true); // Make it prefer ready workers.
		this.ready = false;

		this.onReady = new Promise((_resolve, _reject) => {
			this.resolveReady = _resolve;
			this.rejectReady = _reject;
		});
		// A worker may fail to load with no request waiting on it.
		this.onReady.catch(noop);

		const worker = new Worker(SIM_WORKER_URL);
		this.worker = worker;

		worker.addEventListener('message', ({ data }: MessageEvent<WorkerSendMessage>) => {
			// A worker already replaced: a stopped runtime reports itself both on the call it failed and on its own.
			if (this.worker !== worker) return;
			const { id, msg, outputData, error, stopped } = data;
			switch (msg) {
				case 'ready':
					this.wasmWorker = !!outputData && !!outputData[0];
					this.ready = true;
					this.postMessage({ msg: 'setID', id: this.workerId.toString() });
					this.resolveReady!();
					this.setTaskActive('setup', false);
					this.log(`Ready, isWasm: ${this.wasmWorker}`);
					break;
				case 'idConfirm':
					break;
				case 'stopped':
					this.restart(error ?? 'The sim runtime stopped.');
					break;
				case 'wasmModuleRequest': {
					// Reply to the worker that asked, not whichever worker the pool slot holds
					// by the time the module resolves (the slot can be recycled meanwhile).
					const requestingWorker = this.worker;
					getSharedWasmModule().then(
						module => {
							const reply: WorkerReceiveMessage = { msg: 'wasmModule', module };
							requestingWorker?.postMessage(reply);
						},
						error => {
							console.error('Failed to load sim wasm module:', error);
							if (this.worker === requestingWorker) this.failToLoad(error instanceof Error ? error.message : String(error));
						},
					);
					break;
				}
				default:
					if (!id) {
						console.warn(`Received ${msg} worker result without an id`);
						return;
					}
					const promiseFuncs = this.taskIdsToPromiseFuncs[id];
					if (!promiseFuncs) {
						if (this.ignoredResultIds.has(id)) return;
						console.warn(`Unrecognized result id ${id} for msg ${msg}`);
						return;
					}
					if (!id.includes('progress')) this.setTaskActive(id, false);
					delete this.taskIdsToPromiseFuncs[id];
					if (error) {
						promiseFuncs[1](new Error(error));
						if (stopped) this.restart(error);
						return;
					}
					promiseFuncs[0](outputData);
			}
		});

		// A crash between messages answers no request.
		worker.addEventListener('error', ({ message }) => {
			if (this.worker !== worker) return;
			// The browser gives no message for a worker script it cannot fetch.
			if (!this.ready) this.failToLoad(message ?? 'its script did not load');
			if (!this.ready || !this.wasmWorker) return;
			console.warn(`Sim worker ${this.workerId} crashed, waiting on ${Object.keys(this.taskIdsToPromiseFuncs).join(', ')}: ${message}`);
			this.restart(message, SimCrash);
		});
	}

	// Fails the requests waiting on a worker that never became ready, and every later one it gets.
	private failToLoad(reason: string) {
		const message = `Worker ${this.workerId} failed to load: ${reason}`;
		console.warn(message);
		// Leaving the pool clears it.
		const rejectReady = this.rejectReady!;
		rejectReady(new (this.onLoadFailure(this) ? WorkerLeft : SimCrash)(message));
	}

	// Terminates the worker and starts a fresh one in its slot, failing every request still waiting on it: a sim
	// runtime that has stopped answers none of them.
	private restart(reason: string, FailedWith: new (message: string) => Error = Error) {
		const waiting = Object.entries(this.taskIdsToPromiseFuncs);
		this.taskIdsToPromiseFuncs = {};
		for (const id of Object.keys(this.simTasksRunning)) delete this.simTasksRunning[id];
		this.terminateWorker();
		this.onCrash();
		this.log(`Restarted: ${reason}`);
		if (!this.shouldDestroy) this.setupWorker();
		for (const [id, [, reject]] of waiting) {
			reject(new FailedWith(`Worker ${this.workerId} stopped before answering ${id}: ${reason}`));
		}
	}

	/** Add sim work amount (iterations) used for load balancing. */
	addSimTaskRunning(id: string, workLeft: number) {
		this.simTasksRunning[id] = { workLeft };
		this.log(`Added work ${id}, current work amount: ${this.getSimTaskWorkAmount()}`);
	}

	/**
	 * Update sim work amount (iterations left) used for load balancing.
	 * @param id
	 * @param workLeft Set to 0 to remove the task.
	 */
	updateSimTask(id: string, workLeft: number) {
		if (workLeft <= 0) {
			delete this.simTasksRunning[id];
			this.log(`Work ${id} done, current work amount: ${this.getSimTaskWorkAmount()}`);
			if (this.shouldDestroy && this.getSimTaskWorkAmount() == 0) {
				this.disable(true);
			}
			return;
		}
		this.simTasksRunning[id].workLeft = workLeft;
	}

	/** Get total iterative work left on this worker. */
	getSimTaskWorkAmount() {
		let work = 0;
		for (const t of Object.values(this.simTasksRunning)) {
			work += t.workLeft;
		}
		return work;
	}

	/** Check if worker has a running task with id. */
	hasTaskId(id: string) {
		return !!this.simTasksRunning[id];
	}

	private setTaskActive(id: string, active: boolean) {
		if (active) {
			this.addSimTaskRunning(id + 'task', 1); // Add 1 work to track pending tasks
		} else {
			this.updateSimTask(id + 'task', 0);
		}
	}

	async isWasmWorker() {
		if (!this.onReady || this.shouldDestroy) throw new Error('Disabled worker was used!');
		await this.onReady;
		return this.wasmWorker;
	}

	/** False until the worker is ready, as a request on a worker still loading has not reached the server. */
	get runsNative() {
		return this.ready && !this.wasmWorker;
	}

	addPromiseFunc(id: string, callback: (result: Uint8Array) => void, onError: (error: any) => void) {
		this.taskIdsToPromiseFuncs[id] = [callback, onError];
	}

	ignoreResultId(id: string, durationMs = 5000) {
		this.ignoredResultIds.add(id);
		setTimeout(() => this.ignoredResultIds.delete(id), durationMs);
	}

	async doApiCall(requestName: SimRequest, request: Uint8Array, id: string): Promise<Uint8Array> {
		if (!this.onReady || this.shouldDestroy) throw new Error('Disabled worker was used!');
		if (!id) throw new Error('ApiCall with empty id!');
		this.setTaskActive(id, true);
		await this.onReady.catch(error => {
			this.setTaskActive(id, false);
			throw error;
		});

		const taskPromise = new Promise<Uint8Array>((resolve, reject) => {
			this.taskIdsToPromiseFuncs[id] = [resolve, reject];

			this.postMessage({
				msg: requestName,
				id,
				inputData: request,
			});
		});
		return await taskPromise;
	}

	postMessage(message: WorkerReceiveMessage) {
		if (!this.worker) throw new Error(`Worker ${this.workerId} postMessage while disabled!`);
		this.worker.postMessage(message);
	}

	disable(force = false) {
		this.shouldDestroy = true;
		if (!this.worker || (!force && this.getSimTaskWorkAmount())) return;
		this.terminateWorker();
		this.log('Disabled.');
	}

	private terminateWorker() {
		this.worker?.terminate();
		delete this.worker;
		delete this.onReady;
		delete this.resolveReady;
		delete this.rejectReady;
	}

	enable() {
		this.shouldDestroy = false;
		if (this.worker) return;
		this.setupWorker();
		this.log('Enabled.');
	}

	// Accepts a thunk so a caller whose message is expensive to build - a request or result
	// serialized to JSON - pays nothing outside dev mode. Prefer the thunk form for anything
	// that is not a plain template literal.
	log(s: string | (() => string)) {
		if (isDevMode()) console.log(`Worker ${this.workerId}: ${typeof s === 'function' ? s() : s}`);
	}

	async sendAbortById(requestId: string) {
		const abortReqBinary = AbortRequest.toBinary(AbortRequest.create({ requestId }));
		const rid = generateRequestId(SimRequest.abortById);
		const result = await this.doApiCall(SimRequest.abortById, abortReqBinary, rid);
		return AbortResponse.fromBinary(result);
	}
}
