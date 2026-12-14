import type { PartialRanking, RankedItem, Ranking } from './engine/rank';
import type { SpecId } from './engine/types';
import type { GearSetOption } from './settings_pool';

export type RunSettings = {
	iterations: number;
	excludedSources?: readonly string[];
	selectedGearSetKeys?: readonly string[];
	selectedGearSetItemIds?: readonly number[];
	prune?: boolean;
};

export const TAB_DEFAULT_ITERATIONS = 3000;

export const runIterations = (iterations: number): number => (iterations > 0 ? Math.floor(iterations) : TAB_DEFAULT_ITERATIONS);

export type FinishedRanking = Ranking & { durationMs?: number };
export type StoppedRanking = PartialRanking & { durationMs: number };
export type RunResult = FinishedRanking | StoppedRanking;

export type RunnerName = 'WorkerPoolSimRunner';

export type RunOutcome = RunResult & { runner?: RunnerName };

export type MeasuredOn = {
	wornItemIds?: readonly number[];
	specId?: SpecId;
	inputsSignature?: string;
	runner?: RunnerName;
	selectedGearSets?: readonly GearSetOption[];
};

export type RunState =
	| { status: 'idle'; runId?: number }
	| { status: 'running'; runId: number; startedAt: number; landedRows: readonly RankedItem[]; stopping: boolean; measuredOn?: MeasuredOn }
	| { status: 'done'; runId: number; result: FinishedRanking; measuredOn?: MeasuredOn }
	| { status: 'stopped'; runId: number; result: StoppedRanking; measuredOn?: MeasuredOn }
	| { status: 'error'; runId: number; message: string };

export const IDLE_RUN: RunState = { status: 'idle' };

type RunningState = Extract<RunState, { status: 'running' }>;

const withRunner = (measuredOn: MeasuredOn | undefined, runner: RunnerName | undefined): MeasuredOn | undefined =>
	runner ? { ...measuredOn, runner } : measuredOn;

const isCurrentRun = (state: RunState, runId: number): state is RunningState => state.status === 'running' && state.runId === runId;

export const runStarted = (runId: number, startedAt: number, measuredOn?: MeasuredOn): RunState => ({
	status: 'running',
	runId,
	startedAt,
	landedRows: [],
	stopping: false,
	measuredOn,
});

export const rowLanded = (state: RunState, runId: number, row: RankedItem): RunState =>
	isCurrentRun(state, runId) ? { ...state, landedRows: [...state.landedRows, row] } : state;

export const stopRequested = (state: RunState, runId: number): RunState => (isCurrentRun(state, runId) ? { ...state, stopping: true } : state);

export function runSettled(state: RunState, runId: number, outcome: RunOutcome): RunState {
	if (!isCurrentRun(state, runId)) return state;
	const { runner, ...result } = outcome;
	const measuredOn = withRunner(state.measuredOn, runner);
	return result.complete ? { status: 'done', runId, result, measuredOn } : { status: 'stopped', runId, result, measuredOn };
}

export const runFailed = (state: RunState, runId: number, message: string): RunState =>
	isCurrentRun(state, runId) ? { status: 'error', runId, message } : state;

export const runStoppedWithoutResult = (state: RunState, runId: number): RunState => (isCurrentRun(state, runId) ? { status: 'idle', runId } : state);

export function visibleRows(run: RunState): readonly RankedItem[] {
	switch (run.status) {
		case 'running':
			return run.landedRows;
		case 'done':
			return run.result.items;
		case 'stopped':
			return run.result.items.filter(row => row.simmed !== false);
		default:
			return [];
	}
}

export const measuredOnOf = (run: RunState): MeasuredOn | undefined =>
	run.status === 'running' || run.status === 'done' || run.status === 'stopped' ? run.measuredOn : undefined;
