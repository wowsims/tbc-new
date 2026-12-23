import { afterEach, describe, expect, it, vi } from 'vitest';

import { SimRequest, type WorkerReceiveMessage, type WorkerSendMessage } from './types';

// The wasm exports sim_worker.ts hands to its WorkerInterface, which the Go runtime defines as globals.
const WASM_EXPORTS = [
	'computeStats',
	'computeStatsJson',
	'reforgeOptimizeAsync',
	'raidSim',
	'raidSimJson',
	'raidSimAsync',
	'bulkCombinationCount',
	'bulkCandidates',
	'statWeights',
	'statWeightsAsync',
	'statWeightRequests',
	'statWeightCompute',
	'statSweepAsync',
	'statSweepRequests',
	'roundDecide',
	'resolvePresims',
	'abortById',
	'simlNames',
	'simlParse',
	'simlPrint',
	'bulkRankingOpen',
	'bulkRankingDecide',
	'bulkRankingClose',
	'raidSimResultCombinationOpen',
	'raidSimResultCombinationAdd',
	'raidSimResultCombinationClose',
];

// Boots sim_worker.ts on a Go runtime whose run() calls wasmready, as the Go main does, and resolves when `exit` is called.
// With `stopsAtOnce` it returns before that.
const boot = async ({ stopsAtOnce = false } = {}) => {
	const listeners: Array<(event: { data: WorkerReceiveMessage }) => void> = [];
	const posted: WorkerSendMessage[] = [];
	let exit = () => {};
	class FakeGo {
		exited = false;
		importObject = {};
		run() {
			if (stopsAtOnce) return Promise.resolve();
			globalThis.wasmready();
			return new Promise<void>(resolve => {
				exit = () => {
					this.exited = true;
					resolve();
				};
			});
		}
	}
	WASM_EXPORTS.forEach(name => vi.stubGlobal(name, vi.fn()));
	vi.stubGlobal('Go', FakeGo);
	vi.stubGlobal('addEventListener', (_type: string, listener: (typeof listeners)[number]) => listeners.push(listener));
	vi.stubGlobal('removeEventListener', () => {});
	vi.stubGlobal('postMessage', (message: WorkerSendMessage) => posted.push(message));
	vi.spyOn(WebAssembly, 'instantiate').mockResolvedValue({} as never);

	await import('./sim_worker');
	listeners.forEach(listener => listener({ data: { msg: 'wasmModule', module: {} as WebAssembly.Module } }));
	if (!stopsAtOnce) await vi.waitFor(() => expect(posted.map(message => message.msg)).toContain('ready'));
	const send = (message: Partial<WorkerReceiveMessage>) => listeners.forEach(listener => listener({ data: message as WorkerReceiveMessage }));
	return { posted, exit: () => exit(), send };
};

afterEach(() => {
	vi.resetModules();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe('sim_worker', () => {
	// A goroutine that panics after the call that started it returned stops the runtime with no call to report it, so
	// a run waiting on this worker stayed pending until the next call reached it.
	it('tells the pool as soon as the Go runtime stops, whether or not a call is running', async () => {
		const { posted, exit } = await boot();
		expect(posted.map(message => message.msg)).not.toContain('stopped');

		exit();

		await vi.waitFor(() => expect(posted.map(message => message.msg)).toContain('stopped'));
	});

	it('reports a Go runtime that stops before it is ready to the page', async () => {
		const reportError = vi.fn();
		vi.stubGlobal('reportError', reportError);

		await boot({ stopsAtOnce: true });

		await vi.waitFor(() => expect(reportError).toHaveBeenCalledOnce());
		expect(reportError.mock.calls[0][0].message).toContain('failed to start');
	});

	it('hands the sim its name table before the first SIML request, once, and again after a fetch that failed', async () => {
		const { posted, send } = await boot();
		const answered = (id: string) => vi.waitFor(() => expect(posted.map(message => message.id)).toContain(id));
		const table = new Uint8Array([1, 2]);
		const fetchTable = vi.fn().mockResolvedValueOnce({ ok: false, status: 503 });
		fetchTable.mockResolvedValue({ ok: true, arrayBuffer: () => Promise.resolve(table.buffer) });
		vi.stubGlobal('fetch', fetchTable);
		const { simlNames, simlParse } = globalThis as unknown as Record<string, ReturnType<typeof vi.fn>>;
		simlNames.mockReturnValue('');
		simlParse.mockImplementation(() => new Uint8Array([simlNames.mock.calls.length]));

		send({ msg: SimRequest.simlParse, id: 'failed', inputData: new Uint8Array() });
		await answered('failed');
		expect(simlParse).not.toHaveBeenCalled();

		send({ msg: SimRequest.simlParse, id: 'first', inputData: new Uint8Array() });
		await answered('first');
		send({ msg: SimRequest.simlPrint, id: 'second', inputData: new Uint8Array() });
		await answered('second');

		expect(simlNames.mock.calls).toEqual([[table]]);
		expect(posted.find(message => message.id === 'first')).toMatchObject({ outputData: new Uint8Array([1]) });
		expect(fetchTable).toHaveBeenCalledTimes(2);
	});
});
