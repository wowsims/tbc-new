import { AsyncAPIResult, ProgressMetrics } from '@generated/proto/api';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { WorkerReceiveMessage, WorkerSendMessage } from './types';
import { setupHttpWorker } from './worker_http';

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('the http worker', () => {
	it('fails an async request whose progress the server dropped before its final result', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		let listener: ((event: { data: WorkerReceiveMessage }) => Promise<void>) | undefined;
		const posted: WorkerSendMessage[] = [];
		vi.stubGlobal('addEventListener', (_type: string, l: typeof listener) => (listener = l));
		vi.stubGlobal('postMessage', (message: WorkerSendMessage) => posted.push(message));
		const answers = [
			new Response(AsyncAPIResult.toBinary(AsyncAPIResult.create({ progressId: 'p' })) as BodyInit),
			new Response(ProgressMetrics.toBinary(ProgressMetrics.create({ completedIterations: 5 })) as BodyInit),
			new Response(null, { status: 204 }),
		];
		vi.stubGlobal('fetch', () => Promise.resolve(answers.shift()));
		setupHttpWorker('');

		await listener?.({ data: { msg: 'raidSimAsync', id: 'raidSimAsync-1', inputData: new Uint8Array() } as WorkerReceiveMessage });

		expect(posted.at(-1)).toMatchObject({ msg: 'raidSimAsync', id: 'raidSimAsync-1', error: expect.stringContaining('no longer holds') });
	});
});
