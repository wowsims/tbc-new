import { SidebarRegistry } from '@app/sidebar_registry';
import { initBulk } from '@features/bulk/model/init';
import { watchTargetDummies } from '@features/encounter/model/target_dummies';
import { createLink } from '@features/import-export';
import { ReforgeSidebarGroup } from '@features/reforge/components/ReforgePanel';
import { createReforgeOptimizer, type ReforgeOptimizerModel, type ReforgeOptimizerOptions } from '@features/reforge/model/reforge_optimizer';
import { ResultsPanelStore } from '@features/results/components/SimResultsPanel';
import { defaultSimWarnings } from '@features/results/model/default_warnings';
import { ResultChannel } from '@features/results/model/result_channel';
import { SimResultsManager } from '@features/results/model/results_manager';
import type { ResultsPanelHandle } from '@features/results/model/results_panel_handle';
import { WarningsRegistry } from '@features/results/model/warnings';
import { applyEmptyAplRotation, applyIndividualDefaults } from '@features/settings/model/apply_defaults';
import * as OtherInputs from '@features/settings/model/other_inputs';
import { StatSweepAction } from '@features/stat-sweep/components/StatSweepAction';
import { type ErrorOutcome, ErrorOutcomeType } from '@generated/proto/api';
import { Spec, Stat } from '@generated/proto/common';
import { IndividualSimSettings } from '@generated/proto/ui';
import i18n from '@i18n/config';
import { LaunchStatus } from '@sim/constants/other';
import { SimSettingCategories } from '@sim/constants/sim_settings';
import { Player } from '@sim/player/player';
import { Gear } from '@sim/proto/gear';
import { SimResult } from '@sim/proto/sim_result';
import { StatSweepSettings } from '@sim/settings/stat_sweep_settings';
import { StatWeightActionSettings } from '@sim/settings/stat_weight_settings';
import { RunSimOptions, Sim, SimError } from '@sim/sim';
import type { IndividualSimHost, SimWarning } from '@sim/sim_host';
import { RequestTypes } from '@sim/sim_signal_manager';
import type { SpecDefinition } from '@sim/spec_config';
import { IndividualSimUIConfig, itemSwapEnabledSpecs } from '@sim/spec_config';
import { LinkImportPrompt } from '@sim/state/link_import_prompt';
import { loadIndividualSettings, SETTINGS_STORAGE_SUFFIX, SHARED_SAVED_ENCOUNTER_STORAGE_KEY } from '@sim/state/persistence';
import { applyIndividualSimSettings, IndividualSimSerializationContext, individualSimSettingsToProto } from '@sim/state/serialization';
import { SimRunKind } from '@sim/state/sim_store';
import {
	SAVED_EP_WEIGHTS_STORAGE_KEY,
	SAVED_GEAR_STORAGE_KEY,
	SAVED_ROTATION_STORAGE_KEY,
	SAVED_SETTINGS_STORAGE_KEY,
	SAVED_TALENTS_STORAGE_KEY,
	specStorageKey,
	STAT_SWEEP_SETTINGS_STORAGE_KEY,
	STAT_WEIGHT_SETTINGS_STORAGE_KEY,
} from '@sim/state/storage_keys';
import { subscribeAll, subscribeReforgeChange, subscribeSimChange } from '@sim/state/subscriptions';
import { getEnumValues } from '@sim/utils/collections';
import { isDevMode } from '@sim/utils/env';
import { WorkerProgressCallback } from '@sim/workers/worker_pool';
import { toastManager } from '@ui-kit/Toast';
import { createElement } from 'react';

import { reportSimCrash } from './crash_report';
import { CrashReportOpener } from './crash_report_opener';
import { updateIndividualProtoVersion } from './proto_version';
import { PRESET_FILTER_STORAGE_KEY } from './storage_keys';
import type { ShellDom } from './types/shell_dom';

export type {
	CustomSection,
	DerivedSetting,
	IndividualSimUIConfig,
	InputConfig,
	InputSection,
	OtherDefaults,
	Settings,
	SpecBehaviors,
	SpecDefinition,
} from '@sim/spec_config';
export { defineSpec, itemSwapEnabledSpecs, registerSpecConfig } from '@sim/spec_config';
export { PRESET_FILTER_STORAGE_KEY } from './storage_keys';

const ALL_SETTING_CATEGORIES = getEnumValues<SimSettingCategories>(SimSettingCategories);

// The individual sim's host: the registries, openers and cross-cutting actions the React tree
// reaches through `useSimHost()`. `SimShell` owns every element handed to the constructor.
export class SimHostObject<SpecType extends Spec> implements IndividualSimHost<SpecType> {
	readonly sim: Sim;
	readonly disabled: boolean;
	readonly simDisabled: boolean;
	readonly rootElem: HTMLElement;

	readonly resultsPanel = new ResultsPanelStore();
	readonly warnings = new WarningsRegistry();

	readonly sidebar = new SidebarRegistry();

	readonly player: Player<SpecType>;
	readonly individualConfig: IndividualSimUIConfig<SpecType>;
	readonly statWeightActionSettings: StatWeightActionSettings;
	readonly statSweepSettings: StatSweepSettings;

	readonly raidSimResultsManager: SimResultsManager;
	readonly crashReport = new CrashReportOpener();
	readonly linkImport = new LinkImportPrompt();
	readonly resultChannel = new ResultChannel();

	private serializationContext(): IndividualSimSerializationContext {
		return {
			player: this.player,
			sim: this.sim,
			reforgeSettings: this.reforger?.settings,
			defaultEpWeights: this.individualConfig.defaults.epWeights,
		};
	}

	reforger: ReforgeOptimizerModel | null = null;
	// The view's own inputs, resolved here because `config.reforge` may be a function and must run once.
	reforgeOptions: ReforgeOptimizerOptions | null = null;

	constructor(dom: ShellDom, player: Player<SpecType>, config: SpecDefinition<SpecType>) {
		this.rootElem = dom.root;
		this.sim = player.sim;
		const launchStatus = player.getPlayerSpec().launch.status;
		this.disabled = !isDevMode() && launchStatus === LaunchStatus.Unlaunched;
		this.simDisabled = this.disabled || launchStatus === LaunchStatus.GearPlanner;

		this.sim.crashEmitter.on((error: SimError) => this.handleCrash(error));

		this.player = player;
		this.individualConfig = this.applyDefaultConfigOptions(config);
		this.raidSimResultsManager = new SimResultsManager(this.sim);
		this.statWeightActionSettings = new StatWeightActionSettings(this.player, this.getStorageKey(STAT_WEIGHT_SETTINGS_STORAGE_KEY));
		this.statSweepSettings = new StatSweepSettings(this.player, this.getStorageKey(STAT_SWEEP_SETTINGS_STORAGE_KEY));

		if ((config.itemSwapSlots || []).length > 0 && !itemSwapEnabledSpecs.includes(player.getSpec())) {
			itemSwapEnabledSpecs.push(player.getSpec());
		}

		defaultSimWarnings(this.player).forEach(warning => this.addWarning(warning));
		(config.warnings || []).forEach(warning => this.addWarning(warning(this)));

		// This needs to go before all the UI components so that gear loading is the
		// first callback invoked from waitForInit().
		this.sim.waitForInit().then(() => {
			this.loadSettings();

			// Gear planners never simulate, so the healing-sim disclaimer does not apply to them.
			if (this.player.getPlayerSpec().isHealingSpec && !isDevMode() && !this.simDisabled) {
				alert(i18n.t('sim.healing_sim_disclaimer'));
			}
		});

		this.sim.simResultEmitter.on(simResult => {
			// The result before the stage: `showResult` notifies through `flushSync`, so flipping the stage
			// first would commit the result zone while it was still empty.
			this.raidSimResultsManager.setSimResult(simResult);
			this.resultsViewer.showResult();
		});

		this.sim.waitForInit().then(() => {
			this.sim.encounter.repairTargetInputs();
			watchTargetDummies(this.player, this.sim);
		});

		initBulk(this);

		// Declarative behaviour slots. These run last, after every model the React tree
		// reads exists, but still synchronously, so `loadSettings()` (queued
		// on waitForInit above) already sees `this.reforger`. Order is observable:
		// a `features` slot's sidebar button lands above the reforge button.
		for (const feature of config.features || []) {
			feature(this);
		}
		if (config.reforge) {
			this.reforgeOptions = typeof config.reforge === 'function' ? config.reforge(this) : config.reforge;
			this.reforger = createReforgeOptimizer(this.sim, this.player, {
				...this.reforgeOptions,
				defaults: this.individualConfig.defaults,
				// Omitting this leaves the solver un-weighted, and the gem-optimizer/ep-stats probe
				// is the only thing that notices.
				epStats: this.individualConfig.epStats,
			});
			this.sidebar.add({
				id: 'suggest-reforges',
				render: () => createElement(ReforgeSidebarGroup, { model: this.reforger!, options: this.reforgeOptions ?? undefined }),
			});
		}
		this.sidebar.add({ id: 'stat-sweep', powerTool: true, render: () => createElement(StatSweepAction, { settings: this.statSweepSettings }) });
		for (const derived of config.derivedSettings || []) {
			derived.apply(this.player, this.sim);
			derived.subscribe(this.player, this.sim)(() => derived.apply(this.player, this.sim));
		}
	}

	get resultsViewer(): ResultsPanelHandle {
		return this.resultsPanel;
	}

	// `config` and `individualConfig` are the same object; `SimHost` only narrows what features see of it.
	get config(): IndividualSimUIConfig<SpecType> {
		return this.individualConfig;
	}

	addWarning(warning: SimWarning) {
		this.warnings.add(warning);
	}

	getSettingsStorageKey(): string {
		return this.getStorageKey(SETTINGS_STORAGE_SUFFIX);
	}

	getSavedEncounterStorageKey(): string {
		// By skipping the call to this.getStorageKey(), saved encounters will be
		// shared across all sims.
		return SHARED_SAVED_ENCOUNTER_STORAGE_KEY;
	}

	private notifyIfCancelled(result: SimResult | ErrorOutcome) {
		if (result instanceof SimResult || result.type != ErrorOutcomeType.ErrorOutcomeAborted) return;
		toastManager.add({
			variant: 'info',
			body: i18n.t('sim.notifications.sim_cancelled'),
		});
		// A stopped run leaves the last result and its reference in place, so the panel shows them again.
		if (this.raidSimResultsManager.getData().current) this.resultsViewer.showResult();
		else this.resultsViewer.hideAll();
	}

	async runIndividualSim(onProgress: WorkerProgressCallback, options: RunSimOptions = {}) {
		this.resultsViewer.setPending();
		try {
			const result = await this.sim.runs.start(SimRunKind.IndividualSim, () => this.sim.runSim({ ...options, precision: true, onProgress, raw: false }));
			this.notifyIfCancelled(result);
			return result;
		} catch (e) {
			this.resultsViewer.hideAll();
			this.handleCrash(e);
		}
	}

	async runGearSim(gear: Gear, onProgress: WorkerProgressCallback, options: RunSimOptions = {}) {
		try {
			await this.sim.signalManager.abortType(RequestTypes.IndividualSim);
			return this.sim.runSim({ ...options, gear, onProgress, raw: true });
		} catch (e) {
			this.handleCrash(e);
		}
	}

	async runSingleIteration(options: RunSimOptions = {}) {
		this.resultsViewer.setPending();
		try {
			const result = await this.sim.runs.start(SimRunKind.IndividualSim, () =>
				this.sim.runSim({ debug: true, singleIteration: true, ...options, raw: false }),
			);
			this.notifyIfCancelled(result);
			return result;
		} catch (e) {
			this.resultsViewer.hideAll();
			this.handleCrash(e);
		}
	}

	async handleCrash(error: any): Promise<void> {
		return reportSimCrash(error, {
			crashReport: this.crashReport,
			toLink: () => this.toLink(),
			getLastUsedRngSeed: () => this.sim.getLastUsedRngSeed(),
		});
	}

	applyDefaultConfigOptions(config: IndividualSimUIConfig<SpecType>): IndividualSimUIConfig<SpecType> {
		const epStats = [...config.epStats, ...config.includeBuffDebuffInputs];
		const hasAttackPowerScaling = epStats.includes(Stat.StatAttackPower);
		const hasSpellDamageScaling = epStats.includes(Stat.StatSpellDamage);

		config.otherInputs.inputs = [
			...(hasAttackPowerScaling ? [OtherInputs.ExposeWeaknessHunterAgility, OtherInputs.ExposeWeaknessUptime] : []),
			...(hasSpellDamageScaling ? [OtherInputs.ShadowPriestDPS] : []),
			// Every page with an Input Delay or a Channel Clip Delay also takes its slowest one, which makes it a range.
			...config.otherInputs.inputs.flatMap(input =>
				input === OtherInputs.InputDelay
					? [input, OtherInputs.InputDelayMax]
					: input === OtherInputs.ChannelClipDelay
						? [input, OtherInputs.ChannelClipDelayMax]
						: [input],
			),
		];

		return config;
	}

	private loadSettings() {
		// Autosave sources: the sim aggregate (settings + raid + encounter, no
		// server-derived state) plus the reforge settings.
		const autosaveSubscribe = this.reforger
			? subscribeAll([subscribeSimChange(this.sim), subscribeReforgeChange(this.reforger.settings)])
			: subscribeSimChange(this.sim);
		loadIndividualSettings(this, {
			storageKey: this.getSettingsStorageKey(),
			player: this.player,
			autosaveSubscribe,
			statWeightSettings: this.statWeightActionSettings,
			statSweepSettings: this.statSweepSettings,
			linkImport: this.linkImport,
		});
	}

	applyEmptyAplRotation() {
		applyEmptyAplRotation(this.player);
	}

	static updateProtoVersion(settingsProto: IndividualSimSettings) {
		updateIndividualProtoVersion(settingsProto);
	}

	applyDefaults() {
		applyIndividualDefaults(this);
	}

	toProto(exportCategories?: Array<SimSettingCategories>): IndividualSimSettings {
		return individualSimSettingsToProto(this.serializationContext(), exportCategories);
	}

	toLink(): Promise<string> {
		return createLink(this);
	}

	fromProto(settings: IndividualSimSettings, includeCategories?: Array<SimSettingCategories>) {
		// Before `applyIndividualSimSettings`, which runs the shared migrations and then stamps the
		// proto as current — after which the TBC-only converter would never see an old payload.
		SimHostObject.updateProtoVersion(settings);
		// A gear planner hides the encounter settings, so the default target applied by `applyDefaults`
		// stays whatever the saved settings or the link carried: stats and the gem optimizer always
		// have a full environment to build, without a second ComputeStats to put it back.
		const categories = this.simDisabled
			? (includeCategories?.length ? includeCategories : ALL_SETTING_CATEGORIES).filter(category => category !== SimSettingCategories.Encounter)
			: includeCategories;
		// A gear planner's import of the encounter alone loads nothing, where the empty list it leaves would read as every
		// category.
		if (includeCategories?.length && !categories?.length) return;
		applyIndividualSimSettings(this.serializationContext(), settings, categories);
	}

	getSavedGearStorageKey(): string {
		return this.getStorageKey(SAVED_GEAR_STORAGE_KEY);
	}

	getSavedEPWeightsStorageKey(): string {
		return this.getStorageKey(SAVED_EP_WEIGHTS_STORAGE_KEY);
	}

	getSavedRotationStorageKey(): string {
		return this.getStorageKey(SAVED_ROTATION_STORAGE_KEY);
	}

	getSavedSettingsStorageKey(): string {
		return this.getStorageKey(SAVED_SETTINGS_STORAGE_KEY);
	}

	getSavedTalentsStorageKey(): string {
		return this.getStorageKey(SAVED_TALENTS_STORAGE_KEY);
	}

	getPresetFilterStorageKey(): string {
		return this.getStorageKey(PRESET_FILTER_STORAGE_KEY);
	}

	getStorageKey(keyPart: string): string {
		return specStorageKey(this.player.getPlayerSpec(), keyPart);
	}
}
