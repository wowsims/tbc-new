import { describe, expect, it, vi } from 'vitest';

// The addon importer asks GitHub for its version as the module loads; this test reaches it through the host's imports.
vi.hoisted(() => {
	(globalThis as unknown as { fetch: unknown }).fetch = () => Promise.reject(new Error('offline'));
});

import { ErrorOutcome, ErrorOutcomeType } from '@generated/proto/api';

import { SimHostObject } from './individual_sim_ui';

describe('a stopped individual sim', () => {
	// The results manager keeps the last result and its reference through a stop, so the panel shows
	// them again instead of going blank until the next run finishes.
	it.each([
		['shows the last result again', {}, 'showResult'],
		['hides the panel with no result before it', null, 'hideAll'],
	])('%s', async (_name, current, shown) => {
		const panel = { setPending: vi.fn(), showResult: vi.fn(), hideAll: vi.fn() };
		const host = Object.assign(Object.create(SimHostObject.prototype), {
			sim: { runs: { start: () => Promise.resolve(ErrorOutcome.create({ type: ErrorOutcomeType.ErrorOutcomeAborted })) } },
			resultsPanel: panel,
			raidSimResultsManager: { getData: () => ({ current }) },
		}) as SimHostObject<any>;

		await host.runIndividualSim(() => {});

		expect(panel.showResult).toHaveBeenCalledTimes(shown === 'showResult' ? 1 : 0);
		expect(panel.hideAll).toHaveBeenCalledTimes(shown === 'hideAll' ? 1 : 0);
	});
});
