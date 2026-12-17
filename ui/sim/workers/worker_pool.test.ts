import { AbortRequest, ProgressMetrics, RaidSimRequest, RaidSimResult, SimOptions } from '@generated/proto/api';
import type { WorkerReceiveMessage, WorkerSendMessage } from '@worker/types';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { SimSignals } from '../sim_signal_manager';
import { noop } from '../utils/misc';
import { WorkerPool } from './worker_pool';

// A sim worker that is ready at once, unless `readyAtOnce` is off, and answers every raid sim with its final result,
// or every request the way `answer` says.
class FakeWorker {
	static instances: FakeWorker[] = [];
	static answerRaidSims = true;
	static readyAtOnce = true;
	static wasm = true;
	static answer: (message: WorkerReceiveMessage) => WorkerSendMessage | undefined = () => undefined;
	readonly posted: WorkerReceiveMessage[] = [];
	terminated = false;
	private listener: (event: { data: WorkerSendMessage }) => void = noop;

	constructor() {
		FakeWorker.instances.push(this);
	}

	addEventListener(_type: 'message', listener: (event: { data: WorkerSendMessage }) => void) {
		this.listener = listener;
		if (FakeWorker.readyAtOnce) queueMicrotask(() => this.becomeReady());
	}

	becomeReady() {
		this.listener({ data: { msg: 'ready', outputData: new Uint8Array([+FakeWorker.wasm]) } as WorkerSendMessage });
	}

	postMessage(message: WorkerReceiveMessage) {
		this.posted.push(message);
		const answer = FakeWorker.answer(message);
		if (answer) {
			queueMicrotask(() => this.listener({ data: answer }));
			return;
		}
		if (message.msg !== 'raidSimAsync' || !FakeWorker.answerRaidSims) return;
		const outputData = ProgressMetrics.toBinary(ProgressMetrics.create({ finalRaidResult: RaidSimResult.create({ iterationsDone: 1 }) }));
		queueMicrotask(() => this.listener({ data: { msg: 'raidSimAsync', id: message.id, outputData } as WorkerSendMessage }));
	}

	terminate() {
		this.terminated = true;
	}
}

const signals = { abort: { onTrigger: () => noop } } as unknown as SimSignals;

const raidSimsPosted = () => FakeWorker.instances.map(worker => worker.posted.filter(message => message.msg === 'raidSimAsync').length);

const request = (requestId: string) => RaidSimRequest.create({ requestId, simOptions: SimOptions.create({ iterations: 1 }) });

beforeEach(() => {
	FakeWorker.instances = [];
	FakeWorker.answerRaidSims = true;
	FakeWorker.readyAtOnce = true;
	FakeWorker.wasm = true;
	FakeWorker.answer = () => undefined;
	vi.stubGlobal('Worker', FakeWorker);
});

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('WorkerPool.raidSimAsync', () => {
	it('runs on the worker at the index it is given, whichever worker is least busy', async () => {
		const pool = new WorkerPool(3);

		const result = await pool.raidSimAsync(request('pinned'), noop, signals, 2);

		expect(result.iterationsDone).toBe(1);
		expect(raidSimsPosted()).toEqual([0, 0, 1]);
	});

	it('runs on the least busy worker when the pool no longer has the index', async () => {
		const pool = new WorkerPool(3);
		pool.setNumWorkers(2);

		await pool.raidSimAsync(request('dropped'), noop, signals, 2);

		expect(raidSimsPosted()).toEqual([1, 0, 0]);
	});
});

describe('WorkerPool.abortOnServer', () => {
	const abortsAfter = async (wasm: boolean) => {
		FakeWorker.wasm = wasm;
		const fetch = vi.fn((_url: string, _init: RequestInit) => Promise.resolve(new Response()));
		vi.stubGlobal('fetch', fetch);
		const pool = new WorkerPool(1);
		await pool.raidSimAsync(request('finished'), noop, signals);
		FakeWorker.answerRaidSims = false;
		void pool.raidSimAsync(request('running'), noop, signals);
		await vi.waitFor(() => expect(raidSimsPosted()).toEqual([2]));

		pool.abortOnServer();

		return fetch.mock.calls;
	};

	it('sends the server an abort that outlives the page for each request still running', async () => {
		const [[url, init], ...rest] = await abortsAfter(false);
		expect([url, init.method, init.keepalive, rest]).toEqual(['/abortById', 'POST', true, []]);
		expect(AbortRequest.fromBinary(init.body as Uint8Array).requestId).toBe('running');
	});

	it('sends nothing for a wasm run, which stops with its worker', async () => {
		expect(await abortsAfter(true)).toEqual([]);
	});

	it('sends nothing for a request on a worker still loading, which has not reached the server', async () => {
		FakeWorker.wasm = false;
		FakeWorker.readyAtOnce = false;
		const fetch = vi.fn((_url: string, _init: RequestInit) => Promise.resolve(new Response()));
		vi.stubGlobal('fetch', fetch);
		const pool = new WorkerPool(1);
		const raidSim = pool.raidSimAsync(request('loading'), noop, signals);
		await new Promise(resolve => setTimeout(resolve));

		pool.abortOnServer();
		FakeWorker.instances[0].becomeReady();

		await raidSim;
		expect(fetch).not.toHaveBeenCalled();
	});
});
