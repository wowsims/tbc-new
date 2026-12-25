import {
	BulkCandidatesRequest,
	BulkCandidatesResult,
	BulkCombinationCountRequest,
	BulkCombinationCountResult,
	BulkGearCandidate,
	BulkSettings,
	BulkSimRequest,
	BulkSimResult,
	BulkStatConstraint,
	ComputeStatsRequest,
	ComputeStatsResult,
	ErrorOutcome,
	ErrorOutcomeType,
	Player as PlayerProto,
	PlayerStats,
	PrecisionMetric,
	ProgressMetrics,
	Raid as RaidProto,
	RaidSimRequest,
	RaidSimResult,
	ReforgeOptimizeRequest,
	ReforgeOptimizeResult,
	ReforgeSettings,
	SimOptions,
	SimPrecision,
	SimType,
	StatSweepRequest,
	StatSweepResult,
	StatWeightsRequest,
	StatWeightsResult,
	StatWeightsTarget,
	StatWeightsTargetMetric,
} from '@generated/proto/api';
import { APLRotation } from '@generated/proto/apl';
import {
	ArmorType,
	ConsumableType,
	ConsumesSpec,
	Cooldowns,
	Debuffs,
	EquipmentSpec,
	Faction,
	GemColor,
	HealingModel,
	IndividualBuffs,
	ItemSlot,
	ItemSpec,
	ItemSwap,
	PartyBuffs,
	Profession,
	PseudoStat,
	RaidBuffs,
	RangedWeaponType,
	Stat,
	UnitReference,
	UnitReference_Type as UnitType,
	UnitStats,
	WeaponType,
} from '@generated/proto/common';
import { SimDatabase, SimGem } from '@generated/proto/db';
import {
	DatabaseFilters,
	FactionFilter,
	RaidFilterOption,
	SavedSettings,
	SimlParseRequest,
	SimlParseResult,
	SimlPrintRequest,
	SimlPrintResult,
	SimSettings as SimSettingsProto,
	SourceFilterOption,
	UIItem_FactionRestriction,
} from '@generated/proto/ui';
import { getLang } from '@i18n/locale_service';
import { SimRequest } from '@worker/types';

import { hasTouch } from '../shared/pointer';
import { makeBulkGearDatabase, makeBulkItemDatabaseFromSpecs } from './bulk/gear_database';
import {
	BULK_CACHE_PROGRESS_CHECK_MODULO,
	BULK_CACHE_YIELD_BUDGET_MS,
	type BulkSimReforgeCacheProgress,
	getBulkSimReforgeCacheData,
	writeBulkSimReforgeCacheResults,
} from './bulk/reforge_cache';
import type { BulkSimOverrides } from './bulk/types';
import { dedupeGearSets, throwIfAborted } from './bulk/utils';
import { CURRENT_PHASE, LOCAL_STORAGE_PREFIX } from './constants/other';
import { Player, professionSlots, UnitMetadata } from './player/player';
import { Database } from './proto/database';
import { Gear } from './proto/gear';
import { getReforgeCacheGearKey } from './proto/items';
import { extendPlayerProtoWithMissingEffects } from './proto/proto_migration';
import { hiddenRaidZoneIdsOf } from './proto/raids';
import { SimResult } from './proto/sim_result';
import { isSameSpecArm } from './proto/spec_functions';
import { StatCap, Stats } from './proto/stats';
import { Encounter } from './raid/encounter';
import { Raid } from './raid/raid';
import { defaultMinConsumableLvl } from './settings/consumables';
import { isPrecisionRun, MAX_ITERATIONS, precisionModeFromProto, precisionModeToProto } from './settings/precision';
import { itemsNamedIn } from './settings/stored_items';
import { SimRuns } from './sim_runs';
import { RequestTypes, SimSignalManager, type SimSignals } from './sim_signal_manager';
import { batch } from './state/batch';
import type { Env } from './state/env';
import { Emitter } from './state/events';
import { cacheRelevantReforgeRequest, getReforgeGemOptions, makeReforgeConfigRequestFields } from './state/reforge_request';
import { tryParseUrlLocation, type UrlParseData } from './state/sim_links';
import { createSimStore, patchSlice, type PrecisionMode, SimSettingsSlice, UISlice } from './state/sim_store';
import { subscribeStatsInputs, subscribeUiField } from './state/subscriptions';
import { classTalentsConfig, normalizeTalentString } from './talents/factory';
import { distinct, getEnumValues } from './utils/collections';
import { environmentOf } from './utils/env';
import { hashString, noop, sleep } from './utils/misc';
import { runConcurrentBulkSim, runConcurrentStatSweep, runConcurrentStatWeights, runFixedSim, runPrecisionTargetSim } from './wasm';
import { abortedOutcome } from './wasm/round_runner';
import { ROUND_BLOCK_ITERATIONS, ROUND_DEFAULT_TARGET_ERROR_PCT } from './wasm/rounds_constants_auto_gen';
import { generateRequestId, WorkerPool, WorkerProgressCallback } from './workers/worker_pool';

export const WASM_CONCURRENCY_STORAGE_KEY = `${LOCAL_STORAGE_PREFIX}_wasmconcurrency`;
// Without the spec prefix, so every spec page shares the one setting.
export const SHOW_POWER_TOOLS_STORAGE_KEY = `${LOCAL_STORAGE_PREFIX}_showpowertools`;
export type ReforgeOptimizeConfig = {
	gear: Gear;
	preCapEPWeights: Stats;
	undershootCaps: Stats;
	settings: ReforgeSettings;
	softCaps: StatCap[];
	/** A batch's stat constraints, which the gems have to meet. Suggest Gems sends none. */
	statConstraints?: BulkStatConstraint[];
	debug?: boolean;
};

type BulkCandidateSpec = { index: number; spec: EquipmentSpec; gearKey: string };

interface SimProps {
	// The type of sim. Default `SimType.SimTypeIndividual`
	type?: SimType;
	// Browser adapter used by the domain layer (storage / location / hardware /
	// page hide). Page entries pass `browserEnv`; test harnesses an in-memory one.
	env: Env;
	// The items the page's stored settings name, loaded into the database before `waitForInit` settles.
	storedItems: EquipmentSpec;
}

export type RunSimOptions = {
	silent?: boolean; // If true, don't emit the simResultEmitter event.
	debug?: boolean;
	singleIteration?: boolean; // If true, only run a single iteration (for testing purposes).
	iterations?: number;
	precision?: boolean; // In Target ± mode, runs until the setting's ± is reached, in place of singleIteration or iterations.
	targetErrorPct?: number; // Runs until this ± in percent is reached, whatever the precision mode and the setting's ±.
	// Replaces the request player's equipment. Its items are added to the player's database.
	gear?: Gear;
	onProgress?: WorkerProgressCallback;
	raw?: boolean;
};

export type StatWeightsOptions = {
	iterations?: number; // Unset uses the sim's iteration setting; a target ignores it and starts every stat at 1,000.
	targetEpCi?: number; // The 90% ± of each targeted EP to reach by adding iterations; unset runs the iterations once.
	maxIterationMultiplier?: number;
	targetMetrics?: StatWeightsTargetMetric[]; // The metrics the target applies to; unset means DPS only.
	hpsReferenceStat?: Stat; // The stat HPS EP divides by; unset means the EP reference stat.
};

// Core Sim module which deals only with api types, no UI-related stuff.
// The backend cannot tell an inactive meta gem from an active one, so an unmet
// meta requirement would still grant its stats. Mirrors ui/core/sim.ts.
const gearAsBackendSpec = (gear: Gear): EquipmentSpec => {
	const spec = gear.asSpec();
	const headIdx = gear.getItemSlots().indexOf(ItemSlot.ItemSlotHead);
	if (headIdx >= 0 && gear.hasInactiveMetaGem()) {
		spec.items[headIdx].metaGemDisabled = true;
	}
	return spec;
};

// Added to what the player brings: the gear alone leaves out the consumables and the item swap set, and a worker
// that has not seen them yet drops the first and fails on the second.
const addGearToDatabase = (player: PlayerProto, gear: Gear, db: Database) => {
	const gearDatabase = gear.toDatabase(db);
	player.database = player.database ? Database.mergeSimDatabases(player.database, gearDatabase) : gearDatabase;
};

export class Sim {
	private readonly workerPool: WorkerPool;

	readonly type: SimType;
	// Browser adapter for the domain layer; see state/env.ts.
	readonly env: Env;
	readonly raid: Raid;
	readonly encounter: Encounter;

	private db_: Database | null = null;
	// The settings the page's link carries, decoded before `waitForInit` resolves so that the settings load
	// at its first callback stays synchronous: callbacks registered after it expect the settings applied.
	linkedSettings: UrlParseData | null = null;

	// The Zustand store backing this sim's state (see state/sim_store.ts).
	// Declared before the facades that write it.
	readonly store = createSimStore();

	private set(patch: Partial<SimSettingsSlice>) {
		patchSlice(this.store, 'sim', patch);
	}

	readonly crashEmitter = new Emitter<SimError>();

	// Fires when a sim worker crashes, whether or not its request then runs again.
	readonly workerCrashEmitter = new Emitter();

	// Fires when a raid sim API call completes.
	readonly simResultEmitter = new Emitter<SimResult>();

	private readonly _initPromise: Promise<any>;
	isNative: boolean | undefined = undefined;

	// These callbacks are needed so we can apply BuffBot modifications automatically before sending requests.
	private modifyRaidProto: (raidProto: RaidProto) => void = noop;

	readonly signalManager: SimSignalManager;
	readonly runs: SimRuns;

	constructor({ type, env, storedItems }: SimProps) {
		this.type = type ?? SimType.SimTypeIndividual;
		this.env = env;

		this.workerPool = new WorkerPool(1, () => this.workerCrashEmitter.emit());
		subscribeUiField(
			this,
			'wasmConcurrency',
		)(async () => {
			// Prevent using worker concurrency when not running wasm. Local sim has native threading.
			if (await this.workerPool.isWasm()) {
				const nWorker = Math.max(1, Math.min(this.getWasmConcurrency(), this.env.hardwareConcurrency));
				this.workerPool.setNumWorkers(nWorker);
			}
		});

		let wasmConcurrencySetting = parseInt(this.env.storage.getItem(WASM_CONCURRENCY_STORAGE_KEY) ?? 'NaN');
		if (isNaN(wasmConcurrencySetting)) {
			wasmConcurrencySetting = 0;
			// With more than one logical core, half of them and at least 4, capped at 16 and at the cores there are.
			// TODO: Set based on browser/engine? E.g. Firefox has significant RAM and CPU usage per worker while Chrome can run many without a downside.
			const cores = this.env.hardwareConcurrency;
			if (cores > 1) {
				wasmConcurrencySetting = Math.min(cores, 16, Math.max(4, Math.floor(cores / 2)));
			}
		}
		this.setWasmConcurrency(wasmConcurrencySetting);
		this.setShowPowerTools(this.env.storage.getItem(SHOW_POWER_TOOLS_STORAGE_KEY) === 'true');

		// A native run goes on in the local server after its page is gone, so the page aborts it on the way out. A page
		// put in the back/forward cache loses its runs too.
		this.env.onPageHide(() => this.workerPool.abortOnServer());

		this.signalManager = new SimSignalManager();
		this.runs = new SimRuns(this.store, this.signalManager);

		const linkDecoded = tryParseUrlLocation(this.env.location).then(
			linked => (this.linkedSettings = linked),
			(e: unknown) => console.warn('Failed to parse link settings: ' + e),
		);
		this._initPromise = Promise.all([Database.get(), linkDecoded]).then(async ([db]) => {
			this.db_ = db;
			const linkedItems = itemsNamedIn(this.linkedSettings?.settings);
			await Database.loadLeftoversIfNecessary(EquipmentSpec.create({ items: [...storedItems.items, ...linkedItems] }));
			await this.resolveIsNative();
		});

		this.raid = new Raid(this);
		this.encounter = new Encounter(this);

		// Stats recompute on any raid/encounter change — one selector, so a batch
		// touching both recomputes once. Skipped while the initial settings load
		// is applying, so the load's many writes cost one recompute, which
		// applyLoadedSettings runs when it finishes.
		subscribeStatsInputs(this)(() => {
			if (this.applyingLoadedSettings) return;
			this.updateCharacterStats();
		});

		// Initial language write: initialization, not a change.
		this.store.setState(s => ({ ui: { ...s.ui, language: getLang() } }));
	}

	// True only while loadIndividualSettings is applying stored settings; see the
	// stats subscription in the constructor. Replaces a guard that recognised the
	// load by its EventID being 0, which stopped working once subscribers minted
	// their own ids instead of receiving the originating one.
	private applyingLoadedSettings = false;

	// Runs `apply` with the initial-settings-load flag set. Anything that does not
	// go through here keeps the normal recompute-on-change behaviour.
	applyLoadedSettings<T>(apply: () => T): T {
		this.applyingLoadedSettings = true;
		try {
			return apply();
		} finally {
			this.applyingLoadedSettings = false;
			// Not redundant: every recompute was suppressed for the whole load, and currentStats is never persisted.
			this.updateCharacterStats();
		}
	}

	waitForInit(): Promise<void> {
		return this._initPromise;
	}

	private async resolveIsNative() {
		try {
			this.isNative = !(await this.isWasm());
		} catch {
			// Probe failed - fall back to the hostname heuristic (a local host runs the
			// native sim, an external one runs wasm).
			this.isNative = environmentOf(this.env.location.hostname) === 'local';
		}
	}

	/**
	 * Check if workers are running wasm.
	 * @returns true if workers are running wasm.
	 */
	isWasm() {
		return this.workerPool.isWasm();
	}

	/**
	 * Whether the current environment should use wasm/worker concurrency methods.
	 * @returns true if running wasm workers and concurrency setting is active.
	 */
	async shouldUseWasmConcurrency() {
		return (await this.isWasm()) && this.getWasmConcurrency() >= 2 && this.workerPool.getNumWorkers() >= 2;
	}

	get db(): Database {
		return this.db_!;
	}

	setModifyRaidProto(newModFn: (raidProto: RaidProto) => void) {
		this.modifyRaidProto = newModFn;
	}

	getModifiedRaidProto(): RaidProto {
		const raidProto = this.raid.toProto(false, true);
		this.modifyRaidProto(raidProto);

		// Remove any inactive meta gems, since the backend doesn't have its own validation.
		raidProto.parties.forEach(party => {
			party.players.forEach(player => {
				if (!player.equipment) {
					return;
				}

				let gear = this.db.lookupEquipmentSpec(player.equipment);
				let gearChanged = false;

				const isEnchanter = [player.profession1, player.profession2].includes(Profession.Enchanting);

				// Remove ring enchants if not an enchanter.
				if (!isEnchanter) {
					gear = gear.withoutEnchanting();
					gearChanged = true;
				}

				// An inactive meta gem is flagged rather than removed, so that flag still has to reach
				// the backend even when nothing else about the gear changed. Dropping the second half
				// of this condition leaves an enchanter — the only player whose gear is otherwise
				// untouched here — simming an unmet meta gem's full stats.
				if (gearChanged || gear.hasInactiveMetaGem()) {
					player.equipment = gearAsBackendSpec(gear);
				}

				extendPlayerProtoWithMissingEffects(player, this.db);
			});
		});

		return raidProto;
	}

	// With `recordSeed` false the seed is not recorded as the last used, for a request that runs another seed or none.
	makeRaidSimRequest(options: RunSimOptions = {}, recordSeed = true): RaidSimRequest {
		const raid = this.getModifiedRaidProto();
		const encounter = this.encounter.toProto();

		const runPrecision = this.getRunPrecision();
		const precise = options.targetErrorPct !== undefined || (options.precision && runPrecision.precisionMode === 'target');
		const fixedIterations = options.singleIteration ? 1 : (options.iterations ?? runPrecision.iterations);

		// TODO: remove any replenishment from sim request here? probably makes more sense to do it inside the sim to protect against accidents
		return RaidSimRequest.create({
			requestId: generateRequestId(SimRequest.raidSimAsync),
			type: this.type,
			raid: raid,
			encounter: encounter,
			simOptions: SimOptions.create({
				iterations: precise ? 0 : fixedIterations,
				randomSeed: BigInt(this.nextRngSeed(recordSeed)),
				debugFirstIteration: true,
				debug: options.debug ?? false,
				precision: precise
					? SimPrecision.create({
							targetErrorPct: options.targetErrorPct ?? runPrecision.target,
							metric: this.precisionMetric(),
							maxIterationMultiplier: Math.min(runPrecision.maxIterationMultiplier, MAX_ITERATIONS),
						})
					: undefined,
			}),
		});
	}

	private precisionMetric(): PrecisionMetric {
		const spec = this.raid.getActivePlayers()[0]?.getPlayerSpec();
		if (spec?.isTankSpec) return PrecisionMetric.PrecisionMetricTps;
		if (spec?.isHealingSpec) return PrecisionMetric.PrecisionMetricHps;
		return PrecisionMetric.PrecisionMetricDps;
	}

	private requireRunnableSetup() {
		if (this.raid.isEmpty()) {
			throw new Error('Raid is empty! Try adding some players first.');
		} else if (this.encounter.getTargets().length < 1) {
			throw new Error('Encounter has no targets! Try adding some targets first.');
		}
	}

	// Worker concurrency only runs on wasm workers (the local sim has native threading). Without it, and for a count of one
	// block or less, one worker's sim runs the request on its own engine (dispatchSim in sim/core/sim.go).
	private async dispatchSim(request: RaidSimRequest, onProgress: WorkerProgressCallback, signals: SimSignals): Promise<RaidSimResult> {
		if (isPrecisionRun(request.simOptions)) {
			if (await this.shouldUseWasmConcurrency()) return runPrecisionTargetSim(request, this.workerPool, onProgress, signals);
		} else if (request.simOptions!.iterations > ROUND_BLOCK_ITERATIONS && (await this.shouldUseWasmConcurrency())) {
			return runFixedSim(request, this.workerPool, onProgress, signals);
		}
		return this.workerPool.raidSimAsync(request, onProgress, signals);
	}

	runSim(options: RunSimOptions & { raw: true }): Promise<[RaidSimRequest, RaidSimResult] | ErrorOutcome>;
	runSim(options?: RunSimOptions & { raw?: false }): Promise<SimResult | ErrorOutcome>;
	async runSim(options: RunSimOptions = {}): Promise<SimResult | ErrorOutcome | [RaidSimRequest, RaidSimResult]> {
		this.requireRunnableSetup();

		const signals = this.signalManager.registerRunning(RequestTypes.IndividualSim);
		try {
			await this.waitForInit();

			const request = this.makeRaidSimRequest(options);
			const player = request.raid!.parties[0].players[0];

			if (options.gear) {
				const gear = Sim.prepareGear(options.gear, [player.profession1, player.profession2].includes(Profession.Enchanting));
				addGearToDatabase(player, gear, this.db);
				player.equipment = gearAsBackendSpec(gear);
				if (player.consumables) player.consumables = gear.adjustImbues(player.consumables);
			}

			const onProgress = options.onProgress ?? noop;
			const result = await this.dispatchSim(request, onProgress, signals);

			if (result.error) {
				if (result.error.type != ErrorOutcomeType.ErrorOutcomeError) return result.error;
				throw new SimError(result.error.message);
			}

			if (options.raw) return [request, result];

			const simResult = await SimResult.makeNew(request, result);
			if (!options.silent) {
				this.simResultEmitter.emit(simResult);
			}
			return simResult;
		} catch (error) {
			if (error instanceof SimError) throw error;
			if (signals.abort.isTriggered()) return abortedOutcome();
			console.error(error);
			throw new Error('Something went wrong running your sim. Reload the page and try again.');
		} finally {
			this.signalManager.unregisterRunning(signals);
		}
	}

	// Normalizes gear for a sim/bulk/reforge request
	private static prepareGear(gear: Gear, isEnchanter: boolean): Gear {
		// Remove ring enchants if not an enchanter.
		if (!isEnchanter) {
			gear = gear.withoutEnchanting();
		}
		return gear;
	}

	// Extends a request's SimDatabase with the optimizer's gem options, so the backend
	// optimizer can resolve them.
	private augmentDatabaseForReforge(
		database: SimDatabase,
		gemOptions: Array<{ id: number; name: string; color: GemColor; stats: number[]; unique: boolean }>,
	): void {
		database.gems = distinct(
			database.gems.concat(
				gemOptions.map(gem =>
					SimGem.create({
						id: gem.id,
						name: gem.name,
						color: gem.color,
						stats: gem.stats.slice(),
						unique: gem.unique,
					}),
				),
			),
			(a, b) => a.id == b.id,
		);
	}

	// The request without its candidates and their gear database, on the gear and settings the sim holds now.
	private describeBulkSimRequest(
		gearSetCount: number,
		reforgeConfig: ReforgeOptimizeConfig | undefined,
		bulkSettings: BulkSettings | undefined,
		overrides: BulkSimOverrides,
	) {
		const requestId = generateRequestId(SimRequest.bulkSimAsync);
		// The ranking finishes the shown rows at the precision Simulate runs at, or at the overrides' target, so the request
		// carries it as Simulate's does.
		const baseRequest = this.makeRaidSimRequest({ precision: true, targetErrorPct: overrides.targetErrorPct }, false);
		if (overrides.encounter) {
			baseRequest.encounter = Encounter.asLoaded(overrides.encounter, this.db);
		}
		baseRequest.requestId = requestId;
		baseRequest.simOptions!.debugFirstIteration = false;
		baseRequest.simOptions!.debug = false;

		if (overrides.settings) {
			this.applyBulkSettings(baseRequest, overrides.settings);
		}
		const player = baseRequest.raid!.parties[0].players[0];
		// A tank sims with the healing model its preset or saved encounter holds, as loading that encounter gives it, over
		// the settings' one.
		if (overrides.healingModel) {
			player.healingModel = this.raid.getActivePlayers()[0].getHealingModelFor(overrides.healingModel, baseRequest.encounter!.targets[0]);
		}
		if (overrides.build) {
			// Capped to the class's trees, as the live player's own string is when it is set.
			player.talentsString = normalizeTalentString(overrides.build.talentsString, classTalentsConfig[player.class]);
			player.rotation = APLRotation.clone(overrides.build.rotation);
			player.bonusStats = UnitStats.clone(overrides.build.bonusStats);
			player.cooldowns = Cooldowns.create({ hpPercentForDefensives: overrides.build.hpPercentForDefensives });
		}
		const isEnchanter = [player.profession1, player.profession2].includes(Profession.Enchanting);
		const prepareGear = (gear: Gear) => Sim.prepareGear(gear, isEnchanter);

		const baselineGear = prepareGear(overrides.baselineGear ?? this.raid.getActivePlayers()[0].getGear());
		const bulkReforgeRequest = reforgeConfig ? this.makeBulkSimReforgeRequest(reforgeConfig) : undefined;
		if (bulkReforgeRequest && bulkSettings) {
			// The stat constraints are rows of the gem optimizer's model, so they belong to
			// its request and to the cache key derived from it (see cacheRelevantReforgeRequest).
			bulkReforgeRequest.statConstraints = bulkSettings.statConstraints.map(constraint => BulkStatConstraint.clone(constraint));
		}
		if (!this.getFixedRngSeed()) {
			// Derive the seed from the run's content instead of Math.random(): the same
			// setup then reproduces bit-identical results (the whole pipeline is
			// deterministic given a seed), while any change to the setup draws a fresh
			// sample. An explicit fixed RNG seed still takes precedence above. The three
			// parts are hashed individually (they are already JSON) and the digests
			// combined, avoiding a second full serialization pass. The candidates are
			// covered by the settings that generate them on a native server, and by their
			// count in the browser, which is handed the gear sets and at most the stat
			// constraints. Drops (`singleChange`) hashes neither its items nor their count, so
			// every item, cached or not, and a baseline simmed alone run on one seed.
			const singleChange = bulkSettings?.singleChange ?? false;
			const seededSettings = singleChange ? { ...bulkSettings!, items: [] } : bulkSettings;
			const contentHash = hashString(
				hashString(EquipmentSpec.toJsonString(baselineGear.asSpec())) +
					hashString(
						(seededSettings ? BulkSettings.toJsonString(seededSettings) : '') + (gearSetCount && !singleChange ? String(gearSetCount) : ''),
					) +
					hashString(bulkReforgeRequest ? ReforgeOptimizeRequest.toJsonString(cacheRelevantReforgeRequest(bulkReforgeRequest)) : ''),
			);
			baseRequest.simOptions!.randomSeed = BigInt('0x' + contentHash.slice(0, 8));
		}
		player.equipment = baselineGear.asSpec();
		const request = BulkSimRequest.create({
			requestId,
			baseRequest,
			topResults: overrides.topResults ?? 0,
			allResults: overrides.topResults === 0,
			rankToBaseline: overrides.rankToBaseline ?? false,
			rankingMetric: overrides.rankingMetric ?? PrecisionMetric.PrecisionMetricDps,
			reforgeRequest: bulkReforgeRequest,
			bulkSettings,
			baselineFromCandidates: overrides.baselineFromCandidates ?? false,
		});
		return { request, baselineGear, prepareGear };
	}

	/**
	 * The request `runBulkSim` would send for these settings, on the gear worn now unless the overrides name another,
	 * without the candidates, their database and anything the gem optimizer or its cache would answer.
	 */
	makeBulkSimRequest(bulkSettings: BulkSettings, overrides: BulkSimOverrides = {}, reforgeConfig?: ReforgeOptimizeConfig): BulkSimRequest {
		return this.describeBulkSimRequest(overrides.candidates?.length ?? 0, reforgeConfig, bulkSettings, overrides).request;
	}

	// The native server's candidates for the settings, each with the key its solve is cached under.
	private async buildBulkCandidates(
		bulkSettings: BulkSettings,
		prepareGear: (gear: Gear) => Gear,
		frozenItemSlots: ItemSlot[] | undefined,
		onProgress: ((progress: BulkSimReforgeCacheProgress) => void) | undefined,
		abortSignal: AbortSignal | undefined,
	): Promise<BulkCandidateSpec[]> {
		const bulkCandidatesResult = await this.getBulkCandidates(bulkSettings);
		if (bulkCandidatesResult.error) {
			throw new Error(bulkCandidatesResult.error.message || 'Failed to build bulk candidates');
		}

		const totalCandidates = bulkCandidatesResult.candidates.length;
		onProgress?.({
			stage: 'candidate-build',
			processedCandidates: 0,
			totalCandidates,
			restoredCandidates: 0,
		});
		const candidates: BulkCandidateSpec[] = [];
		let lastYieldAt = performance.now();
		let lastProgressEmitAt = lastYieldAt;
		const reportCandidateBuildProgress = (processedCandidates: number) => {
			if (processedCandidates % BULK_CACHE_PROGRESS_CHECK_MODULO !== 0 && processedCandidates !== totalCandidates) return;
			const now = performance.now();
			if (processedCandidates !== totalCandidates && now - lastProgressEmitAt < BULK_CACHE_YIELD_BUDGET_MS) return;
			onProgress?.({
				stage: 'candidate-build',
				processedCandidates,
				totalCandidates,
				restoredCandidates: 0,
			});
			lastProgressEmitAt = now;
		};
		for (let i = 0; i < bulkCandidatesResult.candidates.length; i++) {
			throwIfAborted(abortSignal);
			const candidate = bulkCandidatesResult.candidates[i];
			if (candidate.gear) {
				// Prepare spec (remove ring enchants for a non-enchanter) before computing cache key
				// so cache key matches what would be computed from prepared Gear objects
				const preparedGear = prepareGear(this.db.lookupEquipmentSpec(candidate.gear));
				const preparedSpec = preparedGear.asSpec();
				candidates.push({
					index: candidate.index,
					spec: preparedSpec,
					gearKey: getReforgeCacheGearKey(preparedSpec, frozenItemSlots),
				});
			}
			reportCandidateBuildProgress(i + 1);

			// Periodically yield so large candidate lists do not block popup/UI rendering.
			if (i % 2000 === 0) {
				const yieldNow = performance.now();
				if (yieldNow - lastYieldAt >= BULK_CACHE_YIELD_BUDGET_MS) {
					await sleep(0);
					lastYieldAt = performance.now();
				}
			}
		}
		return candidates;
	}

	// The request `runBulkSim` sends, and the gem cache entries its solves are written to.
	private async prepareBulkSimRequest(
		gearSets: Gear[],
		reforgeConfig: ReforgeOptimizeConfig | undefined,
		bulkSettings: BulkSettings | undefined,
		onCacheRestoreProgress: ((progress: BulkSimReforgeCacheProgress) => void) | undefined,
		abortSignal: AbortSignal | undefined,
		overrides: BulkSimOverrides,
	) {
		const sentGear = overrides.candidates ?? gearSets;
		const { request, baselineGear, prepareGear } = this.describeBulkSimRequest(sentGear.length, reforgeConfig, bulkSettings, overrides);
		const player = request.baseRequest!.raid!.parties[0].players[0];
		// Describing a request records no seed, so only a run sets the last used one.
		this.setLastUsedRngSeed(Number(request.baseRequest!.simOptions!.randomSeed));
		const useWasmBulkSim = await this.isWasm();
		// A Builds request (overrides.build) sends its gear sets, and its bulk settings hold the stat constraints alone.
		const backendBuildCandidates = !useWasmBulkSim && !!bulkSettings && !overrides.build && overrides.candidates === undefined;
		let gearCandidates = sentGear.map((gear, index) => ({ index, gear: prepareGear(gear) }));
		if (overrides.candidates) {
			const distinctGear = new Set(
				dedupeGearSets(
					gearCandidates.map(({ gear }) => gear),
					[baselineGear],
				),
			);
			gearCandidates = gearCandidates.filter(({ gear }) => distinctGear.has(gear));
			// The settings made these candidates. Sent along, they would have the native server make its own for an empty list.
			const statConstraints = bulkSettings?.statConstraints ?? [];
			request.bulkSettings = statConstraints.length && gearCandidates.length ? BulkSettings.create({ statConstraints }) : undefined;
			if (!gearCandidates.length) request.reforgeRequest = undefined;
		}
		const bulkReforgeRequest = request.reforgeRequest;
		const preparedGearSets = gearCandidates.map(({ gear }) => gear);
		const frozenItemSlots =
			bulkReforgeRequest?.settings?.freezeItemSlots && bulkReforgeRequest.settings.frozenItemSlots.length
				? bulkReforgeRequest.settings.frozenItemSlots
				: undefined;
		const preparedCandidates =
			backendBuildCandidates && bulkSettings
				? await this.buildBulkCandidates(bulkSettings, prepareGear, frozenItemSlots, onCacheRestoreProgress, abortSignal)
				: undefined;
		const bulkReforgeCacheData = bulkReforgeRequest
			? await getBulkSimReforgeCacheData({
					player: this.raid.getActivePlayers()[0],
					// A Builds request's solves run under its own talents, bonus stats and settings, so they key its cache entries.
					build: overrides.build
						? { talentsString: player.talentsString, bonusStats: player.bonusStats ?? UnitStats.create(), settings: overrides.settings }
						: undefined,
					gearSets: backendBuildCandidates ? undefined : preparedGearSets,
					candidateSpecs: preparedCandidates?.map(candidate => candidate.spec),
					candidateGearKeys: preparedCandidates?.map(candidate => candidate.gearKey),
					candidateIndices: (preparedCandidates ?? gearCandidates).map(candidate => candidate.index),
					db: this.db,
					reforgeRequest: bulkReforgeRequest,
					raidBuffs: this.raid.getBuffs(),
					partyBuffs: this.raid.getActivePlayers()[0].getParty()?.getBuffs(),
					debuffs: this.raid.getDebuffs(),
					onProgress: onCacheRestoreProgress,
					signal: abortSignal,
				})
			: undefined;
		throwIfAborted(abortSignal);
		const cachedOptimizedGearSets = bulkReforgeCacheData?.cachedOptimizedGearSets ?? [];
		const bulkGearDatabase =
			backendBuildCandidates && bulkSettings
				? makeBulkItemDatabaseFromSpecs(this.db, baselineGear, bulkSettings)
				: makeBulkGearDatabase(
						this.db,
						[baselineGear, ...preparedGearSets, ...cachedOptimizedGearSets],
						[],
						bulkSettings?.enchants.flatMap(options => options.effectIds),
					);
		if (bulkReforgeRequest) {
			this.augmentDatabaseForReforge(bulkGearDatabase, bulkReforgeRequest.gemOptions);
		}
		player.database = player.database ? Database.mergeSimDatabases(player.database, bulkGearDatabase) : bulkGearDatabase;
		throwIfAborted(abortSignal);
		request.candidates =
			bulkReforgeCacheData?.candidates ??
			preparedCandidates?.map(candidate => ({ index: candidate.index, gear: candidate.spec })) ??
			gearCandidates.map(({ index, gear }) => ({ index, gear: gear.asSpec() }));
		request.optimizedCandidates = bulkReforgeCacheData?.optimizedCandidates ?? [];
		return { request, useWasmBulkSim, bulkReforgeCacheData };
	}

	async runBulkSim(
		gearSets: Gear[],
		onProgress: WorkerProgressCallback,
		reforgeConfig?: ReforgeOptimizeConfig,
		bulkSettings?: BulkSettings,
		onCacheRestoreProgress?: (progress: BulkSimReforgeCacheProgress) => void,
		abortSignal?: AbortSignal,
		overrides: BulkSimOverrides = {},
	): Promise<BulkSimResult | ErrorOutcome> {
		this.requireRunnableSetup();

		const signals = this.signalManager.registerRunning(RequestTypes.BulkSim);
		try {
			await this.waitForInit();

			const {
				request: bulkRequest,
				useWasmBulkSim,
				bulkReforgeCacheData,
			} = await this.prepareBulkSimRequest(gearSets, reforgeConfig, bulkSettings, onCacheRestoreProgress, abortSignal, overrides);
			let result: BulkSimResult;
			// Incremental cache writes for reforge results as candidates complete; keys written
			// here are excluded from the final catch-all write below.
			const cacheWrites: Promise<void>[] = [];
			const incrementallyWrittenKeys = new Set<string>();
			const writeCacheEntriesIncrementally = (candidates: BulkGearCandidate[]) => {
				if (!bulkReforgeCacheData) return;
				const cacheEntries: Array<{ key: string; optimizedGear: EquipmentSpec }> = [];
				for (const candidate of candidates) {
					const cacheKey = bulkReforgeCacheData.cacheKeysByCandidateIndex.get(candidate.index);
					if (!cacheKey || !candidate.gear) {
						continue;
					}
					incrementallyWrittenKeys.add(cacheKey);
					cacheEntries.push({ key: cacheKey, optimizedGear: candidate.gear });
				}
				if (cacheEntries.length) {
					cacheWrites.push(bulkReforgeCacheData.cache.setGearMany(cacheEntries));
				}
			};
			// Only use worker based concurrency when running wasm. Local sim has native threading.
			if (useWasmBulkSim) {
				const pendingCandidates: BulkGearCandidate[] = [];
				const onReforgeCandidateOptimized = (candidate: BulkGearCandidate, optimizedGear: EquipmentSpec) => {
					pendingCandidates.push(BulkGearCandidate.create({ index: candidate.index, gear: optimizedGear }));
					if (pendingCandidates.length >= 500) {
						writeCacheEntriesIncrementally(pendingCandidates.splice(0));
					}
				};
				result = await runConcurrentBulkSim(bulkRequest, this.workerPool, onProgress, signals, onReforgeCandidateOptimized);
				writeCacheEntriesIncrementally(pendingCandidates.splice(0));
			} else {
				// Wrap onProgress to also write partial reforge candidates to cache incrementally
				const wrappedOnProgress: WorkerProgressCallback = (progress: ProgressMetrics) => {
					onProgress(progress);
					if (progress.optimizedCandidates?.length) {
						writeCacheEntriesIncrementally(progress.optimizedCandidates);
					}
				};
				result = await this.workerPool.bulkSimAsync(bulkRequest, wrappedOnProgress, signals);
			}
			// Wait for all incremental cache writes, then write any candidates that never came
			// through a partial update (e.g. solves that deduplicated onto another candidate).
			await Promise.all(cacheWrites);
			if (bulkReforgeCacheData && result.optimizedCandidates?.length) {
				const remainingCandidates = result.optimizedCandidates.filter(candidate => {
					const cacheKey = bulkReforgeCacheData.cacheKeysByCandidateIndex.get(candidate.index);
					return cacheKey && !incrementallyWrittenKeys.has(cacheKey);
				});
				if (remainingCandidates.length) {
					await writeBulkSimReforgeCacheResults(remainingCandidates, bulkReforgeCacheData);
				}
			}
			if (result.error) {
				if (result.error.type != ErrorOutcomeType.ErrorOutcomeError) return result.error;
				throw new SimError(result.error.message);
			}

			return result;
		} catch (error) {
			if (error instanceof SimError) throw error;
			console.error(error);
			throw new Error('Something went wrong running your bulk sim. Reload the page and try again.', { cause: error });
		} finally {
			this.signalManager.unregisterRunning(signals);
		}
	}

	// Writes the fields applySavedSettings (features/settings) loads from `settings` onto the request, as the live
	// player's toProto would send them once loaded. ui/sim cannot import it, so a field it gains is added here too.
	private applyBulkSettings(request: RaidSimRequest, settings: SavedSettings): void {
		const raid = request.raid!;
		const party = raid.parties[0];
		const player = party.players[0];
		const itemSwapGear = this.db.lookupItemSwap(settings.itemSwap ?? ItemSwap.create());

		// Cloned, so a request never shares a message with the stored entry, which later requests and the UI read.
		raid.buffs = RaidBuffs.clone(settings.raidBuffs ?? RaidBuffs.create());
		raid.debuffs = Debuffs.clone(settings.debuffs ?? Debuffs.create());
		party.buffs = PartyBuffs.clone(settings.partyBuffs ?? PartyBuffs.create());
		player.buffs = IndividualBuffs.clone(settings.playerBuffs ?? IndividualBuffs.create());
		player.race = settings.race;
		[player.profession1, player.profession2] = professionSlots(settings.professions, [player.profession1, player.profession2]);
		// The potions and conjured items a sim may pick from follow the class and spec alone, so they stay as sent. The swap
		// stones are matched to the entry's swap weapons, those of the hands by the sim to each candidate's.
		player.consumables = ConsumesSpec.create({
			...itemSwapGear.adjustSwapImbues(settings.consumables ?? ConsumesSpec.create()),
			potions: player.consumables?.potions ?? [],
			conjuredItems: player.consumables?.conjuredItems ?? [],
		});
		player.enableItemSwap = settings.enableItemSwap;
		player.itemSwap = ItemSwap.create({
			prepullBonusStats: Stats.fromProto(settings.itemSwap?.prepullBonusStats).toProto(),
			items: itemSwapGear.asArray().map(item => (item ? item.asSpec() : ItemSpec.create())),
		});
		player.reactionTimeMs = settings.reactionTimeMs;
		player.reactionTimeMaxMs = settings.reactionTimeMaxMs;
		player.channelClipDelayMs = settings.channelClipDelayMs;
		player.channelClipDelayMaxMs = settings.channelClipDelayMaxMs;
		player.inFrontOfTarget = settings.inFrontOfTarget;
		player.distanceFromTarget = settings.distanceFromTarget;
		player.healingModel = this.raid.getActivePlayers()[0].getHealingModelFor(settings.healingModel ?? HealingModel.create(), request.encounter!.targets[0]);
		if (isSameSpecArm(settings.spec, player.spec)) player.spec = SavedSettings.clone(settings).spec;

		const swapDatabase = itemSwapGear.toDatabase(this.db);
		player.database = player.database ? Database.mergeSimDatabases(player.database, swapDatabase) : swapDatabase;
		extendPlayerProtoWithMissingEffects(player, this.db);
	}

	// On `gear`, or on the gear worn now, whose gems the candidates take over.
	private makeBulkBaseRequest(bulkSettings: BulkSettings, gear = this.raid.getActivePlayers()[0].getGear()): RaidSimRequest {
		const baseRequest = this.makeRaidSimRequest({ precision: true }, false);
		const player = baseRequest.raid!.parties[0].players[0];
		const isEnchanter = [player.profession1, player.profession2].includes(Profession.Enchanting);
		const baselineGear = Sim.prepareGear(gear, isEnchanter);
		const bulkGearDatabase = makeBulkItemDatabaseFromSpecs(this.db, baselineGear, bulkSettings);
		player.database = player.database ? Database.mergeSimDatabases(player.database, bulkGearDatabase) : bulkGearDatabase;
		player.equipment = baselineGear.asSpec();
		baseRequest.raid!.parties[0].players[0] = player;
		return baseRequest;
	}

	async getBulkCombinationCount(bulkSettings: BulkSettings): Promise<BulkCombinationCountResult> {
		this.requireRunnableSetup();

		await this.waitForInit();
		const baseRequest = this.makeBulkBaseRequest(bulkSettings);
		const request = BulkCombinationCountRequest.create({
			baseRequest,
			bulkSettings,
		});
		return await this.workerPool.bulkCombinationCount(request);
	}

	/** The gear sets the settings make of `baselineGear`, each with its gems where they fit, or of the gear worn now. */
	async getBulkCandidates(bulkSettings: BulkSettings, baselineGear?: Gear): Promise<BulkCandidatesResult> {
		this.requireRunnableSetup();

		await this.waitForInit();
		const baseRequest = this.makeBulkBaseRequest(bulkSettings, baselineGear);
		const request = BulkCandidatesRequest.create({
			baseRequest,
			bulkSettings,
		});
		return await this.workerPool.bulkCandidates(request);
	}

	// SIML (sim/siml/SPEC.md), read and written by the sim.
	simlParse(request: SimlParseRequest): Promise<SimlParseResult> {
		return this.workerPool.simlParse(request);
	}

	simlPrint(request: SimlPrintRequest): Promise<SimlPrintResult> {
		return this.workerPool.simlPrint(request);
	}

	// Stats for a hypothetical gear set, without touching the player's own current stats or
	// metadata. Used by the gem optimizer and by batch simming.
	async getCharacterStatsForGear(gear: Gear): Promise<PlayerStats> {
		await this.waitForInit();

		const raidProto = this.getModifiedRaidProto();
		const player = raidProto.parties[0].players[0];
		addGearToDatabase(player, gear, this.db);
		player.equipment = gearAsBackendSpec(gear);
		extendPlayerProtoWithMissingEffects(player, this.db);
		raidProto.parties[0].players[0] = player;

		const result = await this.workerPool.computeStats(
			ComputeStatsRequest.create({
				raid: raidProto,
				encounter: this.encounter.toProto(),
			}),
		);
		if (result.errorResult != '') {
			this.crashEmitter.emit(new SimError(result.errorResult));
		}

		return result.raidStats!.parties[0].players[0];
	}

	// The stats of `raidProto`, a raid from getModifiedRaidProto() the caller has edited, without touching the players' own
	// current stats or metadata. An error comes back in `errorResult` for the caller to raise.
	async computeRaidStats(raidProto: RaidProto): Promise<ComputeStatsResult> {
		await this.waitForInit();
		return this.workerPool.computeStats(
			ComputeStatsRequest.create({
				raid: raidProto,
				encounter: this.encounter.toProto(),
			}),
		);
	}

	// This should be invoked internally whenever stats might have changed.
	private characterStatsVersion = 0;

	async updateCharacterStats() {
		const version = ++this.characterStatsVersion;
		await this.waitForInit();
		// Capture the current players so we avoid issues if something changes while
		// request is in-flight.

		const players = this.raid.getPlayers();
		const req = ComputeStatsRequest.create({
			raid: this.getModifiedRaidProto(),
			encounter: this.encounter.toProto(),
		});
		const result = await this.workerPool.computeStats(req);
		// Two recomputes can be in flight at once and they settle in any order, so a reply that has
		// already been superseded must not write: it would overwrite newer stats with older ones.
		if (version !== this.characterStatsVersion) return;
		if (result.errorResult != '') {
			this.crashEmitter.emit(new SimError(result.errorResult));
			return;
		}

		batch(async () => {
			const playerUpdatePromises = result
				.raidStats!.parties.map((partyStats, partyIndex) =>
					partyStats.players.map((playerStats, playerIndex) => {
						const player = players[partyIndex * 5 + playerIndex];
						if (player) {
							player.setCurrentStats(playerStats);
							return player.updateMetadata();
						} else {
							return null;
						}
					}),
				)
				.flat()
				.filter(p => p != null) as Array<Promise<boolean>>;

			const targetUpdatePromise = this.encounter.targetsMetadata.update(result.encounterStats!.targets.map(t => t.metadata!));

			const anyUpdates = await Promise.all(playerUpdatePromises.concat([targetUpdatePromise]));
			if (anyUpdates.some(v => v)) {
				this.store.setState(s => ({ sim: { ...s.sim, metadataVersion: s.sim.metadataVersion + 1 } }));
			}
		});
	}

	// Returns the stats for Player 0 without triggering any metadata updates.
	// Can be used for Suggest Gems / Batch Simming without interfering with the UI.
	// A result with `infeasibleStatConstraints` set is returned, not thrown: only a config with stat constraints gets one.
	async reforgeOptimize(config: ReforgeOptimizeConfig): Promise<ReforgeOptimizeResult> {
		const signals = this.signalManager.registerRunning(RequestTypes.ReforgeOptimize);
		try {
			await this.waitForInit();
			const gemOptions = getReforgeGemOptions(this.db);
			const raid = this.getModifiedRaidProto();
			const player = raid.parties[0].players[0];
			const gear = Sim.prepareGear(config.gear, [player.profession1, player.profession2].includes(Profession.Enchanting));
			addGearToDatabase(player, gear, this.db);
			this.augmentDatabaseForReforge(player.database!, gemOptions);
			player.equipment = gear.asSpec();
			raid.parties[0].players[0] = player;

			const request = ReforgeOptimizeRequest.create({
				requestId: generateRequestId(SimRequest.reforgeOptimizeAsync),
				raid,
				...makeReforgeConfigRequestFields(config, this.db),
				debug: config.debug ?? false,
			});
			const result = await this.workerPool.reforgeOptimizeAsync(request, signals);
			if (result.error && !result.infeasibleStatConstraints) {
				throw new SimError(result.error.message);
			}
			// A solve changes gems alone, so the gear keeps the ring enchants it was solved without.
			if (result.optimizedGear) {
				const { items } = config.gear.asSpec();
				for (const slot of [ItemSlot.ItemSlotFinger1, ItemSlot.ItemSlotFinger2]) {
					const ring = result.optimizedGear.items[slot];
					if (ring) ring.enchant = items[slot].enchant;
				}
			}
			return result;
		} finally {
			this.signalManager.unregisterRunning(signals);
		}
	}

	private makeBulkSimReforgeRequest(config: ReforgeOptimizeConfig): ReforgeOptimizeRequest {
		return ReforgeOptimizeRequest.create({
			requestId: generateRequestId(SimRequest.reforgeOptimizeAsync),
			...makeReforgeConfigRequestFields(config, this.db),
		});
	}

	async statWeights(
		player: Player<any>,
		epStats: Array<Stat>,
		epPseudoStats: Array<PseudoStat>,
		epReferenceStat: Stat,
		onProgress: WorkerProgressCallback,
		options: StatWeightsOptions = {},
	): Promise<StatWeightsResult> {
		this.requireRunnableSetup();

		await this.waitForInit();

		if (player.getParty() == null) {
			console.warn('Trying to get stat weights without a party!');
			return StatWeightsResult.create();
		} else {
			const tanks = this.raid
				.getTanks()
				.map(tank => tank.index)
				.includes(player.getRaidIndex())
				? [UnitReference.create({ type: UnitType.Player, index: 0 })]
				: [];
			// `toDatabase()` fills items, enchants and gems only, so without this the request carries
			// no consumables or spell effects. lib.wasm is built without the `with_db` tag, so a
			// worker that has not already handled a full sim request cannot resolve them and computes
			// the stat's sub-sims with no flask, elixir, food or potion.
			const playerProto = player.toProto(false, true);
			extendPlayerProtoWithMissingEffects(playerProto, this.db);

			const request = StatWeightsRequest.create({
				player: playerProto,
				raidBuffs: this.raid.getBuffs(),
				partyBuffs: player.getParty()!.getBuffs(),
				debuffs: this.raid.getDebuffs(),
				encounter: this.encounter.toProto(),
				simOptions: SimOptions.create({
					// Unset, the sim's fixed count, which Target ± mode keeps too. The EP dialog shows it as its own count's
					// placeholder. A target ignores it.
					iterations: options.iterations ?? this.getRunPrecision().iterations,
					randomSeed: BigInt(this.nextRngSeed()),
					debug: false,
				}),
				tanks: tanks,

				statsToWeigh: epStats,
				pseudoStatsToWeigh: epPseudoStats,
				epReferenceStat: epReferenceStat,
				// hps_reference_stat is optional, and Go reads an unset one as the EP reference. Sending the EP reference is the
				// same: it adds no lane of its own.
				hpsReferenceStat: options.hpsReferenceStat ?? epReferenceStat,
				target:
					options.targetEpCi === undefined
						? undefined
						: StatWeightsTarget.create({
								epCi: options.targetEpCi,
								maxIterationMultiplier: options.maxIterationMultiplier,
								metrics: options.targetMetrics,
							}),
			});

			const signals = this.signalManager.registerRunning(RequestTypes.StatWeights);
			try {
				let result: StatWeightsResult;
				// Only use worker based concurrency when running wasm.
				if (await this.shouldUseWasmConcurrency()) {
					result = await runConcurrentStatWeights(request, this.workerPool, onProgress, signals);
				} else {
					result = await this.workerPool.statWeightsAsync(request, onProgress, signals);
				}
				if (result.error) {
					if (result.error.type != ErrorOutcomeType.ErrorOutcomeError) return result;
					throw new SimError(result.error.message);
				}
				return result;
			} catch (error) {
				if (error instanceof SimError) throw error;
				if (signals.abort.isTriggered()) return StatWeightsResult.create({ error: abortedOutcome() });
				console.error(error);
				throw new Error('Something went wrong calculating your stat weights. Reload the page and try again.');
			} finally {
				this.signalManager.unregisterRunning(signals);
			}
		}
	}

	// One stat's sweep, as a stat sweep run. A run that fails or is aborted comes back with its error set and the lanes
	// that left before it.
	async statSweep(request: StatSweepRequest, onProgress: WorkerProgressCallback): Promise<StatSweepResult> {
		this.requireRunnableSetup();
		await this.waitForInit();

		const signals = this.signalManager.registerRunning(RequestTypes.StatSweep);
		try {
			return (await this.shouldUseWasmConcurrency())
				? await runConcurrentStatSweep(request, this.workerPool, onProgress, signals)
				: await this.workerPool.statSweepAsync(request, onProgress, signals);
		} catch (error) {
			if (error instanceof SimError) throw error;
			if (signals.abort.isTriggered()) return StatSweepResult.create({ error: abortedOutcome() });
			console.error(error);
			throw new Error('Something went wrong running the stat sweep. Reload the page and try again.');
		} finally {
			this.signalManager.unregisterRunning(signals);
		}
	}

	getUnitMetadata(ref: UnitReference | undefined, contextPlayer: Player<any> | null, defaultRef: UnitReference): UnitMetadata | undefined {
		if (!ref || ref.type == UnitType.Unknown) {
			return this.getUnitMetadata(defaultRef, contextPlayer, defaultRef);
		} else if (ref.type == UnitType.Player) {
			return this.raid.getPlayerFromUnitReference(ref)?.getMetadata();
		} else if (ref.type == UnitType.Target) {
			return this.encounter.targetsMetadata.asList()[ref.index];
		} else if (ref.type == UnitType.Pet) {
			const owner = this.raid.getPlayerFromUnitReference(ref.owner, contextPlayer);
			if (owner) {
				return owner.getPetMetadatas().asList()[ref.index];
			} else {
				return undefined;
			}
		} else if (ref.type == UnitType.Self) {
			return contextPlayer?.getMetadata();
		} else if (ref.type == UnitType.CurrentTarget) {
			return this.encounter.targetsMetadata.asList()[0];
		}
		return undefined;
	}

	getPhase(): number {
		return this.store.getState().sim.phase;
	}
	setPhase(newPhase: number) {
		if (newPhase != this.getPhase()) {
			this.set({ phase: newPhase });
		}
	}

	getFaction(): Faction {
		return this.store.getState().sim.faction;
	}
	setFaction(newFaction: Faction) {
		if (newFaction != this.getFaction() && !!newFaction) {
			this.set({ faction: newFaction });
		}
	}

	getFixedRngSeed(): number {
		return this.store.getState().sim.fixedRngSeed;
	}
	setFixedRngSeed(newFixedRngSeed: number) {
		if (newFixedRngSeed != this.getFixedRngSeed()) {
			this.set({ fixedRngSeed: newFixedRngSeed });
		}
	}

	static MAX_RNG_SEED = Math.pow(2, 32) - 1;
	private nextRngSeed(record = true): number {
		let rngSeed = 0;
		if (this.getFixedRngSeed()) {
			rngSeed = this.getFixedRngSeed();
		} else {
			rngSeed = Math.floor(Math.random() * Sim.MAX_RNG_SEED);
		}

		if (record) this.setLastUsedRngSeed(rngSeed);
		return rngSeed;
	}
	// Counts as a change on every call (like the old unconditional write), so
	// subscribers watch the version counter, not the value.
	private setLastUsedRngSeed(rngSeed: number) {
		this.store.setState(s => ({ sim: { ...s.sim, lastUsedRngSeed: rngSeed, lastUsedRngSeedVersion: s.sim.lastUsedRngSeedVersion + 1 } }));
	}
	getLastUsedRngSeed(): number {
		return this.store.getState().sim.lastUsedRngSeed;
	}

	getFilters(): DatabaseFilters {
		// Make a defensive copy
		return DatabaseFilters.clone(this.store.getState().sim.filters);
	}
	getMinConsumableLvl(type: ConsumableType): number {
		return this.store.getState().sim.filters.minConsumableLvl[type] ?? defaultMinConsumableLvl(type);
	}
	setFilters(newFilters: DatabaseFilters) {
		if (DatabaseFilters.equals(newFilters, this.store.getState().sim.filters)) {
			return;
		}

		// Make a defensive copy; replace-on-write, so subscribers can use
		// reference equality.
		const filters = DatabaseFilters.clone(newFilters);
		this.set({ filters });
	}

	private get ui(): UISlice {
		return this.store.getState().ui;
	}
	private setUi(patch: Partial<UISlice>) {
		patchSlice(this.store, 'ui', patch);
	}

	getShowDamageMetrics(): boolean {
		return this.ui.showDamageMetrics;
	}
	setShowDamageMetrics(newShowDamageMetrics: boolean) {
		if (newShowDamageMetrics != this.ui.showDamageMetrics) this.setUi({ showDamageMetrics: newShowDamageMetrics });
	}

	getShowThreatMetrics(): boolean {
		return this.ui.showThreatMetrics;
	}
	setShowThreatMetrics(newShowThreatMetrics: boolean) {
		if (newShowThreatMetrics != this.ui.showThreatMetrics) this.setUi({ showThreatMetrics: newShowThreatMetrics });
	}

	// Upstream ORs in "threat metrics on, and the player is a tank", with its own tank list. TBC's
	// is a plain field read, and `toProto` serializes whatever this returns — so the derived form
	// writes showHealingMetrics: true into all three tank specs' saved settings.
	getShowHealingMetrics(): boolean {
		return this.ui.showHealingMetrics;
	}
	setShowHealingMetrics(newShowHealingMetrics: boolean) {
		if (newShowHealingMetrics != this.ui.showHealingMetrics) this.setUi({ showHealingMetrics: newShowHealingMetrics });
	}

	getShowExperimental(): boolean {
		return this.ui.showExperimental;
	}
	setShowExperimental(newShowExperimental: boolean) {
		if (newShowExperimental != this.ui.showExperimental) this.setUi({ showExperimental: newShowExperimental });
	}

	getShowPowerTools(): boolean {
		return this.ui.showPowerTools;
	}
	setShowPowerTools(newShowPowerTools: boolean) {
		if (newShowPowerTools != this.ui.showPowerTools) {
			this.env.storage.setItem(SHOW_POWER_TOOLS_STORAGE_KEY, newShowPowerTools.toString());
			this.setUi({ showPowerTools: newShowPowerTools });
		}
	}

	getWasmConcurrency(): number {
		return this.ui.wasmConcurrency;
	}
	setWasmConcurrency(newWasmConcurrency: number) {
		if (newWasmConcurrency != this.ui.wasmConcurrency) {
			this.env.storage.setItem(WASM_CONCURRENCY_STORAGE_KEY, newWasmConcurrency.toString());
			this.setUi({ wasmConcurrency: newWasmConcurrency });
		}
	}

	getShowQuickSwap(): boolean {
		return !hasTouch() && this.ui.showQuickSwap;
	}
	setShowQuickSwap(newShowQuickSwap: boolean) {
		if (newShowQuickSwap != this.ui.showQuickSwap) this.setUi({ showQuickSwap: newShowQuickSwap });
	}

	getShowEPValues(): boolean {
		return this.ui.showEPValues;
	}
	setShowEPValues(newShowEPValues: boolean) {
		if (newShowEPValues != this.ui.showEPValues) this.setUi({ showEPValues: newShowEPValues });
	}

	getLanguage(): string {
		return this.ui.language;
	}
	setLanguage(newLanguage: string) {
		newLanguage = newLanguage || 'en';
		if (newLanguage != this.ui.language) this.setUi({ language: newLanguage });
	}

	getIterations(): number {
		return this.store.getState().sim.iterations;
	}
	setIterations(newIterations: number) {
		if (newIterations != this.getIterations()) {
			this.set({ iterations: newIterations });
		}
	}

	getPrecisionMode(): PrecisionMode {
		return this.store.getState().sim.precisionMode;
	}
	setPrecisionMode(newPrecisionMode: PrecisionMode) {
		if (newPrecisionMode != this.getPrecisionMode()) this.set({ precisionMode: newPrecisionMode });
	}

	getPrecisionTarget(): number {
		return this.store.getState().sim.target;
	}
	setPrecisionTarget(newTarget: number) {
		if (newTarget != this.getPrecisionTarget()) this.set({ target: newTarget });
	}

	getMaxIterationMultiplier(): number {
		return this.store.getState().sim.maxIterationMultiplier;
	}
	setMaxIterationMultiplier(newMaxIterationMultiplier: number) {
		if (newMaxIterationMultiplier != this.getMaxIterationMultiplier()) this.set({ maxIterationMultiplier: newMaxIterationMultiplier });
	}

	/**
	 * The precision a run takes. Its controls show only with power tools on. Without them a run takes the defaults, and
	 * the saved precision waits for power tools to come back. Those defaults hold a Max: a metric that is mostly 0 never
	 * reaches its target, and with no control in sight only Stop would end the run.
	 */
	getRunPrecision(): Pick<SimSettingsSlice, 'precisionMode' | 'iterations' | 'target' | 'maxIterationMultiplier'> {
		if (!this.getShowPowerTools()) {
			return {
				precisionMode: 'target',
				iterations: Sim.DEFAULT_ITERATIONS,
				target: ROUND_DEFAULT_TARGET_ERROR_PCT,
				maxIterationMultiplier: Sim.DEFAULT_MAX_WITHOUT_POWER_TOOLS,
			};
		}
		const { precisionMode, iterations, target, maxIterationMultiplier } = this.store.getState().sim;
		return { precisionMode, iterations, target, maxIterationMultiplier };
	}

	static readonly ALL_ARMOR_TYPES = (getEnumValues(ArmorType) as Array<ArmorType>).filter(v => v != 0);
	static readonly ALL_WEAPON_TYPES = (getEnumValues(WeaponType) as Array<WeaponType>).filter(v => v != 0);
	static readonly ALL_RANGED_WEAPON_TYPES = (getEnumValues(RangedWeaponType) as Array<RangedWeaponType>).filter(v => v != 0);
	// What the menu offers. TBC has one difficulty per raid, and the enum keeps the others for the filters saved with them.
	static readonly ALL_SOURCES = (getEnumValues(SourceFilterOption) as Array<SourceFilterOption>).filter(
		v =>
			![SourceFilterOption.SourceUnknown, SourceFilterOption.SourceRaidH, SourceFilterOption.SourceRaidRF, SourceFilterOption.SourceRaidFlex].includes(v),
	);
	static readonly ALL_RAIDS = (getEnumValues(RaidFilterOption) as Array<RaidFilterOption>).filter(v => v != 0);
	static readonly DEFAULT_ITERATIONS = 12500;
	// The fixed counts the precision popover offers as presets.
	static readonly ITERATION_PRESETS = [Sim.DEFAULT_ITERATIONS, 2 * Sim.DEFAULT_ITERATIONS];
	// In thousand iterations, as the Max field counts.
	static readonly DEFAULT_MAX_WITHOUT_POWER_TOOLS = 100;

	toProto(): SimSettingsProto {
		const filters = this.getFilters();
		if (filters.armorTypes.length == Sim.ALL_ARMOR_TYPES.length) {
			filters.armorTypes = [];
		}
		if (filters.weaponTypes.length == Sim.ALL_WEAPON_TYPES.length) {
			filters.weaponTypes = [];
		}
		if (filters.rangedWeaponTypes.length == Sim.ALL_RANGED_WEAPON_TYPES.length) {
			filters.rangedWeaponTypes = [];
		}
		if (filters.sources.length == Sim.ALL_SOURCES.length) {
			filters.sources = [];
		}

		return SimSettingsProto.create({
			iterations: this.getIterations(),
			precisionMode: precisionModeToProto(this.getPrecisionMode()),
			targetErrorPct: this.getPrecisionTarget(),
			maxIterationMultiplier: this.getMaxIterationMultiplier(),
			phase: this.getPhase(),
			fixedRngSeed: BigInt(this.getFixedRngSeed()),
			showDamageMetrics: this.getShowDamageMetrics(),
			showThreatMetrics: this.getShowThreatMetrics(),
			showHealingMetrics: this.getShowHealingMetrics(),
			showExperimental: this.getShowExperimental(),
			showQuickSwap: this.getShowQuickSwap(),
			showEpValues: this.getShowEPValues(),
			language: this.getLanguage(),
			faction: this.getFaction(),
			filters: filters,
		});
	}

	fromProto(proto: SimSettingsProto) {
		batch(() => {
			this.setIterations(proto.iterations || Sim.DEFAULT_ITERATIONS);
			// Settings saved with no mode run Target ± unless they hold an iteration count of their own: not 0 or a preset.
			const ownCount = ![0, ...Sim.ITERATION_PRESETS].includes(proto.iterations);
			this.setPrecisionMode(precisionModeFromProto(proto.precisionMode, ownCount ? 'iterations' : 'target'));
			// Proto3 cannot tell an unset field from 0, so a target of 0 or less reads as the default. A Max of 0 is no cap.
			this.setPrecisionTarget(proto.targetErrorPct > 0 ? proto.targetErrorPct : ROUND_DEFAULT_TARGET_ERROR_PCT);
			this.setMaxIterationMultiplier(proto.maxIterationMultiplier);
			this.setPhase(proto.phase || CURRENT_PHASE);
			this.setFixedRngSeed(Number(proto.fixedRngSeed));
			this.setShowDamageMetrics(proto.showDamageMetrics);
			this.setShowThreatMetrics(proto.showThreatMetrics);
			this.setShowHealingMetrics(proto.showHealingMetrics);
			this.setShowExperimental(proto.showExperimental);
			this.setShowQuickSwap(proto.showQuickSwap);
			this.setShowEPValues(proto.showEpValues);
			this.setLanguage(proto.language);
			this.setFaction(proto.faction || Faction.Alliance);

			const filters = proto.filters || this.defaultFilters();
			if (filters.armorTypes.length == 0) {
				if (this.type == SimType.SimTypeIndividual) {
					// TBC has no armor specialization, so a class can wear every armor type it
					// is proficient in -- a druid leather and cloth, a shaman mail down to cloth.
					filters.armorTypes = this.raid.getActivePlayers()[0].getPlayerClass().armorTypes.slice();
				} else {
					filters.armorTypes = Sim.ALL_ARMOR_TYPES.slice();
				}
			}
			if (filters.weaponTypes.length == 0) {
				filters.weaponTypes = Sim.ALL_WEAPON_TYPES.slice();
			}
			if (filters.rangedWeaponTypes.length == 0) {
				filters.rangedWeaponTypes = Sim.ALL_RANGED_WEAPON_TYPES.slice();
			}
			filters.sources = filters.sources.filter(source => Sim.ALL_SOURCES.includes(source));
			if (filters.sources.length == 0) {
				filters.sources = Sim.ALL_SOURCES.slice();
			}
			// A list saved before hiddenRaidZoneIds names the ticked raids, so the raids it leaves out stay hidden.
			if (filters.raids.length) filters.hiddenRaidZoneIds = hiddenRaidZoneIdsOf(filters.raids);
			filters.raids = [];
			// A side saved before factionFilter follows the race where it is the race's own. The other side's items stay listed.
			if (filters.factionRestriction != UIItem_FactionRestriction.UNSPECIFIED) {
				const saved = filters.factionRestriction == UIItem_FactionRestriction.HORDE_ONLY ? Faction.Horde : Faction.Alliance;
				const ownSide = this.raid.getActivePlayers()[0]?.getFaction() == saved;
				filters.factionFilter = ownSide ? FactionFilter.FactionFilterRace : FactionFilter.FactionFilterAny;
				filters.factionRestriction = UIItem_FactionRestriction.UNSPECIFIED;
			}
			this.setFilters(filters);
		});
	}

	applyDefaults(isTankSim: boolean, isHealingSim: boolean) {
		this.fromProto(
			SimSettingsProto.create({
				iterations: 12500,
				phase: CURRENT_PHASE,
				faction: Faction.Alliance,
				showDamageMetrics: !isHealingSim,
				showThreatMetrics: isTankSim,
				showHealingMetrics: isHealingSim,
				showQuickSwap: true,
				language: this.getLanguage(), // Don't change language.
				filters: this.defaultFilters(),
				showEpValues: false,
				useSoftCapBreakpoints: true,
			}),
		);
	}

	defaultFilters(): DatabaseFilters {
		const {
			favoriteItems = [],
			favoriteGems = [],
			favoriteRandomSuffixes = [],
			favoriteReforges = [],
			favoriteEnchants = [],
			statFilters,
		} = this.getFilters();
		return DatabaseFilters.create({
			oneHandedWeapons: true,
			twoHandedWeapons: true,
			favoriteItems,
			favoriteGems,
			favoriteEnchants,
			favoriteRandomSuffixes,
			favoriteReforges,
			statFilters,
		});
	}
}

export class SimError extends Error {
	readonly errorStr: string;

	constructor(errorStr: string) {
		super(errorStr);
		this.errorStr = errorStr;
	}
}
