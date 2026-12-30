import { subscribeWithSelector } from 'zustand/middleware';
import { createStore } from 'zustand/vanilla';

import type { RankedItem } from './engine/rank';
import type { ContentPhase } from './engine/types';
import type { ExportFlavor } from './export';
import { NO_VIEW_TOGGLES, type ViewToggleState, withHiddenSourceToggled } from './results_view';
import {
	IDLE_RUN,
	type MeasuredOn,
	rowLanded,
	runFailed,
	type RunOutcome,
	runSettled,
	runStarted,
	type RunState,
	runStoppedWithoutResult,
	stopRequested,
} from './run_state';
import {
	afterPhaseChange,
	appliedSettings,
	initialSettings,
	type SettingsScope,
	type SettingsState,
	withExcludedSourceToggled,
	withGearSetToggled,
	withIterations,
	withoutUnofferedExclusions,
	withPrune,
} from './settings_state';

export type ResultsSort = Array<{ id: string; desc: boolean }>;

export type UpgradesData = {
	run: RunState;
	settings: SettingsState;
	sort: ResultsSort;
	view: ViewToggleState;
	hiddenSources: readonly string[];
	exportFlavour: ExportFlavor;
};

export type UpgradesActions = {
	startRun: (runId: number, startedAt: number, measuredOn?: MeasuredOn) => void;
	landRow: (runId: number, row: RankedItem) => void;
	requestStop: (runId: number) => void;
	settleRun: (runId: number, outcome: RunOutcome) => void;
	failRun: (runId: number, message: string) => void;
	dropStoppedRun: (runId: number) => void;
	toggleExcludedSource: (key: string, scope: SettingsScope | undefined) => void;
	toggleGearSet: (key: string, scope: SettingsScope | undefined) => void;
	setPrune: (prune: boolean, scope: SettingsScope | undefined) => void;
	setIterations: (iterations: number, scope: SettingsScope | undefined) => void;
	resetForNewPhase: (poolSourceKeys: readonly string[]) => void;
	dropUnofferedExclusions: (poolSourceKeys: readonly string[]) => void;
	setSort: (sort: ResultsSort) => void;
	setViewToggle: (toggle: keyof ViewToggleState, on: boolean) => void;
	toggleHiddenSource: (key: string) => void;
	setHiddenSources: (keys: readonly string[]) => void;
	setExportFlavor: (flavor: ExportFlavor) => void;
};

export type UpgradesState = UpgradesData & UpgradesActions;

export type InitialSettings = { iterations: number };

export type RestoredTab = {
	settings?: Partial<SettingsState>;
	sort?: ResultsSort;
	view?: Partial<ViewToggleState>;
	hiddenSources?: readonly string[];
	exportFlavour?: ExportFlavor;
};

export type UpgradesStore = ReturnType<typeof createUpgradesStore>;

export function createUpgradesStore(initial: InitialSettings, restored: RestoredTab = {}) {
	return createStore<UpgradesState>()(
		subscribeWithSelector((set): UpgradesState => {
			const setRun = (next: (run: RunState) => RunState) =>
				set(state => {
					const run = next(state.run);
					return run === state.run ? state : { run };
				});
			const setSettings = (next: (settings: SettingsState) => SettingsState) =>
				set(state => {
					const settings = next(state.settings);
					return settings === state.settings ? state : { settings };
				});
			const changeWithDefaults = (scope: SettingsScope | undefined, change: (settings: SettingsState) => SettingsState) =>
				setSettings(settings => change(appliedSettings(settings, scope)));

			return {
				run: IDLE_RUN,
				settings: { ...initialSettings(initial), ...restored.settings },
				sort: restored.sort ?? [],
				view: { ...NO_VIEW_TOGGLES, ...restored.view },
				hiddenSources: restored.hiddenSources ?? [],
				exportFlavour: restored.exportFlavour ?? 'token',

				startRun: (runId, startedAt, measuredOn) => setRun(() => runStarted(runId, startedAt, measuredOn)),
				landRow: (runId, row) => setRun(run => rowLanded(run, runId, row)),
				requestStop: runId => setRun(run => stopRequested(run, runId)),
				settleRun: (runId, outcome) => setRun(run => runSettled(run, runId, outcome)),
				failRun: (runId, message) => setRun(run => runFailed(run, runId, message)),
				dropStoppedRun: runId => setRun(run => runStoppedWithoutResult(run, runId)),

				toggleExcludedSource: (key, scope) => changeWithDefaults(scope, settings => withExcludedSourceToggled(settings, key)),
				toggleGearSet: (key, scope) => changeWithDefaults(scope, settings => withGearSetToggled(settings, key)),
				setPrune: (prune, scope) => changeWithDefaults(scope, settings => withPrune(settings, prune)),
				setIterations: (iterations, scope) => changeWithDefaults(scope, settings => withIterations(settings, iterations)),
				resetForNewPhase: poolSourceKeys => setSettings(settings => afterPhaseChange(settings, poolSourceKeys)),
				dropUnofferedExclusions: poolSourceKeys => setSettings(settings => withoutUnofferedExclusions(settings, poolSourceKeys)),

				setSort: sort => set(state => (sort === state.sort ? state : { sort })),
				setViewToggle: (toggle, on) => set(state => (state.view[toggle] === on ? state : { view: { ...state.view, [toggle]: on } })),
				toggleHiddenSource: key => set(state => ({ hiddenSources: withHiddenSourceToggled(state.hiddenSources, key) })),
				setHiddenSources: keys =>
					set(state =>
						keys.length === state.hiddenSources.length && keys.every((key, i) => key === state.hiddenSources[i])
							? state
							: { hiddenSources: [...keys] },
					),
				setExportFlavor: flavor => set(state => (flavor === state.exportFlavour ? state : { exportFlavour: flavor })),
			};
		}),
	);
}

export const selectRun = (state: UpgradesState): RunState => state.run;
export const selectSort = (state: UpgradesState): ResultsSort => state.sort;
export const selectViewToggles = (state: UpgradesState): ViewToggleState => state.view;
export const selectHiddenSources = (state: UpgradesState): readonly string[] => state.hiddenSources;
export const selectExportFlavor = (state: UpgradesState): ExportFlavor => state.exportFlavour;
export const selectRunStatus = (state: UpgradesState): RunState['status'] => state.run.status;

export const selectSettledSignature = (state: UpgradesState): string | undefined =>
	state.run.status === 'done' || state.run.status === 'stopped' ? state.run.measuredOn?.inputsSignature : undefined;

export const selectSettledPhase = (state: UpgradesState): ContentPhase | undefined =>
	state.run.status === 'done' || state.run.status === 'stopped' ? state.run.result.assumptions.maxPhase : undefined;
