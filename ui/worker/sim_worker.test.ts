import { afterEach, describe, expect, it, vi } from 'vitest';

import type { WorkerReceiveMessage, WorkerSendMessage } from './types';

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
	'bulkRankingOpen',
	'bulkRankingDecide',
	'bulkRankingClose',
	'raidSimResultCombinationOpen',
	'raidSimResultCombinationAdd',
	'raidSimResultCombinationClose',
];

// Boots sim_worker.ts on a Go runtime whose run() calls wasmready, as the Go main does, and resolves when `exit` is called.
const boot = async () => {
	const listeners: Array<(event: { data: WorkerReceiveMessage }) => void> = [];
	const posted: WorkerSendMessage[] = [];
	let exit = () => {};
	class FakeGo {
		exited = false;
		importObject = {};
		run() {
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
	await vi.waitFor(() => expect(posted.map(message => message.msg)).toContain('ready'));
	return { posted, exit: () => exit() };
};

afterEach(() => {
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
});
