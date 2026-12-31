// The bulk tab's store slice and its persisted settings blob, so the UI neither writes the
// store directly nor owns a localStorage key. Everything is derived from the player: the slice
// is `bulk[player.storeKey]` and the key is the player's spec prefix.
import type { SettingsGroup } from '@features/settings/model/settings_groups';
import { BulkSettings as BulkSettingsProto, PrecisionMetric } from '@generated/proto/api';
import { Faction, ItemSlot } from '@generated/proto/common';
import {
	type BulkBuildBundle,
	BulkBuildBundles,
	BulkDropsSettings,
	BulkEnchantPresets,
	BulkEnchantPresetSelection,
	BulkEncounterRef,
	BulkEncounterSelection,
	BulkRankingMetrics,
	type BulkSettingsRef,
	BulkTopResults,
} from '@generated/proto/ui';
import type { IMessageType } from '@protobuf-ts/runtime';

import { BulkSimItemSlot } from '../bulk/constants_auto_gen';
import type { Player } from '../player/player';
import { BULK_DROPS_ITEM_ORDERS, BULK_DROPS_ORDERS, BULK_DROPS_VIEWS, BULK_MODES, type BulkMode, BulkSlice, patchKeyed, seedKeyed } from '../state/sim_store';
import { specStorageKey } from '../state/storage_keys';
import { BULK_SIM_DEFAULT_TOP_RESULTS } from '../wasm/bulk_sim/constants_auto_gen';
import { ROUND_DEFAULT_TARGET_ERROR_PCT } from '../wasm/rounds_constants_auto_gen';

export const BULK_SETTINGS_STORAGE_KEY = 'bulk-settings.v2';
const LEGACY_BULK_SETTINGS_STORAGE_KEY = 'bulk-settings.v1';
const BULK_TOP_RESULTS_STORAGE_KEY = 'bulk-top-results.v1';
const BULK_BUILD_BUNDLES_STORAGE_KEY = 'bulk-build-bundles.v2';
const LEGACY_BULK_BUILD_BUNDLES_STORAGE_KEY = 'bulk-build-bundles.v1';
const BULK_ENCOUNTERS_STORAGE_KEY = 'bulk-encounters.v1';
const BULK_MODE_STORAGE_KEY = 'bulk-mode.v1';
const BULK_ENCHANT_PRESETS_STORAGE_KEY = 'bulk-enchant-presets.v1';
const BULK_BUILD_ENCHANT_PRESETS_STORAGE_KEY = 'bulk-build-enchant-presets.v1';
const BULK_DROPS_STORAGE_KEY = 'bulk-drops.v1';
const BULK_RANKING_METRICS_STORAGE_KEY = 'bulk-ranking-metrics.v1';

const initialBulkSlice = (): BulkSlice => ({
	items: [],
	pickerGroups: new Map(),
	statConstraints: [],
	frozenItems: new Map([
		[BulkSimItemSlot.ItemSlotFinger, null],
		[BulkSimItemSlot.ItemSlotTrinket, null],
	]),
	frozenWeaponSlot: undefined,
	weaponTypeFilters: new Map([
		[ItemSlot.ItemSlotMainHand, []],
		[ItemSlot.ItemSlotOffHand, []],
	]),
	enchantPresets: [],
	buildEnchantPresets: [],
	bundles: [],
	currentBundleChecked: true,
	// The current encounter's ref, so it is checked until unticked.
	encounters: [BulkEncounterRef.create()],
	dropsSources: [],
	dropsExcluded: [],
	dropsView: 'sources',
	dropsOrder: 'recommended',
	dropsItemOrder: 'slot',
	dropsHideDowngrades: false,
	dropsFilters: null,
	dropsCombinedGain: false,
	dropsTarget: ROUND_DEFAULT_TARGET_ERROR_PCT,
	dropsMetric: PrecisionMetric.PrecisionMetricDps,
	mode: 'drops',
	gearTopResults: BULK_SIM_DEFAULT_TOP_RESULTS,
	buildsTopResults: 0,
	gearMetric: PrecisionMetric.PrecisionMetricDps,
	buildsMetric: PrecisionMetric.PrecisionMetricDps,
	combinations: 0,
	combinationsError: null,
	combinationsPending: false,
	dropsCached: 0,
	isRunning: false,
	gearResults: null,
	dropsResults: null,
	buildsResults: null,
	runGear: null,
	dropsRunSources: [],
	dropsRunSelected: [],
	dropsRunKey: null,
	dropsCurrentKey: null,
	dropsRunFaction: Faction.Unknown,
	dropsCombined: null,
	v: { settings: 0, items: 0 },
});

// Seeds the slice before any subscriber exists (emit-less).
export const seedBulkSettings = (player: Player<any>) => seedKeyed(player.sim.store, 'bulk', player.storeKey, initialBulkSlice());

export const bulkState = (player: Player<any>): BulkSlice => player.sim.store.getState().bulk[player.storeKey];

// A bump with an empty patch is a bare emit; a patch with no bumps is a silent field write.
export const patchBulkState = (player: Player<any>, patch: Partial<Omit<BulkSlice, 'v'>>, bumps: ReadonlyArray<keyof BulkSlice['v']> = []) =>
	patchKeyed(player.sim.store, 'bulk', player.storeKey, patch, bumps);

const readStored = (player: Player<any>, key: string): string | null => player.sim.env.storage.getItem(specStorageKey(player.getPlayerSpec(), key));

// Over the quota the previously stored value stays, rather than the key being dropped with it. False when storage
// refused the write.
const writeStored = (player: Player<any>, key: string, value: string): boolean => {
	try {
		player.sim.env.storage.setItem(specStorageKey(player.getPlayerSpec(), key), value);
		return true;
	} catch {
		return false;
	}
};

// Null when nothing or a value outside `choices` is stored.
const loadStoredChoice = <T extends string>(player: Player<any>, key: string, choices: readonly T[]): T | null => {
	const stored = readStored(player, key);
	return choices.find(choice => choice === stored) ?? null;
};

// Null when nothing is stored. A blob that does not parse loads as empty defaults, or as null with `nullWhenUnparseable`.
const loadStoredProto = <T extends object>(player: Player<any>, key: string, type: IMessageType<T>, nullWhenUnparseable = false): T | null => {
	const stored = readStored(player, key);
	if (stored == null) return null;
	try {
		return type.fromJsonString(stored, { ignoreUnknownFields: true });
	} catch {
		return nullWhenUnparseable ? null : type.create();
	}
};

const storeProto = <T extends object>(player: Player<any>, key: string, type: IMessageType<T>, value: T) =>
	writeStored(player, key, type.toJsonString(value, { enumAsInteger: true }));

// Drops the v1 key on the way.
export const loadStoredBulkSettings = (player: Player<any>): BulkSettingsProto | null => {
	player.sim.env.storage.removeItem(specStorageKey(player.getPlayerSpec(), LEGACY_BULK_SETTINGS_STORAGE_KEY));
	return loadStoredProto(player, BULK_SETTINGS_STORAGE_KEY, BulkSettingsProto);
};

// If a batch's item list outgrows the storage quota, the key is removed, so no
// half-written blob stays.
export const storeBulkSettings = (player: Player<any>, settings: BulkSettingsProto) => {
	const { storage } = player.sim.env;
	const key = specStorageKey(player.getPlayerSpec(), BULK_SETTINGS_STORAGE_KEY);
	try {
		storage.setItem(key, BulkSettingsProto.toJsonString(settings, { enumAsInteger: true }));
	} catch (e) {
		if (e instanceof DOMException && e.name === 'QuotaExceededError') {
			storage.removeItem(key);
		}
	}
};

export const loadStoredEnchantPresets = (player: Player<any>): BulkEnchantPresets | null =>
	loadStoredProto(player, BULK_ENCHANT_PRESETS_STORAGE_KEY, BulkEnchantPresets);

export const storeEnchantPresets = (player: Player<any>, presets: BulkEnchantPresets) =>
	storeProto(player, BULK_ENCHANT_PRESETS_STORAGE_KEY, BulkEnchantPresets, presets);

export const loadStoredBulkBuildEnchantPresets = (player: Player<any>): BulkEnchantPresetSelection | null =>
	loadStoredProto(player, BULK_BUILD_ENCHANT_PRESETS_STORAGE_KEY, BulkEnchantPresetSelection);

export const storeBulkBuildEnchantPresets = (player: Player<any>, selection: BulkEnchantPresetSelection) =>
	storeProto(player, BULK_BUILD_ENCHANT_PRESETS_STORAGE_KEY, BulkEnchantPresetSelection, selection);

export const loadStoredBulkBundles = (player: Player<any>): BulkBuildBundles | null =>
	loadStoredProto(player, BULK_BUILD_BUNDLES_STORAGE_KEY, BulkBuildBundles);

export const storeBulkBundles = (player: Player<any>, value: BulkBuildBundles) => storeProto(player, BULK_BUILD_BUNDLES_STORAGE_KEY, BulkBuildBundles, value);

type HoldsSettingsRef = (group: SettingsGroup, ref: BulkSettingsRef) => boolean;

// A pick no group holds goes to Character, so the bundle shows one missing part and does not run on other settings.
const splitBundleSettings = ({ settings: ref, ...bundle }: BulkBuildBundle, holds: HoldsSettingsRef): BulkBuildBundle => {
	if (!ref?.name) return bundle;
	const consumables = holds('consumables', ref) ? ref : undefined;
	const buffs = holds('buffs', ref) ? ref : undefined;
	const character = holds('character', ref) || !(consumables || buffs) ? ref : undefined;
	return { ...bundle, character, consumables, buffs };
};

// Stores the v1 bundles under the current key, each whole-settings pick split over the groups that hold it, and leaves
// the v1 key as stored. False when storage refused the write.
export const convertStoredBulkBundles = (player: Player<any>, holds: HoldsSettingsRef): boolean => {
	const stored = loadStoredProto(player, LEGACY_BULK_BUILD_BUNDLES_STORAGE_KEY, BulkBuildBundles, true);
	if (stored == null) return true;
	return storeBulkBundles(player, { ...stored, bundles: stored.bundles.map(bundle => splitBundleSettings(bundle, holds)) });
};

export const loadStoredBulkEncounters = (player: Player<any>): BulkEncounterSelection | null =>
	loadStoredProto(player, BULK_ENCOUNTERS_STORAGE_KEY, BulkEncounterSelection);

export const storeBulkEncounters = (player: Player<any>, value: BulkEncounterSelection) =>
	storeProto(player, BULK_ENCOUNTERS_STORAGE_KEY, BulkEncounterSelection, value);

// Null when nothing is stored and when the blob does not parse: an empty message would read as All for both modes. A
// negative value loads as its mode's default.
export const loadStoredBulkTopResults = (player: Player<any>): BulkTopResults | null => {
	const stored = loadStoredProto(player, BULK_TOP_RESULTS_STORAGE_KEY, BulkTopResults, true);
	if (stored == null) return null;
	const { gear, builds } = stored;
	return BulkTopResults.create({ gear: gear < 0 ? BULK_SIM_DEFAULT_TOP_RESULTS : gear, builds: builds < 0 ? 0 : builds });
};

export const storeBulkTopResults = (player: Player<any>, value: BulkTopResults) => storeProto(player, BULK_TOP_RESULTS_STORAGE_KEY, BulkTopResults, value);

// Null when nothing is stored and when the blob does not parse.
export const loadStoredBulkRankingMetrics = (player: Player<any>): BulkRankingMetrics | null =>
	loadStoredProto(player, BULK_RANKING_METRICS_STORAGE_KEY, BulkRankingMetrics, true);

export const storeBulkRankingMetrics = (player: Player<any>, value: BulkRankingMetrics) =>
	storeProto(player, BULK_RANKING_METRICS_STORAGE_KEY, BulkRankingMetrics, value);

export const loadStoredBulkMode = (player: Player<any>): BulkMode | null => loadStoredChoice(player, BULK_MODE_STORAGE_KEY, BULK_MODES);

export const storeBulkMode = (player: Player<any>, mode: BulkMode) => writeStored(player, BULK_MODE_STORAGE_KEY, mode);

export type BulkDropsStored = Pick<
	BulkSlice,
	| 'dropsSources'
	| 'dropsExcluded'
	| 'dropsView'
	| 'dropsOrder'
	| 'dropsItemOrder'
	| 'dropsHideDowngrades'
	| 'dropsFilters'
	| 'dropsCombinedGain'
	| 'dropsTarget'
	| 'dropsMetric'
>;

// Null when nothing is stored and when the blob does not parse. An empty or unknown view or order and a target of 0 or
// below are left out, so the slice keeps its default.
export const loadStoredBulkDropsSettings = (player: Player<any>): Partial<BulkDropsStored> | null => {
	const stored = loadStoredProto(player, BULK_DROPS_STORAGE_KEY, BulkDropsSettings, true);
	if (stored == null) return null;
	const { sources, excluded, view, order, itemOrder, hideDowngrades, filters, combinedGain, target, metric } = stored;
	const dropsView = BULK_DROPS_VIEWS.find(choice => choice === view);
	const dropsOrder = BULK_DROPS_ORDERS.find(choice => choice === order);
	const dropsItemOrder = BULK_DROPS_ITEM_ORDERS.find(choice => choice === itemOrder);
	return {
		dropsSources: sources,
		dropsExcluded: excluded,
		...(dropsView ? { dropsView } : {}),
		...(dropsOrder ? { dropsOrder } : {}),
		...(dropsItemOrder ? { dropsItemOrder } : {}),
		dropsHideDowngrades: hideDowngrades,
		dropsFilters: filters ?? null,
		dropsCombinedGain: combinedGain,
		...(target > 0 ? { dropsTarget: target } : {}),
		dropsMetric: metric,
	};
};

export const storeBulkDropsSettings = (player: Player<any>, slice: BulkDropsStored) =>
	storeProto(
		player,
		BULK_DROPS_STORAGE_KEY,
		BulkDropsSettings,
		BulkDropsSettings.create({
			sources: [...slice.dropsSources],
			excluded: [...slice.dropsExcluded],
			view: slice.dropsView,
			order: slice.dropsOrder,
			itemOrder: slice.dropsItemOrder,
			hideDowngrades: slice.dropsHideDowngrades,
			filters: slice.dropsFilters ?? undefined,
			combinedGain: slice.dropsCombinedGain,
			// 0 loads as the default, so a target left at the default follows a change to it.
			target: slice.dropsTarget === ROUND_DEFAULT_TARGET_ERROR_PCT ? 0 : slice.dropsTarget,
			metric: slice.dropsMetric,
		}),
	);
