import { readSavedSettings } from '@features/settings/model/saved_settings';
import { BulkSettings, PrecisionMetric, ProgressMetrics } from '@generated/proto/api';
import { APLRotation } from '@generated/proto/apl';
import { Profession } from '@generated/proto/common';
import i18n from '@i18n/config';
import type { BulkSimReforgeCacheProgress } from '@sim/bulk/reforge_cache';
import type { BulkEncounterResults, BulkEncounterSetup, BulkRankedResult, BulkSimOverrides, TopGearResult } from '@sim/bulk/types';
import { dedupeGearSets, rowsBesideBaseline } from '@sim/bulk/utils';
import type { Player } from '@sim/player/player';
import { Gear } from '@sim/proto/gear';
import { bulkState, patchBulkState } from '@sim/settings/bulk_settings';
import type { ReforgeOptimizeConfig } from '@sim/sim';
import type { IndividualSimHost } from '@sim/sim_host';
import { RequestTypes } from '@sim/sim_signal_manager';
import { toastManager } from '@ui-kit/Toast';

import { trackEvent } from '../../../../tracking/utils';
import { bulkBuildPlan, type BulkBuildStep, bulkBuildStep, bulkBundlePlans, bulkGearSetSetups, bulkPlanRuns, bulkRequestCandidates } from '../builds/builds';
import { bulkBundleRuns, pickableBulkBundleParts } from '../builds/bundles';
import { bulkEnchantPickEntries, bulkEnchantPickRuns } from '../builds/enchant_picks';
import { bulkEncounterRuns, pickableBulkEncounters } from '../builds/encounters';
import { createBulkSettingsProto } from '../gear/settings';
import { bulkRunsBuilds } from '../mode';
import { type BulkFinishedRequest, rankEncounterResults } from '../results/results';
import { buildTieChains } from '../results/tie_chains';
import { runCoreBulkSim as runCoreBulkSimImpl } from './core_sim';
import { BulkProgress, candidateGearProgress, constraintsProgress, simProgress } from './progress';
import { bulkTopResults } from './top_results';

/**
 * A batch in flight, per player. None of it belongs in the store: an abort controller and a
 * promise are not state a selector can compare, and the progress ticks are kept out on purpose,
 * so a tick renders the one leaf that shows it instead of every reader of the slice.
 */
interface BulkRun {
	isCancelling: boolean;
	abortController: AbortController | null;
	abortPromise: Promise<void> | null;
	combinationsRequestVersion: number;
	candidateBuildStartedAt: number | undefined;
	cacheRestoreStartedAt: number | undefined;
	progress: BulkProgress | null;
	listeners: Set<(progress: BulkProgress) => void>;
	/** A Builds batch's steps and the one running. A Gear batch has none. */
	steps: BulkRunSteps;
}

export interface BulkRunSteps {
	rows: readonly BulkBuildStep[];
	/** 0-based index of the step in progress. The ones before it are done. */
	running: number;
}

const NO_STEPS: BulkRunSteps = { rows: [], running: 0 };

const runs = new WeakMap<Player<any>, BulkRun>();

const runOf = (player: Player<any>): BulkRun => {
	let run = runs.get(player);
	if (!run) {
		run = {
			isCancelling: false,
			abortController: null,
			abortPromise: null,
			combinationsRequestVersion: 0,
			candidateBuildStartedAt: undefined,
			cacheRestoreStartedAt: undefined,
			progress: null,
			listeners: new Set(),
			steps: NO_STEPS,
		};
		runs.set(player, run);
	}
	return run;
};

export const bulkProgress = (player: Player<any>): BulkProgress | null => runOf(player).progress;

export const bulkRunSteps = (player: Player<any>): BulkRunSteps => runOf(player).steps;

export const subscribeBulkProgress = (player: Player<any>, listener: (progress: BulkProgress) => void): (() => void) => {
	const { listeners } = runOf(player);
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
};

const emitProgress = (player: Player<any>, next: BulkProgress | null) => {
	if (!next) return;
	const run = runOf(player);
	run.progress = next;
	for (const listener of run.listeners) listener(next);
};

const setCandidateGearProgress = (
	player: Player<any>,
	input: { completed?: number; total?: number; title?: string; stage?: string; startedAt?: number } = {},
) => {
	emitProgress(player, candidateGearProgress({ ...input, now: new Date().getTime() }));
};

const setSimProgress = (player: Player<any>, metrics: ProgressMetrics, title: string, startedAt: number, powerTools: boolean) => {
	emitProgress(player, simProgress(metrics, title, startedAt, new Date().getTime(), powerTools));
};

const calculateBulkCombinations = async (host: IndividualSimHost<any>) => {
	const { sim, player } = host;
	try {
		const bulkSettings = createBulkSettingsProto(player);
		const combinationCountResult = await sim.getBulkCombinationCount(bulkSettings);

		// A selection that gives no combination is the user's to change, shown beside the count, not a crash: the count
		// runs again on every edit, so a crash here would alert on each one.
		if (combinationCountResult.error) {
			patchBulkState(player, {
				combinations: 0,
				combinationsError: combinationCountResult.error.message || 'Failed to calculate bulk combinations',
			});
			return;
		}

		patchBulkState(player, {
			combinations: combinationCountResult.combinations,
			combinationsError: null,
		});
	} catch (e) {
		patchBulkState(player, { combinationsError: null });
		host.handleCrash(e);
	}
};

export const refreshBulkCombinations = async (host: IndividualSimHost<any>) => {
	const run = runOf(host.player);
	const requestVersion = ++run.combinationsRequestVersion;
	patchBulkState(host.player, { combinationsPending: true });
	await calculateBulkCombinations(host);
	if (requestVersion !== run.combinationsRequestVersion) {
		return;
	}
	patchBulkState(host.player, { combinationsPending: false });
};

const throwIfBulkAborted = (player: Player<any>, signal: AbortSignal) => {
	if (signal.aborted || runOf(player).isCancelling) {
		throw new Error('Bulk Sim Aborted');
	}
};

const runWithBulkAbort = async <T>(player: Player<any>, promise: Promise<T>, signal: AbortSignal): Promise<T> => {
	throwIfBulkAborted(player, signal);

	let abortHandler: (() => void) | null = null;
	const abortPromise = new Promise<never>((_, reject) => {
		abortHandler = () => reject(new Error('Bulk Sim Aborted'));
		signal.addEventListener('abort', abortHandler, { once: true });
	});

	try {
		return await Promise.race([promise, abortPromise]);
	} finally {
		if (abortHandler) {
			signal.removeEventListener('abort', abortHandler);
		}
	}
};

const setCacheRestoreProgress = (player: Player<any>, cacheProgress: BulkSimReforgeCacheProgress) => {
	const run = runOf(player);
	const isCandidateBuildStage = cacheProgress.stage === 'candidate-build';
	if (isCandidateBuildStage) {
		run.candidateBuildStartedAt ??= new Date().getTime();
	} else {
		run.cacheRestoreStartedAt ??= new Date().getTime();
	}
	setCandidateGearProgress(player, {
		completed: cacheProgress.processedCandidates,
		total: cacheProgress.totalCandidates,
		title: isCandidateBuildStage ? i18n.t('bulk_tab.progress.building_candidate_gear_sets') : i18n.t('bulk_tab.progress.restoring_reforges_from_cache'),
		stage: isCandidateBuildStage ? 'preparing' : 'reforging',
		startedAt: isCandidateBuildStage ? run.candidateBuildStartedAt : run.cacheRestoreStartedAt,
	});
};

const runCoreBulkSim = async (
	host: IndividualSimHost<any>,
	gearSets: Gear[],
	signal: AbortSignal,
	reforgeConfig?: ReforgeOptimizeConfig,
	bulkSettings?: BulkSettings,
	overrides: BulkSimOverrides = {},
): ReturnType<typeof runCoreBulkSimImpl> => {
	const { player } = host;
	return runCoreBulkSimImpl(
		{
			simUI: host,
			throwIfBulkAborted: abortSignal => throwIfBulkAborted(player, abortSignal),
			runWithBulkAbort: (promise, abortSignal) => runWithBulkAbort(player, promise, abortSignal),
			setSimProgress: (metrics, title, startedAt) => setSimProgress(player, metrics, title, startedAt, host.sim.getShowPowerTools()),
			setCacheRestoreProgress: cacheProgress => setCacheRestoreProgress(player, cacheProgress),
			setConstraintsProgress: (checked, total) => emitProgress(player, constraintsProgress(checked, total)),
			debugOptimisationRound: (message, data) => console.debug(`[bulk-core] ${message}`, data ?? ''),
		},
		gearSets,
		signal,
		reforgeConfig,
		bulkSettings,
		overrides,
	);
};

const abortBulkSimWork = async (host: IndividualSimHost<any>) => {
	const run = runOf(host.player);
	if (run.abortPromise) {
		return run.abortPromise;
	}

	const abortController = run.abortController;
	if (!abortController) return;

	run.abortController = null;
	if (!abortController.signal.aborted) {
		abortController.abort();
	}

	run.abortPromise = (async () => {
		// Narrower than `All`: cancelling a batch must not also cancel a stat-weights run, which is
		// the whole point of bulk having its own type. Reforge stays in because the batch's own
		// pre-pass registers under it.
		const abortTasks: Promise<unknown>[] = [host.sim.signalManager.abortType(RequestTypes.BulkSim | RequestTypes.ReforgeOptimize)];
		if (host.reforger) {
			abortTasks.push(host.reforger.abortReforgeOptimization());
		}
		await Promise.all(abortTasks);
	})();

	try {
		await run.abortPromise;
	} finally {
		run.abortPromise = null;
	}
};

export const cancelBulkBatch = async (host: IndividualSimHost<any>) => {
	const run = runOf(host.player);
	if (!bulkState(host.player).isRunning || run.isCancelling) return;

	run.isCancelling = true;
	await abortBulkSimWork(host);
};

// A step's requests run one after another. The progress dialog lists the steps, encounter outer, bundle group inner.
interface BulkRequestPlan {
	request: Omit<BulkFinishedRequest, 'result'>;
	overrides: BulkSimOverrides;
	candidates: Gear[];
	/** Sent only with candidates: one without any would have the sim generate them from the settings. */
	bulkSettings?: BulkSettings;
}

interface BulkEncounterPlan {
	encounter: BulkEncounterSetup;
	steps: Array<{ row: BulkBuildStep; requests: BulkRequestPlan[] }>;
}

// A request's rows name their setups by candidate index (bulkRequestCandidates), since the gem pre-pass may regem them.
// Each request sends its gear sets as candidates, never generated, and as Gear mode runs them: the gem pre-pass with
// the batch's gem settings, solved under the request's own talents, settings and buffs, then the stat constraints, on
// each bundle's own final stats, then the ranking. Every request asks for the batch's top results, every candidate with
// All, so a cap that covers a request's candidates shows them all and culls none.
const buildsModePlan = (host: IndividualSimHost<any>, topResults: number, gems: boolean): BulkEncounterPlan[] => {
	const { sim, player } = host;
	const slice = bulkState(player);
	const { statConstraints } = createBulkSettingsProto(player);
	const current = {
		gear: player.getGear(),
		bonusStats: player.getBonusStats(),
		talentsString: player.getTalentsString(),
		rotation: APLRotation.clone(player.aplRotation),
		settings: readSavedSettings(host),
	};
	const reference = {
		gear: current.gear,
		bonusStats: current.bonusStats,
		isEnchanter: player.getProfessions().includes(Profession.Enchanting),
		settings: current.settings,
	};
	const bundles = bulkBundleRuns(current, pickableBulkBundleParts(host), slice.bundles, slice.currentBundleChecked);
	const enchantPicks = bulkEnchantPickRuns(bulkEnchantPickEntries(slice.enchantPresets), slice.buildEnchantPresets);
	const plans = bulkBundlePlans(bundles, bulkGearSetSetups(player, enchantPicks));
	const encounters = bulkEncounterRuns(sim.encounter.toProto(), pickableBulkEncounters(host), slice.encounters);
	const runs = bulkPlanRuns(
		bulkBuildPlan(plans, reference, build => player.getResolvedAplRotationForBuild(build)),
		encounters,
	);
	return encounters.flatMap(encounter => {
		const steps = runs
			.filter(run => run.encounter === encounter)
			.map(run => ({
				row: bulkBuildStep(run),
				requests: run.requests.map((request): BulkRequestPlan => {
					const reference = request.baselineGear === null;
					const setups = bulkRequestCandidates(request, gems);
					return {
						request: { reference, talents: run.bundle.talents, rotation: run.bundle.rotation, settings: run.bundle.settings, setups },
						overrides: {
							encounter: encounter.encounter,
							settings: run.bundle.settings.settings ?? undefined,
							build: request.override,
							baselineGear: request.baselineGear ?? undefined,
							baselineFromCandidates: !reference,
							topResults,
						},
						candidates: setups.map(setup => setup?.gear ?? current.gear),
						bulkSettings: statConstraints.length && setups.length ? BulkSettings.create({ statConstraints }) : undefined,
					};
				}),
			}));
		return steps.length ? [{ encounter, steps }] : [];
	});
};

// Starts a batch's run state, runs `body`, and ends it: the abort controller, the gear restored, the cancel toast and
// the mode's results. `body` pushes each encounter it finishes onto `entries`, so a cancel or an error keeps those.
const runBatch = async (host: IndividualSimHost<any>, builds: boolean, body: (signal: AbortSignal, entries: BulkEncounterResults[]) => Promise<void>) => {
	const { sim, player } = host;
	const run = runOf(player);
	const resultsPatch = (results: BulkEncounterResults[] | null) => (builds ? { buildsResults: results } : { gearResults: results });

	run.isCancelling = false;
	run.candidateBuildStartedAt = undefined;
	run.cacheRestoreStartedAt = undefined;
	run.progress = null;
	patchBulkState(player, { isRunning: true, ...(builds ? { buildsStarted: true } : { gearStarted: true }) });
	run.abortController = new AbortController();
	run.abortPromise = null;
	const abortSignal = run.abortController.signal;

	await sim.waitForInit();
	const entries: BulkEncounterResults[] = [];
	let runError: unknown = null;

	try {
		// Bulk owns its own request type now, so this has to name both: a batch still replaces an
		// in-flight single sim, and it still replaces a previous batch, which naming one would drop.
		await sim.signalManager.abortType(RequestTypes.IndividualSim | RequestTypes.BulkSim);
		patchBulkState(player, { runGear: player.getGear(), ...resultsPatch(null) });
		await body(abortSignal, entries);
	} catch (error) {
		runError = error;
		console.error(error);
		const errorMessage = error instanceof Error ? error.message : typeof error === 'string' ? error : undefined;
		if (!run.isCancelling && errorMessage) {
			toastManager.add({
				variant: 'error',
				body: errorMessage,
			});
		}
	} finally {
		const wasCancelling = run.isCancelling;
		if (wasCancelling || runError) {
			await abortBulkSimWork(host);
		}
		await player.setGearAsync(bulkState(player).runGear!);
		if (wasCancelling) {
			toastManager.add({
				variant: 'error',
				body: i18n.t('bulk_tab.notifications.bulk_sim_cancelled'),
			});
		}
		run.isCancelling = false;
		run.steps = NO_STEPS;
		patchBulkState(player, entries.length ? { isRunning: false, ...resultsPatch(entries) } : { isRunning: false });
	}
};

// Gear-mode rows run under the live talents and rotation, which the views do not name.
const gearModeRow = (player: Player<any>, row: TopGearResult): BulkRankedResult => ({
	...row,
	talents: { name: '', isCurrent: true, talentsString: player.getTalentsString() },
	rotation: { name: '', isCurrent: true, rotation: player.aplRotation },
	gearSetup: null,
	settings: null,
});

const runGearBatch = (host: IndividualSimHost<any>, topResults: number) => {
	const { sim, player } = host;
	trackEvent({
		action: 'sim',
		category: 'simulate',
		label: 'batch',
		value: bulkState(player).combinations,
	});

	return runBatch(host, false, async (abortSignal, entries) => {
		const useNativeBulkSim = sim.isNative ?? false;
		const bulkSettings = createBulkSettingsProto(player);
		// A native server builds the candidates from the settings. The wasm path is handed gear sets
		// instead and is sent only the stat constraints, which its pipeline reads from the request.
		const wasmBulkSettings = bulkSettings.statConstraints.length ? BulkSettings.create({ statConstraints: bulkSettings.statConstraints }) : undefined;
		const requestBulkSettings = useNativeBulkSim ? bulkSettings : wasmBulkSettings;
		let candidateGearSets: Gear[] = [];
		const baseGear = player.getGear();

		await refreshBulkCombinations(host);

		if (!useNativeBulkSim) {
			setCandidateGearProgress(player);
			const bulkCandidatesResult = await sim.getBulkCandidates(bulkSettings);
			if (bulkCandidatesResult.error) {
				throw new Error(bulkCandidatesResult.error.message || 'Failed to build bulk candidates');
			}
			candidateGearSets = bulkCandidatesResult.candidates
				.filter(candidate => !!candidate.gear)
				.map(candidate => sim.db.lookupEquipmentSpec(candidate.gear!));
			patchBulkState(player, { combinations: bulkCandidatesResult.combinations });
		}

		const reforgeConfig = host.reforger ? host.reforger.getReforgeOptimizeConfig(baseGear) : undefined;
		// With the gem optimizer every candidate must be submitted (its gems differentiate
		// otherwise identical gear); without it duplicates are culled up front.
		const gearSets = reforgeConfig ? candidateGearSets : dedupeGearSets(candidateGearSets, [baseGear]);

		const bulkSimResult = await runCoreBulkSim(host, gearSets, abortSignal, reforgeConfig, requestBulkSettings, { topResults });
		const { referenceDpsMetrics, topGearResults, skippedByConstraints, checkedByConstraints, iterations } = bulkSimResult;

		const rankedResults = rowsBesideBaseline(topGearResults, baseGear, !!reforgeConfig).map(row => gearModeRow(player, row));
		const originalGearResults = gearModeRow(player, { gear: baseGear, dpsMetrics: referenceDpsMetrics });

		rankedResults.push(originalGearResults);
		rankedResults.sort((a, b) => b.dpsMetrics.avg - a.dpsMetrics.avg);

		// The ranking's own count: each row carries its own too, which the tie brackets and margins read first.
		const resultIterations = Math.max(1, iterations || referenceDpsMetrics.aggregatorData?.n || 0);
		const encounter = sim.encounter.toProto();
		entries.push({
			name: '',
			isCurrent: true,
			duration: encounter.duration,
			durationVariation: encounter.durationVariation,
			results: {
				metric: PrecisionMetric.PrecisionMetricDps,
				chains: buildTieChains(rankedResults, originalGearResults, resultIterations),
				originalGearResults,
				referenceIsCurrent: true,
				currentGear: baseGear,
				iterations: resultIterations,
				skippedByConstraints,
				checkedByConstraints,
			},
		});
	});
};

const runBuildsBatch = (host: IndividualSimHost<any>, topResults: number) => {
	const { player } = host;
	const run = runOf(player);
	// The batch's gem settings, as Gear mode's: the Suggest Gems settings, whose weights and caps are the spec's.
	const reforgeConfig = host.reforger ? host.reforger.getReforgeOptimizeConfig(player.getGear()) : undefined;
	// Read before `waitForInit`: Simulate is enabled only once the sim is ready, so the database is loaded. Planned before
	// the batch starts, so an empty plan runs nothing and the progress dialog gets its steps when it mounts; a plan that
	// throws shows its error the way a failed batch does, and nothing starts.
	let plan: BulkEncounterPlan[];
	try {
		plan = buildsModePlan(host, topResults, !!reforgeConfig);
	} catch (error) {
		console.error(error);
		toastManager.add({ variant: 'error', body: error instanceof Error ? error.message : String(error) });
		return;
	}
	if (!plan.length) return;
	const steps = plan.flatMap(encounterPlan => encounterPlan.steps);
	trackEvent({ action: 'sim', category: 'simulate', label: 'batch-builds', value: steps.flatMap(step => step.requests).length });
	// The progress dialog takes the steps when it mounts on `isRunning`.
	run.steps = { rows: steps.map(step => step.row), running: 0 };

	return runBatch(host, true, async (abortSignal, entries) => {
		const currentGear = player.getGear();
		let stepIndex = 0;
		for (const encounterPlan of plan) {
			const finished: BulkFinishedRequest[] = [];
			for (const { requests } of encounterPlan.steps) {
				run.steps = { ...run.steps, running: stepIndex };
				for (const { request, overrides, candidates, bulkSettings } of requests) {
					throwIfBulkAborted(player, abortSignal);
					const sendsGems = reforgeConfig && candidates.length ? reforgeConfig : undefined;
					finished.push({ ...request, result: await runCoreBulkSim(host, candidates, abortSignal, sendsGems, bulkSettings, overrides) });
				}
				stepIndex++;
			}
			// Without the Current bundle, an encounter whose every bundle failed a stat constraint ranks nothing.
			if (!finished[0].reference && finished.every(({ result }) => !result.baseline)) {
				const { isCurrent, name } = encounterPlan.encounter;
				const encounter = isCurrent ? i18n.t('bulk_tab.settings.encounters.current') : name;
				toastManager.add({ variant: 'warning', body: i18n.t('bulk_tab.notifications.no_bundle_met_constraints', { encounter }) });
				continue;
			}
			// Pushed only once every request finished, so a cancel or error mid-encounter drops that encounter alone.
			entries.push({
				name: encounterPlan.encounter.name,
				isCurrent: encounterPlan.encounter.isCurrent,
				duration: encounterPlan.encounter.encounter.duration,
				durationVariation: encounterPlan.encounter.encounter.durationVariation,
				results: rankEncounterResults(finished, currentGear, topResults, PrecisionMetric.PrecisionMetricDps),
			});
		}
	});
};

export const runBulkBatch = async (host: IndividualSimHost<any>) => {
	const { sim, player } = host;
	if (bulkState(player).isRunning) return;

	const powerTools = sim.getShowPowerTools();
	const topResults = bulkTopResults(powerTools, bulkState(player));
	if (bulkRunsBuilds(powerTools, bulkState(player).mode)) await runBuildsBatch(host, topResults);
	else await runGearBatch(host, topResults);
};
