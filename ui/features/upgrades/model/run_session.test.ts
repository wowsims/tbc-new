import { Spec } from '@generated/proto/common';
import i18n from '@i18n/config';
import { fakeHost } from '@sim/testing';
import { toastManager } from '@ui-kit/Toast';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { dbPoolHost } from '../testing/db_pool';
import { flushPromises } from '../testing/fake_tab_host';
import { fixtureRow, RANKING_FIXTURE } from '../testing/ranking_fixture';
import { controllableRun } from '../testing/ui_controllable_run';
import type { RunnerEnv } from './adapters/worker_pool_sim_runner';
import type { PartialRanking } from './engine/rank';
import { candidateSkipNote, hitCapUnknownNote, SET_BONUS_SKIP_REASONS, setBonusSkipNote } from './engine/run-notes';
import { SimCancelled } from './engine/sim-calls';
import type { RunResult } from './run_state';
import type { GearSetOption } from './settings_pool';
import { createUpgradesStore } from './upgrades_store';

const contexts: Array<object> = [];
vi.mock('./run', async importOriginal => ({
	...(await importOriginal<typeof import('./run')>()),
	createRunContext: () => {
		const context = {};
		contexts.push(context);
		return context;
	},
}));

const { createRunSession } = await import('./run_session');

const rowA = fixtureRow(0);
const rowB = fixtureRow(1);
const SETTINGS = { iterations: 500 };
const SIGNATURE = 'page and settings';
const SIM_CANCELLED_TOAST = { variant: 'info', body: i18n.t('sim.notifications.sim_cancelled') };
const ENV = { runner: {} as RunnerEnv, describeError: (error: unknown) => `failed: ${error instanceof Error ? error.message : String(error)}` };

const partialOf = (rows = [rowA]): RunResult =>
	({ ...RANKING_FIXTURE, items: rows, complete: false, durationMs: 9 }) satisfies PartialRanking & { durationMs: number };

let equipped: Array<{ id: number } | null> = [];

const setup = (store = createUpgradesStore({ iterations: 3000 })) => {
	const { runFn, call } = controllableRun();
	const host = fakeHost({
		player: { getGear: () => ({ getEquippedItems: () => equipped }), getSpec: () => Spec.SpecRetributionPaladin },
	});
	const session = createRunSession(store, host, runFn, ENV);
	return { store, session, call, run: () => store.getState().run };
};

beforeEach(() => {
	contexts.length = 0;
	equipped = [];
	vi.spyOn(console, 'info').mockImplementation(() => {});
	vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe('createRunSession', () => {
	it('runs from idle through landed rows to done, keeping the gear and signature of the click', async () => {
		const { session, call, run } = setup();
		equipped = [{ id: 30990 }, null];
		session.start(SETTINGS, SIGNATURE, []);
		equipped = [{ id: 1 }];
		const worn = [30990, ...Array.from({ length: 16 }, () => 0)];
		expect(run()).toMatchObject({ status: 'running', landedRows: [], measuredOn: { wornItemIds: worn, specId: 'ret', inputsSignature: SIGNATURE } });

		call(0).deps.onLanded(rowA);
		expect(run()).toMatchObject({ status: 'running', landedRows: [rowA] });

		call(0).settle({ ...RANKING_FIXTURE, durationMs: 1200, runner: 'WorkerPoolSimRunner' });
		await vi.waitFor(() => expect(run().status).toBe('done'));
		expect(run()).toMatchObject({ result: { durationMs: 1200 }, measuredOn: { wornItemIds: worn, runner: 'WorkerPoolSimRunner' } });
		expect(console.info).toHaveBeenCalledOnce();
	});

	it('keeps the sets picked at the click through a later phase change', async () => {
		const { store, session, call, run } = setup();
		const p3: GearSetOption = { key: 'preset:3:P3', name: 'P3', label: 'P3', phase: 3, kind: 'preset', itemIds: [32332], inPoolCount: 1 };
		session.start(SETTINGS, SIGNATURE, [p3]);
		call(0).settle({ ...RANKING_FIXTURE, durationMs: 1200 });
		await vi.waitFor(() => expect(run().status).toBe('done'));
		store.getState().resetForNewPhase([]);
		expect(store.getState().settings.selectedSetKeys).toEqual([]);
		expect(run()).toMatchObject({ measuredOn: { selectedGearSets: [p3] } });
	});

	it('aborts the run on stop and shows the partial ranking it returns', async () => {
		const { session, call, run } = setup();
		session.start(SETTINGS, SIGNATURE, []);

		session.stop();
		expect(call(0).deps.signal.aborted).toBe(true);
		expect(run()).toMatchObject({ status: 'running', stopping: true });

		call(0).settle(partialOf());
		await vi.waitFor(() => expect(run()).toMatchObject({ status: 'stopped', result: { items: [rowA] } }));
	});

	it('does nothing on stop when no run was started', () => {
		const { session, run } = setup();
		session.stop();
		expect(run().status).toBe('idle');
	});

	it('drops a superseded run’s late rows and result, and does not log it', async () => {
		const { session, call, run } = setup();
		session.start(SETTINGS, SIGNATURE, []);
		session.start(SETTINGS, SIGNATURE, []);
		expect(call(0).deps.signal.aborted).toBe(true);

		call(0).deps.onLanded(rowA);
		call(0).settle(partialOf());
		await flushPromises();
		call(1).deps.onLanded(rowB);
		expect(run()).toMatchObject({ status: 'running', runId: 2, landedRows: [rowB] });
		expect(console.info).not.toHaveBeenCalled();
	});

	it('shows a failed run as an error in the words the caller gave', async () => {
		const { session, call, run } = setup();
		session.start(SETTINGS, SIGNATURE, []);

		call(0).fail(new Error('worker died'));
		await vi.waitFor(() => expect(run()).toMatchObject({ status: 'error', message: 'failed: worker died' }));
	});

	it("sends a failed run's whole error to the console and its own message to one error toast", async () => {
		const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
		const toast = vi.spyOn(toastManager, 'add');
		const { session, call, run } = setup();
		session.start(SETTINGS, SIGNATURE, []);

		const error = new Error('sim error (ErrorOutcome): panic\nStack Trace:\ngoroutine 7 [running]:');
		call(0).fail(error);
		await vi.waitFor(() => expect(run()).toMatchObject({ status: 'error' }));
		expect(consoleError).toHaveBeenCalledWith('[upgrades] the run failed', error);
		expect(toast.mock.calls).toEqual([[{ variant: 'error', body: error.message }]]);
	});

	it('shows no toast for a failed run that was stopped or superseded', async () => {
		const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
		const toast = vi.spyOn(toastManager, 'add');
		const { session, call, run } = setup();
		session.start(SETTINGS, SIGNATURE, []);
		session.stop();
		const error = new Error('refused after Stop');
		call(0).fail(error);
		await vi.waitFor(() => expect(run()).toMatchObject({ status: 'error' }));
		expect(consoleError).toHaveBeenCalledWith('[upgrades] the run failed', error);

		session.start(SETTINGS, SIGNATURE, []);
		session.start(SETTINGS, SIGNATURE, []);
		call(1).fail(new Error('superseded'));
		await flushPromises();
		expect(toast).not.toHaveBeenCalled();
	});

	describe('how a run settles around Stop', () => {
		it('drops a run that Stop ended before it measured anything, with one Sim cancelled toast', async () => {
			const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
			const toast = vi.spyOn(toastManager, 'add');
			const { session, call, run } = setup();
			session.start(SETTINGS, SIGNATURE, []);
			session.stop();
			session.stop();
			call(0).fail(new SimCancelled());
			await vi.waitFor(() => expect(run()).toEqual({ status: 'idle', runId: 1 }));
			expect(toast.mock.calls).toEqual([[SIM_CANCELLED_TOAST]]);
			expect(consoleError).not.toHaveBeenCalled();
		});

		it('shows no Sim cancelled toast for a run that a new run or an unmount ended', async () => {
			const toast = vi.spyOn(toastManager, 'add');
			const { session, call } = setup();
			session.start(SETTINGS, SIGNATURE, []);
			session.start(SETTINGS, SIGNATURE, []);
			call(0).fail(new SimCancelled());
			session.dispose();
			call(1).fail(new SimCancelled());
			await flushPromises();
			expect(toast).not.toHaveBeenCalled();
		});

		it('shows no Sim cancelled toast for a run that finished, or finished before Stop reached it', async () => {
			const toast = vi.spyOn(toastManager, 'add');
			const { session, call, run } = setup();
			session.start(SETTINGS, SIGNATURE, []);
			call(0).settle({ ...RANKING_FIXTURE, substitutions: [], durationMs: 1 });
			await vi.waitFor(() => expect(run().status).toBe('done'));

			session.start(SETTINGS, SIGNATURE, []);
			session.stop();
			call(1).settle({ ...RANKING_FIXTURE, substitutions: [], durationMs: 1 });
			await vi.waitFor(() => expect(run()).toMatchObject({ runId: 2, status: 'done' }));
			expect(toast).not.toHaveBeenCalled();
		});

		it('shows one Sim cancelled toast when Stop ends a run with some rows kept', async () => {
			const toast = vi.spyOn(toastManager, 'add');
			const { session, call, run } = setup();
			session.start(SETTINGS, SIGNATURE, []);
			session.stop();
			session.stop();
			call(0).settle({ ...partialOf(), substitutions: [] });
			await vi.waitFor(() => expect(run()).toMatchObject({ status: 'stopped', result: { items: [rowA] } }));
			expect(toast.mock.calls).toEqual([[SIM_CANCELLED_TOAST]]);
		});

		it('shows one Sim cancelled toast for a stopped run that a new run overtook, and none for the new run', async () => {
			const toast = vi.spyOn(toastManager, 'add');
			const { session, call, run } = setup();
			session.start(SETTINGS, SIGNATURE, []);
			session.stop();
			session.start(SETTINGS, SIGNATURE, []);
			call(0).settle({ ...partialOf(), substitutions: [] });
			await flushPromises();
			expect(toast.mock.calls).toEqual([[SIM_CANCELLED_TOAST]]);
			call(1).settle({ ...RANKING_FIXTURE, substitutions: [], durationMs: 1 });
			await vi.waitFor(() => expect(run()).toMatchObject({ runId: 2, status: 'done' }));

			session.start(SETTINGS, SIGNATURE, []);
			session.stop();
			session.start(SETTINGS, SIGNATURE, []);
			call(2).fail(new SimCancelled());
			call(3).settle({ ...RANKING_FIXTURE, substitutions: [], durationMs: 1 });
			await vi.waitFor(() => expect(run()).toMatchObject({ runId: 4, status: 'done' }));
			expect(toast.mock.calls).toEqual([[SIM_CANCELLED_TOAST], [SIM_CANCELLED_TOAST]]);
		});

		it('does not drop a SimCancelled failure when Stop was not pressed', async () => {
			vi.spyOn(console, 'error').mockImplementation(() => {});
			const { session, call, run } = setup();
			session.start(SETTINGS, SIGNATURE, []);
			call(0).fail(new SimCancelled());
			await vi.waitFor(() => expect(run()).toMatchObject({ status: 'error' }));
		});

		it("a new session counts on from a dropped run's id", async () => {
			const first = setup();
			for (let i = 0; i < 3; i++) first.session.start(SETTINGS, SIGNATURE, []);
			first.session.stop();
			first.call(2).fail(new SimCancelled());
			await vi.waitFor(() => expect(first.run()).toEqual({ status: 'idle', runId: 3 }));

			const second = setup(first.store);
			second.session.start(SETTINGS, SIGNATURE, []);
			expect(second.run()).toMatchObject({ status: 'running', runId: 4 });
		});
	});

	describe('a run that ends with failed sims', () => {
		const setBonus = { setName: 'Justicar Battlegear', threshold: 4 as const };
		const failures = [
			candidateSkipNote({
				kind: 'repair',
				itemId: 32461,
				name: 'Furious Gizmatic Goggles',
				slot: 'head',
				reason: 'no gem layout activates meta 32409',
			}),
			setBonusSkipNote({ ...setBonus, reason: SET_BONUS_SKIP_REASONS.metaOff('no gem layout activates meta 32409') }),
			hitCapUnknownNote(),
			setBonusSkipNote({ ...setBonus, reason: SET_BONUS_SKIP_REASONS.simFailed('HTTP 500 from /raidSimAsync: first\nStack Trace:') }),
			candidateSkipNote({ kind: 'sim', itemId: 29283, name: 'Violet Signet of the Master Assassin', slot: 'finger1', reason: 'worker died' }),
		];
		const ranking = (substitutions: RunResult['substitutions']) => ({ ...RANKING_FIXTURE, substitutions, durationMs: 9 });

		it("shows one error toast with the first failed call's own message, in the notes list's order", async () => {
			const toast = vi.spyOn(toastManager, 'add');
			const { session, call, run } = setup();
			session.start(SETTINGS, SIGNATURE, []);
			call(0).settle(ranking(failures));
			await vi.waitFor(() => expect(run().status).toBe('done'));
			expect(toast.mock.calls).toEqual([[{ variant: 'error', body: 'HTTP 500 from /raidSimAsync: first\nStack Trace:' }]]);
		});

		it('shows only the Sim cancelled toast for a run with no failed call, failed calls after Stop and a superseded run', async () => {
			const toast = vi.spyOn(toastManager, 'add');
			const { session, call, run } = setup();
			session.start(SETTINGS, SIGNATURE, []);
			call(0).settle(ranking(failures.slice(0, 3)));
			await vi.waitFor(() => expect(run().status).toBe('done'));

			session.start(SETTINGS, SIGNATURE, []);
			session.stop();
			call(1).settle({ ...partialOf(), substitutions: failures });
			await vi.waitFor(() => expect(run().status).toBe('stopped'));

			session.start(SETTINGS, SIGNATURE, []);
			session.start(SETTINGS, SIGNATURE, []);
			call(2).settle(ranking(failures));
			await flushPromises();
			expect(toast.mock.calls).toEqual([[SIM_CANCELLED_TOAST]]);
		});
	});

	it('logs the pool lines of the page the run drew from', async () => {
		const page = dbPoolHost('ret');
		const player = {
			...page.player,
			getGear: () => ({ getEquippedItems: () => equipped }),
			getSpec: () => Spec.SpecRetributionPaladin,
		};
		const host = fakeHost({ sim: page.sim, individualConfig: page.individualConfig, player } as Parameters<typeof fakeHost>[0]);
		const { runFn, call } = controllableRun();
		const session = createRunSession(createUpgradesStore({ iterations: 3000 }), host, runFn, ENV);

		session.start(SETTINGS, SIGNATURE, []);
		call(0).settle({ ...RANKING_FIXTURE, durationMs: 1200, runner: 'WorkerPoolSimRunner' });
		await vi.waitFor(() => expect(console.info).toHaveBeenCalledOnce());

		const lines = vi.mocked(console.info).mock.calls.map(([line]) => String(line));
		expect(lines).toHaveLength(1);
		for (const line of lines) expect(line).toMatch(/pool source: wowsims db \(\d+ entries\)/);
	});

	it('builds the run context once, on first use, and reuses it across runs', () => {
		const { session, call } = setup();
		session.start(SETTINGS, SIGNATURE, []);
		expect(contexts).toHaveLength(0);

		const first = call(0).deps.getRunContext();
		session.start(SETTINGS, SIGNATURE, []);
		expect(call(1).deps.getRunContext()).toBe(first);
		expect(contexts).toHaveLength(1);
	});

	it('aborts the run on dispose', () => {
		const { session, call } = setup();
		session.start(SETTINGS, SIGNATURE, []);
		call(0).deps.getRunContext();

		session.dispose();
		expect(call(0).deps.signal.aborted).toBe(true);
	});

	it('runs again after dispose, with the same run context and the run id counting on (StrictMode remount)', async () => {
		const { session, call, run } = setup();
		session.start(SETTINGS, SIGNATURE, []);
		const first = call(0).deps.getRunContext();
		session.dispose();

		session.start(SETTINGS, SIGNATURE, []);
		expect(run()).toMatchObject({ status: 'running', runId: 2 });
		expect(call(1).deps.getRunContext()).toBe(first);
		expect(contexts).toHaveLength(1);

		call(1).deps.onLanded(rowA);
		expect(run()).toMatchObject({ landedRows: [rowA] });
		call(1).settle({ ...RANKING_FIXTURE, durationMs: 1 });
		await vi.waitFor(() => expect(run().status).toBe('done'));
	});

	it('continues the store’s run ids in a new session, so an older session’s late row is dropped (remount mid-run)', () => {
		const first = setup();
		first.session.start(SETTINGS, SIGNATURE, []);
		first.session.dispose();

		const second = setup(first.store);
		second.session.start(SETTINGS, SIGNATURE, []);
		first.call(0).deps.onLanded(rowA);
		expect(second.run()).toMatchObject({ status: 'running', runId: 2, landedRows: [] });

		second.call(0).deps.onLanded(rowB);
		expect(second.run()).toMatchObject({ status: 'running', runId: 2, landedRows: [rowB] });
	});
});
