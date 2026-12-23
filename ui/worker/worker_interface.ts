import type { SimRequest, WorkerReceiveMessage, WorkerSendMessage } from './types';

export type HandlerProgressCallback = (outputData: Uint8Array) => void;
export type HandlerFunction = (data: Uint8Array, progress: HandlerProgressCallback, id: string, msg: SimRequest) => Uint8Array | Promise<Uint8Array>;
export type Handlers = Record<SimRequest, HandlerFunction>;

/**
 * Communication with the UI.
 */
export class WorkerInterface {
	private _workerId = '';
	private readonly handlers: Handlers;

	/** @param runtimeStopped Whether the sim runtime in this worker has stopped. Only the wasm worker has one. */
	constructor(handlers: Handlers, runtimeStopped?: () => boolean) {
		this.handlers = handlers;

		addEventListener('message', async ({ data }: MessageEvent<WorkerReceiveMessage>) => {
			// Handled by the wasm boot listener in sim_worker.ts, not by the request API.
			if (data.msg === 'wasmModule') {
				return;
			}
			const { id, msg, inputData } = data;

			if (msg === 'setID') {
				this._workerId = id;
				this.postMessage({ msg: 'idConfirm' });
				return;
			}

			const handlerFunc = this.handlers?.[msg];

			if (!handlerFunc) {
				console.error(`Request msg: ${msg}, id: ${id}, is not handled!`);
				this.postMessage({ msg, id, outputData: new Uint8Array() });
				return;
			}

			const progressCallback: HandlerProgressCallback = prog => {
				this.postMessage({
					msg: 'progress',
					id: `${id}progress`,
					outputData: prog,
				});
			};

			try {
				const outputData = await handlerFunc(inputData, progressCallback, id, msg);
				// A panic no handler recovers exits the Go runtime during the call, which then answers undefined;
				// every later call throws.
				if (runtimeStopped?.()) throw new Error(`The sim runtime stopped while answering ${msg}.`);
				this.postMessage({ msg, id, outputData });
			} catch (error) {
				// A trap or a stack overflow leaves the runtime unusable. Rethrown, it reaches the page as one between
				// messages does.
				if (runtimeStopped && (error instanceof WebAssembly.RuntimeError || error instanceof RangeError)) {
					reportError(error);
					return;
				}
				const errorMessage = error instanceof Error ? error.message : String(error);
				console.error(errorMessage);
				this.postMessage({ msg, id, outputData: new Uint8Array(), error: errorMessage, stopped: !!runtimeStopped?.() });
			}
		});
	}

	private postMessage(m: WorkerSendMessage) {
		postMessage(m);
	}

	get workerId() {
		return this._workerId;
	}

	/** Tell UI that the sim runtime has stopped, which a goroutine panicking after its call returned does with no call to report it. */
	reportStopped() {
		this.postMessage({ msg: 'stopped', error: 'The sim runtime stopped.' });
	}

	/**
	 * Tell UI that the worker is ready.
	 * @param isWasm true if worker is using wasm.
	 */
	ready(isWasm: boolean) {
		this.postMessage({ msg: 'ready', outputData: new Uint8Array([+isWasm]) });
	}
}
