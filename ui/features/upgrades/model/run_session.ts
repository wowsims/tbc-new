import type { Spec } from '@generated/proto/common';
import i18n from '@i18n/config';
import type { IndividualSimHost } from '@sim/sim_host';
import { toastManager } from '@ui-kit/Toast';

import { equippedItemIds } from './adapters/player_gear_source';
import type { RunnerEnv } from './adapters/worker_pool_sim_runner';
import { type AssumptionsContext, assumptionsLine, noteConsoleLines } from './assumptions';
import type { Ranking } from './engine/rank';
import { SimCancelled } from './engine/sim-calls';
import { clearProgress } from './progress_channel';
import { createRunContext, type RunContext, type RunFn } from './run';
import type { MeasuredOn, RunSettings } from './run_state';
import type { GearSetOption } from './settings_pool';
import { specIdFor } from './spec_id';
import type { UpgradesStore } from './upgrades_store';

export type RunSessionEnv = {
	runner: RunnerEnv;
	describeError: (error: unknown) => string;
};

export type RunSession = {
	start: (settings: RunSettings, inputsSignature: string, selectedGearSets: readonly GearSetOption[]) => void;
	stop: () => void;
	dispose: () => void;
};

const measuredOnPage = (host: IndividualSimHost<Spec>, inputsSignature: string, selectedGearSets: readonly GearSetOption[]): MeasuredOn => ({
	wornItemIds: equippedItemIds(host.player),
	specId: specIdFor(host.player.getSpec()),
	inputsSignature,
	selectedGearSets,
});

const logAssumptions = (result: Pick<Ranking, 'assumptions' | 'cutoff' | 'substitutions'>, context: AssumptionsContext) => {
	console.info(assumptionsLine(result, context));
	for (const line of noteConsoleLines(result.substitutions)) console.warn(line);
};

const STOP_PRESSED = 'stop-pressed';

const toastIfStopPressed = (signal: AbortSignal) => {
	if (signal.reason === STOP_PRESSED) toastManager.add({ variant: 'info', body: i18n.t('sim.notifications.sim_cancelled') });
};

const toastErrorMessage = (error: unknown) => {
	const errorMessage = error instanceof Error ? error.message : typeof error === 'string' ? error : undefined;
	if (errorMessage) toastManager.add({ variant: 'error', body: errorMessage });
};

export function createRunSession(store: UpgradesStore, host: IndividualSimHost<Spec>, runFn: RunFn, env: RunSessionEnv): RunSession {
	let controller: AbortController | null = null;
	const stored = store.getState().run;
	let runId = stored.runId ?? 0;
	let context: RunContext | null = null;

	const start = (settings: RunSettings, inputsSignature: string, selectedGearSets: readonly GearSetOption[]) => {
		controller?.abort();
		const current = new AbortController();
		controller = current;
		const id = ++runId;

		clearProgress(host.player);
		const measuredOn = measuredOnPage(host, inputsSignature, selectedGearSets);
		store.getState().startRun(id, Date.now(), measuredOn);
		runFn(host, settings, {
			signal: current.signal,
			onLanded: row => store.getState().landRow(id, row),
			getRunContext: () => (context ??= createRunContext(env.runner, host.sim)),
		}).then(
			result => {
				store.getState().settleRun(id, result);
				if (!result.complete) toastIfStopPressed(current.signal);
				if (id !== runId) return;
				logAssumptions(result, { settings, host });
				if (!current.signal.aborted) toastErrorMessage(result.substitutions.find(s => s.error?.trim())?.error);
			},
			(error: unknown) => {
				if (current.signal.aborted && error instanceof SimCancelled) {
					store.getState().dropStoppedRun(id);
					toastIfStopPressed(current.signal);
					return;
				}
				if (id === runId) {
					console.error('[upgrades] the run failed', error);
					if (!current.signal.aborted) toastErrorMessage(error);
				}
				store.getState().failRun(id, env.describeError(error));
			},
		);
	};

	const stop = () => {
		if (!controller) return;
		controller.abort(STOP_PRESSED);
		store.getState().requestStop(runId);
	};

	const dispose = () => {
		controller?.abort();
	};

	return { start, stop, dispose };
}
