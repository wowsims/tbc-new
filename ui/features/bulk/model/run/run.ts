import { enchantPresetPool } from '@features/enchant-presets/model/enchant_presets';
import { isLoadedEncounter } from '@features/encounter/model/encounter_list';
import { percentDone } from '@features/results/model/target_precision';
import { readSavedSettings } from '@features/settings/model/saved_settings';
import { BulkSettings, PrecisionMetric, ProgressMetrics } from '@generated/proto/api';
import { APLRotation } from '@generated/proto/apl';
import { Profession } from '@generated/proto/common';
import i18n from '@i18n/config';
import type { BulkSimReforgeCacheProgress } from '@sim/bulk/reforge_cache';
import type { BulkDropsCombined, BulkEncounterResults, BulkEncounterSetup, BulkSimOverrides } from '@sim/bulk/types';
import { dedupeGearSets } from '@sim/bulk/utils';
import type { Player } from '@sim/player/player';
import { Gear } from '@sim/proto/gear';
import { bulkState, patchBulkState } from '@sim/settings/bulk_settings';
import type { ReforgeOptimizeConfig } from '@sim/sim';
import type { IndividualSimHost } from '@sim/sim_host';
import { RequestTypes } from '@sim/sim_signal_manager';
import type { BulkSlice } from '@sim/state/sim_store';
import { BULK_SIM_DEFAULT_TOP_RESULTS } from '@sim/wasm/bulk_sim/constants_auto_gen';
import { estimateBulkSimIterations, estimateRankToBaselineIterations } from '@sim/wasm/bulk_sim/estimate';
import { messageOf } from '@sim/wasm/round_runner';
import { toastManager } from '@ui-kit/Toast';

import { trackEvent, trackSimOutcome } from '../../../../tracking/utils';
import { bulkBuildPlan, type BulkBuildStep, bulkBuildStep, bulkBundlePlans, bulkGearSetSetups, bulkPlanRuns, bulkRequestCandidates } from '../builds/builds';
import { bulkBundleRuns, pickableBulkBundleParts } from '../builds/bundles';
import { bulkEnchantPickEntries, bulkEnchantPickRuns } from '../builds/enchant_picks';
import { bulkEncounterRuns, pickableBulkEncounters } from '../builds/encounters';
import { dropsCachedItems, dropsUncachedSettings } from '../drops/cache';
import { dropsCombinedCandidates, dropsCombinedGains, dropsCombinedSets } from '../drops/combined';
import { dropsRequest, dropsRequestKey } from '../drops/request';
import { dropsNamesOf, dropsZoneGroups } from '../drops/sources';
import { createBulkSettingsProto } from '../gear/settings';
import { BULK_MODE_FIELDS, bulkRunMode } from '../mode';
import { type BulkFinishedRequest, rankEncounterResults } from '../results/results';
import type { DropsBaseline } from './baseline';
import { type CoreBulkSimResult, runCoreBulkSim as runCoreBulkSimImpl } from './core_sim';
import { sendDropsRequest } from './drops_request';
import { rankingMetricOf } from './metric';
import {
	type BulkDropsPhase,
	type BulkDropsPhases,
	BulkProgress,
	type BulkRequestIterations,
	type BulkStepsTiming,
	candidateGearProgress,
	constraintsProgress,
	isGemsTick,
	requestIterationsProgress,
	simProgress,
} from './progress';
import { bulkTopResults } from './top_results';

/** The bar's total while a request ranks: the batch's fraction in thousandths, as the bar rounds its count up. */
const BAR_RESOLUTION = 1000;

// The stored settings plus the enchant pool, which is derived from the presets and never stored.
const gearRequestSettings = (player: Player<any>): BulkSettings => ({ ...createBulkSettingsProto(player), enchants: enchantPresetPool(player) });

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
	progress: BulkRunProgress | null;
	listeners: Set<(progress: BulkRunProgress) => void>;
	steps: BulkRunSteps;
	/** The request in flight, with the iterations its step's earlier requests and all its requests are expected to sim. */
	request: BulkRequestIterations & { before: number; stepExpected: number };
}

export interface BulkRunSteps extends BulkStepsTiming {
	/** One per encounter and bundle group the batch runs, encounter outer, then a Drops run's Combined gain step. One array for the whole run. */
	rows: readonly BulkBuildStep[];
	/** What a Drops run goes through, which its progress dialog lists instead. */
	drops?: BulkDropsPhases;
}

/** A stage's progress with the batch's steps. The run emits a first one before it is marked running. */
interface BulkRunProgress extends BulkProgress {
	steps: BulkRunSteps;
}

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
			steps: { rows: [], groups: [], weights: [], seconds: [], running: 0, progress: 0, projectedProgress: 0 },
			request: { before: 0, expected: 0, stepExpected: 0, fraction: 0 },
		};
		runs.set(player, run);
	}
	return run;
};

export const bulkProgress = (player: Player<any>): BulkRunProgress | null => runOf(player).progress;

export const bulkRunSteps = (player: Player<any>): BulkRunSteps => runOf(player).steps;

export const subscribeBulkProgress = (player: Player<any>, listener: (progress: BulkRunProgress) => void): (() => void) => {
	const { listeners } = runOf(player);
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
};

const emitProgress = (player: Player<any>, next: BulkProgress | null) => {
	if (!next) return;
	const run = runOf(player);
	const progress = { ...next, steps: run.steps };
	run.progress = progress;
	for (const listener of run.listeners) listener(progress);
};

// Moves a Drops run on to `phase`, never back. The Combined gain step holds the gems and constraints of its own sets, so
// all of it is `combined`, which only its ranking fills.
const enterDropsPhase = (run: BulkRun, phase: BulkDropsPhase, progress = 0) => {
	const { drops, running } = run.steps;
	if (!drops) return;
	const inCombined = running > 0;
	const index = drops.phases.indexOf(inCombined ? 'combined' : phase);
	const filled = inCombined && phase !== 'combined' ? 0 : progress;
	if (index < drops.running) return;
	run.steps = { ...run.steps, drops: { ...drops, running: index, progress: index === drops.running ? Math.max(drops.progress, filled) : filled } };
};

const setCandidateGearProgress = (
	player: Player<any>,
	input: { completed?: number; total?: number; title?: string; stage?: string; startedAt?: number } = {},
) => {
	emitProgress(player, candidateGearProgress({ ...input, now: new Date().getTime() }));
};

// A gem optimizer tick fills the bar with its own count. A ranking tick fills it with the whole batch: its finished steps
// and the running step's fraction, which never falls.
const setSimProgress = (player: Player<any>, metrics: ProgressMetrics, title: string, startedAt: number, powerTools: boolean) => {
	const run = runOf(player);
	const sim = simProgress(metrics, title, startedAt, new Date().getTime(), powerTools);
	if (isGemsTick(metrics)) {
		enterDropsPhase(run, 'gems', metrics.completedIterations / metrics.totalIterations);
		emitProgress(player, sim);
		return;
	}
	const { request } = run;
	const stepProgress = (request.before + request.expected * requestIterationsProgress(request, metrics)) / request.stepExpected;
	if (stepProgress > run.steps.progress) run.steps = { ...run.steps, progress: stepProgress };
	if (metrics.projectedIterations > 0) {
		const projectedFraction = Math.min(1, metrics.completedIterations / metrics.projectedIterations);
		run.steps = { ...run.steps, projectedProgress: (request.before + request.expected * projectedFraction) / request.stepExpected };
	}
	const { running, progress, groups } = run.steps;
	enterDropsPhase(run, running > 0 ? 'combined' : 'compare', progress);
	const fraction = Math.min(1, (running + progress) / Math.max(1, groups.length));
	emitProgress(player, sim && { ...sim, current: fraction * BAR_RESOLUTION, total: BAR_RESOLUTION, readout: percentDone(fraction) });
};

const setConstraintsProgress = (player: Player<any>, checked: number, total: number) => {
	enterDropsPhase(runOf(player), 'constraints', total ? checked / total : 0);
	emitProgress(player, constraintsProgress(checked, total));
};

// A reply to an older request writes nothing: the workers can answer two overlapping counts out of order. Drops counts
// the selected items the cache does not hold, read under the run's key, and the candidate rows it holds apart.
const calculateBulkCombinations = async (host: IndividualSimHost<any>, requestVersion: number) => {
	const { sim, player } = host;
	try {
		// Builds counts off its plan. The stored count stays Gear's.
		const drops = bulkRunMode(sim.getShowPowerTools(), bulkState(player).mode) === 'drops' ? dropsRequest(host) : null;
		// Written before the first await, so the outdated notice follows an edit without waiting for the count's reply.
		if (drops) patchBulkState(player, { dropsCurrentKey: dropsRequestKey(sim, drops) });
		const bulkSettings = drops?.bulkSettings ?? gearRequestSettings(player);
		const cached = drops ? await dropsCachedItems(sim, drops) : null;
		const combinationCountResult = await sim.getBulkCombinationCount(cached ? dropsUncachedSettings(bulkSettings, cached) : bulkSettings);
		if (requestVersion !== runOf(player).combinationsRequestVersion) return;
		const dropsCached = cached ? sumOf([...cached.values()].map(({ rows }) => rows.length)) : 0;

		// A selection that gives no combination is the user's to change, shown beside the count, not a crash: the count
		// runs again on every edit, so a crash here would alert on each one.
		if (combinationCountResult.error) {
			patchBulkState(player, {
				combinations: 0,
				combinationsError: combinationCountResult.error.message || i18n.t('bulk_tab.notifications.combinations_failed'),
				dropsCached,
			});
			return;
		}

		patchBulkState(player, {
			combinations: combinationCountResult.combinations,
			combinationsError: null,
			dropsCached,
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
	await calculateBulkCombinations(host, requestVersion);
	if (requestVersion !== run.combinationsRequestVersion) {
		return;
	}
	patchBulkState(host.player, { combinationsPending: false });
};

const throwIfBulkAborted = (player: Player<any>, signal: AbortSignal) => {
	if (signal.aborted || runOf(player).isCancelling) {
		throw new Error(i18n.t('bulk_tab.notifications.bulk_sim_aborted'));
	}
};

const runWithBulkAbort = async <T>(player: Player<any>, promise: Promise<T>, signal: AbortSignal): Promise<T> => {
	throwIfBulkAborted(player, signal);

	let abortHandler: (() => void) | null = null;
	const abortPromise = new Promise<never>((_, reject) => {
		abortHandler = () => reject(new Error(i18n.t('bulk_tab.notifications.bulk_sim_aborted')));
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
	enterDropsPhase(run, 'gems');
	setCandidateGearProgress(player, {
		completed: cacheProgress.processedCandidates,
		total: cacheProgress.totalCandidates,
		title: isCandidateBuildStage ? i18n.t('bulk_tab.progress.building_candidate_gear_sets') : i18n.t('bulk_tab.progress.restoring_reforges_from_cache'),
		stage: isCandidateBuildStage ? 'preparing' : 'reforging',
		startedAt: isCandidateBuildStage ? run.candidateBuildStartedAt : run.cacheRestoreStartedAt,
	});
};

/** A request as the run sends it. */
interface BulkSentRequest {
	/** Absent when it sends none. */
	bulkSettings?: BulkSettings;
	overrides: BulkSimOverrides;
	/** Its candidates, when the overrides hold none and the sim does not generate them from the settings. */
	gearSets?: Gear[];
	/** The gem optimizer's settings. It is absent when the candidates run in the gems they hold. */
	reforgeConfig?: ReforgeOptimizeConfig;
	/** Names every step of the request's ranking on the progress bar in place of the step's own title. */
	title?: string;
}

const runCoreBulkSim = (
	host: IndividualSimHost<any>,
	signal: AbortSignal,
	{ gearSets = [], reforgeConfig, bulkSettings, overrides, title }: BulkSentRequest,
): Promise<CoreBulkSimResult> => {
	const { player } = host;
	return runCoreBulkSimImpl(
		{
			simUI: host,
			throwIfBulkAborted: abortSignal => throwIfBulkAborted(player, abortSignal),
			runWithBulkAbort: (promise, abortSignal) => runWithBulkAbort(player, promise, abortSignal),
			setSimProgress: (metrics, stepTitle, startedAt) =>
				setSimProgress(player, metrics, isGemsTick(metrics) ? stepTitle : (title ?? stepTitle), startedAt, host.sim.getShowPowerTools()),
			setCacheRestoreProgress: cacheProgress => setCacheRestoreProgress(player, cacheProgress),
			setConstraintsProgress: (checked, total) => setConstraintsProgress(player, checked, total),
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

/** A request of an encounter's step, with what its result ranks as. */
interface BulkRequestPlan extends BulkSentRequest {
	request: Omit<BulkFinishedRequest, 'result'>;
}

const sumOf = (counts: readonly number[]) => counts.reduce((sum, count) => sum + count, 0);

const requestEstimates = (requests: readonly BulkSentRequest[]) =>
	requests.map(({ gearSets, overrides }) => {
		const candidates = (overrides.candidates ?? gearSets)?.length ?? 0;
		if (overrides.rankToBaseline) return estimateRankToBaselineIterations(candidates);
		return estimateBulkSimIterations(candidates, (overrides.topResults ?? BULK_SIM_DEFAULT_TOP_RESULTS) || candidates);
	});

/** `group` is the step's bundle group, as its index in the batch's groups. */
interface BulkStepRow {
	row: BulkBuildStep;
	group: number;
}

// An encounter and its steps, in run order. A step's requests are one run's splits.
interface BulkEncounterPlan {
	encounter: BulkEncounterSetup;
	steps: Array<BulkStepRow & { requests: BulkRequestPlan[] }>;
}

type SendRequest = (request: BulkSentRequest) => Promise<CoreBulkSimResult>;

/** Runs requests as one step of the batch and gives their results in order. */
type RunStep = (requests: readonly BulkSentRequest[]) => Promise<CoreBulkSimResult[]>;

/** What a mode adds to the run every mode shares. */
interface BulkModeRun {
	plan: BulkEncounterPlan[];
	/** The rows each encounter ranks, 0 for every row. */
	topResults: number;
	/** A step after the plan's encounters, listed from the start, whose requests it builds from their results. */
	lastStep?: BulkStepRow & { run: (entries: readonly BulkEncounterResults[], runStep: RunStep) => Promise<void> };
	/** Wraps how the plan's requests are sent, from the gear the run starts on. */
	sendWith?: (send: SendRequest, baseGear: Gear, abortSignal: AbortSignal) => SendRequest;
	/** The baseline a Drops run compared with, known once its request is answered. */
	baseline?: () => DropsBaseline | undefined;
	/** Sends the mode's own analytics events once the run starts. */
	track?: () => void;
	/** What a Drops run goes through. */
	phases?: readonly BulkDropsPhase[];
	/** The mode's own fields beside its results. */
	fields?: () => Partial<Omit<BulkSlice, 'v'>>;
}

interface CurrentBuild {
	talentsString: string;
	rotation: APLRotation;
}

// The loaded encounter under the name the run card's picker shows: the first preset or saved encounter it equals, else Custom.
const loadedEncounterSetup = (host: IndividualSimHost<any>): BulkEncounterSetup => {
	const encounter = host.sim.encounter.toProto();
	const loaded = pickableBulkEncounters(host).find(entry => isLoadedEncounter(entry.encounter, encounter));
	return { name: loaded?.name ?? i18n.t('common.custom'), isCurrent: false, encounter };
};

const gearModePlan = (
	host: IndividualSimHost<any>,
	{ talentsString, rotation }: CurrentBuild,
	{ overrides, ...sent }: BulkSentRequest,
): BulkEncounterPlan[] => {
	const encounter = loadedEncounterSetup(host);
	const bundle = {
		talents: { name: '', talentsString, isCurrent: true },
		rotation: { name: '', isCurrent: true, rotation },
		settings: { name: '', isCurrent: true, settings: null },
	};
	return [
		{
			encounter,
			steps: [
				{
					row: bulkBuildStep({ encounter, bundle }),
					group: 0,
					requests: [
						{
							request: { reference: true, talents: bundle.talents, rotation: bundle.rotation, settings: null, setups: null },
							...sent,
							overrides: { encounter: encounter.encounter, ...overrides },
						},
					],
				},
			],
		},
	];
};

// A request's rows name their setups by candidate index (bulkRequestCandidates), since the gem pre-pass may regem them.
// Each request sends its gear sets as candidates, never generated, and as Gear mode runs them: the gem pre-pass with
// the batch's gem settings, solved under the request's own talents, settings and buffs, then the stat constraints, on
// each bundle's own final stats, then the ranking. Every request asks for the batch's top results, every candidate with
// All, so a cap that covers a request's candidates shows them all and culls none.
const buildsModePlan = (
	host: IndividualSimHost<any>,
	build: CurrentBuild,
	topResults: number,
	rankingMetric: PrecisionMetric,
	reforgeConfig: ReforgeOptimizeConfig | undefined,
): BulkEncounterPlan[] => {
	const { sim, player } = host;
	const slice = bulkState(player);
	const { statConstraints } = createBulkSettingsProto(player);
	const current = {
		gear: player.getGear(),
		bonusStats: player.getBonusStats(),
		...build,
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
	const plans = bulkBundlePlans(bundles, reference.isEnchanter, bulkGearSetSetups(player, enchantPicks));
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
				group: run.group,
				requests: run.requests.map((request): BulkRequestPlan => {
					const reference = request.baselineGear === null;
					const setups = bulkRequestCandidates(request, !!reforgeConfig);
					return {
						request: { reference, talents: run.bundle.talents, rotation: run.bundle.rotation, settings: run.bundle.settings, setups },
						overrides: {
							encounter: encounter.encounter,
							settings: run.bundle.settings.settings ?? undefined,
							build: request.override,
							baselineGear: request.baselineGear ?? undefined,
							baselineFromCandidates: !reference,
							topResults,
							rankingMetric,
						},
						gearSets: setups.map(setup => setup?.gear ?? current.gear),
						bulkSettings: statConstraints.length && setups.length ? BulkSettings.create({ statConstraints }) : undefined,
						reforgeConfig: setups.length ? reforgeConfig : undefined,
					};
				}),
			}));
		return steps.length ? [{ encounter, steps }] : [];
	});
};

// A native server generates the candidates from the settings. The browser generates them first, and its request is sent
// the gear sets and only the stat constraints of the settings.
const sendGearRequest =
	(host: IndividualSimHost<any>) =>
	(send: SendRequest, baseGear: Gear): SendRequest =>
	async ({ bulkSettings, ...request }) => {
		const { sim, player } = host;
		if (sim.isNative) return send({ ...request, bulkSettings });
		setCandidateGearProgress(player);
		const { error, candidates, combinations } = await sim.getBulkCandidates(bulkSettings!);
		if (error) throw new Error(error.message || 'Failed to build bulk candidates');
		const generated = candidates.flatMap(({ gear }) => (gear ? [sim.db.lookupEquipmentSpec(gear)] : []));
		patchBulkState(player, { combinations });
		const { statConstraints } = bulkSettings!;
		return send({
			...request,
			// With the gem optimizer every candidate must be submitted (its gems differentiate
			// otherwise identical gear); without it duplicates are culled up front.
			gearSets: request.reforgeConfig ? generated : dedupeGearSets(generated, [baseGear]),
			bulkSettings: statConstraints.length ? BulkSettings.create({ statConstraints }) : undefined,
		});
	};

const gearModeRun = (
	host: IndividualSimHost<any>,
	current: CurrentBuild,
	topResults: number,
	rankingMetric: PrecisionMetric,
	reforgeConfig: ReforgeOptimizeConfig | undefined,
): BulkModeRun => ({
	plan: gearModePlan(host, current, { bulkSettings: gearRequestSettings(host.player), overrides: { topResults, rankingMetric }, reforgeConfig }),
	topResults,
	sendWith: sendGearRequest(host),
});

// Gear's one step on the Drops request, which sims only the selected items the cache does not hold, by its own read
// rather than the count's, and ranks every row. Combined gain is the step after it.
const dropsModeRun = (host: IndividualSimHost<any>, current: CurrentBuild, runMetric: PrecisionMetric): BulkModeRun => {
	const { sim, player } = host;
	const slice = bulkState(player);
	const drops = dropsRequest(host);
	const plan = gearModePlan(host, current, drops);
	// The selected sources and items, the request's key and the side the request was built from. Its results group by the
	// sources and the side.
	const runSources = slice.dropsSources;
	const runSelected = drops.bulkSettings.items;
	const runKey = dropsRequestKey(sim, drops);
	const runFaction = player.getFaction();
	let combined: ReadonlyMap<string, BulkDropsCombined> | null = null;
	let baseline: DropsBaseline | undefined;

	// One request for every card's combined set, on the Drops request's baseline, encounter, target, metric, gem settings
	// and stat constraints. It ranks to the baseline, so every set is a row and none is culled.
	const runCombined = async (entries: readonly BulkEncounterResults[], runStep: RunStep) => {
		const { results } = entries[0];
		const sets = dropsCombinedSets(player.sim.db, results, runSources, runFaction, runMetric);
		const candidates = dropsCombinedCandidates(sets);
		if (!candidates.length) return;
		const { overrides, reforgeConfig } = drops;
		const { statConstraints } = drops.bulkSettings;
		const baselineGear = baseline!.gear;
		const [result] = await runStep([
			{
				bulkSettings: BulkSettings.create({ statConstraints }),
				overrides: { ...overrides, baselineGear, candidates },
				reforgeConfig,
				title: i18n.t('bulk_tab.progress.combined_gain_rounds'),
			},
		]);
		combined = dropsCombinedGains(sets, result, baselineGear);
	};

	// The Combined gain step is a group of its own, so the time left never predicts it from the Drops request.
	return {
		plan,
		topResults: 0,
		track: () => {
			const groups = dropsZoneGroups(runSources, dropsNamesOf(player.sim.db));
			trackEvent({
				action: 'sim',
				category: 'drops',
				label: 'run',
				value: runSelected.length,
				additionalData: {
					item_count: runSelected.length,
					sources: runSources.length,
					zones: groups.length,
					combined_gain: String(slice.dropsCombinedGain),
				},
			});
			for (const group of groups)
				trackEvent({
					action: 'sim',
					category: 'drops_zone',
					label: group.name,
					additionalData: { source_type: group.sourceType, sources: group.keys.length },
				});
		},
		phases: [
			...(drops.reforgeConfig ? (['gems'] as const) : []),
			...(drops.bulkSettings.statConstraints.length ? (['constraints'] as const) : []),
			'compare',
			...(slice.dropsCombinedGain ? (['combined'] as const) : []),
		],
		lastStep: slice.dropsCombinedGain ? { row: plan[0].steps[0].row, group: 1, run: runCombined } : undefined,
		sendWith: (send, baseGear, abortSignal) => async () => {
			if (drops.reforgeConfig) emitProgress(player, { stage: 'reforging', title: i18n.t('bulk_tab.progress.reforging_iteration_rounds') });
			const answer = await runWithBulkAbort(player, sendDropsRequest(host, drops, baseGear, abortSignal, send), abortSignal);
			baseline = answer.baseline;
			if (answer.cached) {
				const { items, rows, simmed } = answer.cached;
				trackEvent({ action: 'sim', category: 'drops', label: 'cache', value: items, additionalData: { cached: rows, simmed } });
				// The rows now stored move from the count to the held count.
				await refreshBulkCombinations(host);
			}
			return answer.result;
		},
		baseline: () => baseline,
		fields: () => ({
			dropsRunSources: runSources,
			dropsRunSelected: runSelected,
			dropsRunKey: runKey,
			dropsRunFaction: runFaction,
			dropsCombined: combined,
		}),
	};
};

// Moves the step model to `step` as each request starts, and stores the step's weight and time.
const runBatchStep = async (
	host: IndividualSimHost<any>,
	signal: AbortSignal,
	step: number,
	requests: readonly BulkSentRequest[],
	send: SendRequest,
): Promise<CoreBulkSimResult[]> => {
	const { player } = host;
	const run = runOf(player);
	const expected = requestEstimates(requests);
	const stepExpected = sumOf(expected);
	const stepStartedAt = Date.now();
	run.steps = { ...run.steps, weights: run.steps.weights.map((weight, index) => (index === step ? stepExpected : weight)) };
	const results: CoreBulkSimResult[] = [];
	let before = 0;
	for (const [index, request] of requests.entries()) {
		throwIfBulkAborted(player, signal);
		run.steps = { ...run.steps, running: step, progress: before / stepExpected, projectedProgress: before / stepExpected };
		run.request = { before, expected: expected[index], stepExpected, fraction: 0 };
		before += expected[index];
		run.candidateBuildStartedAt = undefined;
		run.cacheRestoreStartedAt = undefined;
		if (step > 0) enterDropsPhase(run, 'combined');
		// The last frame with the moved steps, not a reset: an unmeasured frame drops the bar's readout line until
		// the request's first tick, which moves the dialog at every request.
		emitProgress(player, run.progress);
		results.push(await send(request));
	}
	run.steps = { ...run.steps, seconds: [...run.steps.seconds, (Date.now() - stepStartedAt) / 1000] };
	return results;
};

export const runBulkBatch = async (host: IndividualSimHost<any>) => {
	const { sim, player } = host;
	const run = runOf(player);
	if (bulkState(player).isRunning) return;

	const powerTools = sim.getShowPowerTools();
	const runMode = bulkRunMode(powerTools, bulkState(player).mode);
	const builds = runMode === 'builds';
	const topResults = bulkTopResults(powerTools, bulkState(player));
	const metric = rankingMetricOf(host, runMode);
	const current = { talentsString: player.getTalentsString(), rotation: APLRotation.clone(player.aplRotation) };
	// Read before `waitForInit`: Simulate is enabled only once the sim is ready, so the database is loaded.
	let mode: BulkModeRun;
	try {
		if (runMode === 'drops') mode = dropsModeRun(host, current, metric);
		else {
			// The Suggest Gems settings, whose weights and caps are the spec's.
			const reforgeConfig = host.reforger?.getReforgeOptimizeConfig(player.getGear());
			mode = builds
				? { plan: buildsModePlan(host, current, topResults, metric, reforgeConfig), topResults }
				: gearModeRun(host, current, topResults, metric, reforgeConfig);
		}
	} catch (error) {
		// Nothing has started yet, so it shows as a failed batch does.
		console.error(error);
		toastManager.add({ variant: 'error', body: error instanceof Error ? error.message : String(error) });
		return;
	}
	const { plan, lastStep } = mode;
	if (!plan.length) return;

	trackEvent({
		action: 'sim',
		category: 'simulate',
		label: 'batch',
		value: builds ? plan.flatMap(encounterPlan => encounterPlan.steps.flatMap(step => step.requests)).length : bulkState(player).combinations,
		additionalData: { mode: runMode },
	});
	mode.track?.();
	const startedAt = Date.now();

	run.isCancelling = false;
	const planSteps = plan.flatMap(encounterPlan => encounterPlan.steps);
	const stepRows: BulkStepRow[] = lastStep ? [...planSteps, lastStep] : planSteps;
	run.steps = {
		rows: stepRows.map(step => step.row),
		groups: stepRows.map(step => step.group),
		// The last step's weight is set once its requests are built.
		weights: stepRows.map((_, index) => (index < planSteps.length ? sumOf(requestEstimates(planSteps[index].requests)) : 0)),
		seconds: [],
		running: 0,
		progress: 0,
		projectedProgress: 0,
		drops: mode.phases && { phases: mode.phases, running: 0, progress: 0 },
	};
	// The progress dialog mounts on `isRunning` and takes the steps from the progress there, before the first stage reports.
	setCandidateGearProgress(player);
	const modeFields = BULK_MODE_FIELDS[runMode];
	patchBulkState(player, { isRunning: true, ...(builds ? { buildsStarted: true } : runMode === 'gear' ? { gearStarted: true } : {}) });
	run.abortController = new AbortController();
	run.abortPromise = null;
	const abortSignal = run.abortController.signal;

	await sim.waitForInit();
	const resultsPatch = (results: BulkEncounterResults[] | null) => {
		const patch: Partial<Omit<BulkSlice, 'v'>> = { ...mode.fields?.() };
		patch[modeFields.results] = results;
		return patch;
	};
	const entries: BulkEncounterResults[] = [];
	let runError: unknown = null;

	try {
		// This has to name both: a batch replaces an in-flight single sim, and it replaces a previous
		// batch, which naming one would drop.
		await sim.signalManager.abortType(RequestTypes.IndividualSim | RequestTypes.BulkSim);
		const baseGear = player.getGear();
		patchBulkState(player, { runGear: baseGear, ...resultsPatch(null) });

		if (!builds) await refreshBulkCombinations(host);

		const send: SendRequest = request => runCoreBulkSim(host, abortSignal, request);
		const sendPlanned = mode.sendWith?.(send, baseGear, abortSignal) ?? send;
		let stepIndex = 0;
		for (const encounterPlan of plan) {
			const finished: BulkFinishedRequest[] = [];
			for (const { requests } of encounterPlan.steps) {
				const results = await runBatchStep(host, abortSignal, stepIndex++, requests, sendPlanned);
				finished.push(...requests.map(({ request }, index) => ({ ...request, baseline: mode.baseline?.(), result: results[index] })));
			}
			// Without the Current bundle, an encounter whose every bundle failed a stat constraint ranks nothing.
			if (!finished[0].reference && finished.every(({ result }) => !result.baseline)) {
				const { isCurrent, name } = encounterPlan.encounter;
				const encounter = isCurrent ? i18n.t('bulk_tab.settings.encounters.current') : name;
				toastManager.add({ variant: 'warning', body: i18n.t('bulk_tab.notifications.no_bundle_met_constraints', { encounter }) });
				continue;
			}
			// Pushed only once every request finished, so a cancel or error mid-encounter drops the encounter.
			entries.push({
				name: encounterPlan.encounter.name,
				isCurrent: encounterPlan.encounter.isCurrent,
				duration: encounterPlan.encounter.encounter.duration,
				durationVariation: encounterPlan.encounter.encounter.durationVariation,
				results: rankEncounterResults(finished, baseGear, mode.topResults, metric),
			});
		}
		// After the push, so a cancel or error here keeps the run's own results. Its requests go out as they are, as the
		// Drops cache stores the Drops request alone.
		await lastStep?.run(entries, requests => runBatchStep(host, abortSignal, stepIndex, requests, send));
		// A last step with nothing to send still ends the bar at the batch's end.
		if (lastStep && run.steps.running < stepIndex && run.progress) {
			emitProgress(player, { ...run.progress, current: BAR_RESOLUTION, total: BAR_RESOLUTION, readout: percentDone(1) });
		}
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
		// Tracking reports the error that the toast's generic message wraps.
		const failure = runError === null ? undefined : messageOf(runError instanceof Error ? (runError.cause ?? runError) : runError);
		// Stat weights and the stat sweep abort every request. The batch then ends on an aborted outcome, which `runCoreBulkSim` throws with no message.
		const cancelled = wasCancelling || failure === '';
		trackSimOutcome(
			'simulate',
			cancelled ? 'batch_cancel' : failure !== undefined ? 'batch_error' : 'batch_complete',
			startedAt,
			cancelled ? undefined : failure,
			{
				mode: runMode,
			},
		);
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
		patchBulkState(player, entries.length ? { isRunning: false, ...resultsPatch(entries) } : { isRunning: false });
	}
};
