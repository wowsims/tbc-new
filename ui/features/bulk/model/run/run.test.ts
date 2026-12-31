import { saveEnchantPreset, setEnchantPresetChecked } from '@features/enchant-presets/model/enchant_presets';
import { savedGroupStorageKey } from '@features/settings/model/settings_groups';
import {
	BulkEnchantSlotOptions,
	BulkMetricResult,
	BulkRankingStep,
	BulkSettings,
	BulkSimRequest,
	BulkStatConstraint,
	PrecisionMetric,
	ProgressMetrics,
	RaidSimRequest,
	ReforgeSettings,
} from '@generated/proto/api';
import { APLListItem, APLRotation, APLRotation_Type as APLRotationType } from '@generated/proto/apl';
import {
	ArmorType,
	Encounter,
	type EquipmentSpec,
	Faction,
	GemColor,
	HandType,
	HealingModel,
	ItemSlot,
	ItemSpec,
	ItemType,
	Profession,
	Race,
	Stat,
	Target,
	WeaponType,
} from '@generated/proto/common';
import {
	BulkBuildBundle,
	BulkEncounterRef,
	BulkGearSetRef,
	BulkRankingMetrics,
	BulkRotationRef,
	BulkSettingsRef,
	BulkTalentRef,
	SavedEncounter,
	SavedGearSet,
	SavedRotation,
	SavedSettings,
	SavedTalents,
	UIEnchant,
	UIGem,
	UIItem,
	UIItem_FactionRestriction,
} from '@generated/proto/ui';
import type { BulkEncounterResults } from '@sim/bulk/types';
import type { DropsCacheEntry } from '@sim/cache/drops_cache';
import { PlayerSpecs } from '@sim/player/specs';
import { EquippedItem } from '@sim/proto/equipped_item';
import { Gear } from '@sim/proto/gear';
import { getGearIdentityKey } from '@sim/proto/items';
import { Stats } from '@sim/proto/stats';
import { bulkState, loadStoredBulkDropsSettings, loadStoredBulkRankingMetrics, patchBulkState, storeBulkRankingMetrics } from '@sim/settings/bulk_settings';
import type { IndividualSimHost } from '@sim/sim_host';
import { type BulkMode, patchKeyed, patchSlice } from '@sim/state/sim_store';
import { ROUND_DEFAULT_TARGET_ERROR_PCT, ROUND_Z95 } from '@sim/wasm/rounds_constants_auto_gen';
import { RELEASE, withRelease } from '@testing/build_info';
import { makeBulkPlayer, makeDropsPlayer } from '@testing/sim/bulk_player';
import { BOTANICA, dropsDbFixture, dropSource, WARP_SPLINTER } from '@testing/storybook/fixtures/bulk-drops';
import { makeUIEnchant, makeUIItem } from '@testing/storybook/fixtures/protos';
import { toastManager } from '@ui-kit/Toast';
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';

import { trackSimOutcome } from '../../../../tracking/utils';
import { setDropsCombinedGain, setDropsSources, setDropsTarget } from '../drops/settings';
import { initBulk } from '../init';
import { setBulkMode } from '../mode';
import { compareMatrix } from '../results/compare';
import { canRunDropsBatch } from '../selectors';
import { runCoreBulkSim } from './core_sim';
import { rankingMetricOf, setRankingMetric } from './metric';
import { bulkProgress, cancelBulkBatch, refreshBulkCombinations, runBulkBatch } from './run';
import { setBulkTopResults } from './top_results';

// i18n is not mocked: the test loader has no resources, so every label reads as its key.
vi.mock('./core_sim', () => ({ runCoreBulkSim: vi.fn() }));
const optimizer = vi.hoisted(() => ({ suggestGems: vi.fn() }));
vi.mock('@features/reforge/model/reforge_optimizer', async importOriginal => ({ ...(await importOriginal<object>()), suggestGems: optimizer.suggestGems }));
// The test DOM has no IndexedDB. The Drops cache's key and switch stay real.
const cached = vi.hoisted(() => new Map<string, unknown>());
vi.mock('@sim/cache/drops_cache', async importOriginal => ({
	...(await importOriginal<object>()),
	readDropsCache: async (keys: readonly string[]) => new Map(keys.flatMap(key => (cached.has(key) ? [[key, cached.get(key)]] : []))),
	writeDropsCache: async (entries: ReadonlyArray<{ key: string; entry: DropsCacheEntry }>) => {
		for (const { key, entry } of entries) cached.set(key, entry);
	},
}));
vi.mock('../../../../tracking/utils', () => ({ trackEvent: () => {}, trackSimOutcome: vi.fn() }));
// The stub host has none of the getters the live settings are read from, so they read as the defaults.
vi.mock('@features/settings/model/saved_settings', async importOriginal => {
	const { SavedSettings: Settings } = await import('@generated/proto/ui');
	return { ...(await importOriginal<object>()), readSavedSettings: () => Settings.create() };
});

const AGILITY = 10;
const DPS = PrecisionMetric.PrecisionMetricDps;

describe('refreshBulkCombinations', () => {
	const REASON = 'selected bulk item 12345 is missing from the database';
	const hostWith = (getBulkCombinationCount: ReturnType<typeof vi.fn>, parts: Record<string, unknown> = {}) => {
		const player = makeBulkPlayer({ getGear: () => ({ getEquippedItem: () => null }), ...parts });
		patchBulkState(player, { mode: 'gear' });
		const handleCrash = vi.fn();
		const host = { player, sim: { getBulkCombinationCount, getShowPowerTools: () => false }, handleCrash } as unknown as IndividualSimHost<any>;
		return { player, host, handleCrash };
	};

	it('sends the enchant pool', async () => {
		const getBulkCombinationCount = vi.fn(async (_settings: BulkSettings) => ({ combinations: 2 }));
		const { player, host } = hostWith(getBulkCombinationCount, {
			getEnchants: (slot: ItemSlot) => (slot === ItemSlot.ItemSlotBack ? [UIEnchant.create({ effectId: AGILITY })] : []),
		});
		saveEnchantPreset(player, { name: 'Undead', slots: [{ slot: ItemSlot.ItemSlotBack, effectIds: [AGILITY] }] });
		setEnchantPresetChecked(player, 'Undead', true);

		await refreshBulkCombinations(host);

		expect(getBulkCombinationCount.mock.calls[0][0].enchants).toEqual([
			BulkEnchantSlotOptions.create({ slot: ItemSlot.ItemSlotBack, effectIds: [AGILITY] }),
		]);
	});

	// The count runs again on every edit to the batch, so a crash here alerted on each one.
	it('keeps a selection with no combination as its reason beside the count, not a crash, and clears it once it gives some', async () => {
		const getBulkCombinationCount = vi.fn(async () => ({ combinations: 0, iterations: 0, error: { type: 0, message: REASON } }));
		const { player, host, handleCrash } = hostWith(getBulkCombinationCount);

		await refreshBulkCombinations(host);
		expect(handleCrash).not.toHaveBeenCalled();
		expect(bulkState(player)).toMatchObject({ combinations: 0, combinationsError: REASON, combinationsPending: false });

		getBulkCombinationCount.mockResolvedValue({ combinations: 4, iterations: 2000, error: undefined } as never);
		await refreshBulkCombinations(host);
		expect(bulkState(player)).toMatchObject({ combinations: 4, combinationsError: null });
	});

	it('still hands any other failure of the count to handleCrash, and drops the reason an earlier count left', async () => {
		const failure = new Error('worker gone');
		const getBulkCombinationCount = vi.fn(async () => ({ combinations: 0, iterations: 0, error: { type: 0, message: REASON } }));
		const { player, host, handleCrash } = hostWith(getBulkCombinationCount);
		await refreshBulkCombinations(host);

		getBulkCombinationCount.mockRejectedValue(failure);
		await refreshBulkCombinations(host);
		expect(handleCrash).toHaveBeenCalledWith(failure);
		expect(bulkState(player).combinationsError).toBeNull();
	});

	it('keeps the later count when two overlapping counts come back out of order', async () => {
		const replies: Array<(reply: { combinations: number }) => void> = [];
		const { player, host } = hostWith(vi.fn(() => new Promise(resolve => replies.push(resolve))));

		const earlier = refreshBulkCombinations(host);
		const later = refreshBulkCombinations(host);
		replies[1]({ combinations: 7 });
		await later;
		replies[0]({ combinations: 3 });
		await earlier;

		expect(bulkState(player)).toMatchObject({ combinations: 7, combinationsPending: false });
	});
});

const SAVED_KEY = 'saved-encounters';
const SAVED_TALENTS_KEY = 'saved-talents';
const SAVED_GEAR_KEY = 'saved-gear';
const SAVED_ROTATIONS_KEY = 'saved-rotations';
const LIVE = '30305001302';
const ARMS = '3030500130';
const FURY = '-0505000540501';
const FURY_EDITED = '-0505000530501';

const CURRENT = Encounter.create({ duration: 180, durationVariation: 5, targets: [Target.create()] });
const PATCHWERK = Encounter.create({ duration: 300, durationVariation: 30, targets: [Target.create()] });
const COUNCIL = Encounter.create({ duration: 90, durationVariation: 10, targets: [Target.create()] });

const HEALER = SavedSettings.create({ race: Race.RaceTroll, professions: [Profession.Alchemy, Profession.Herbalism] });

const CLOAK_AGILITY = makeUIEnchant({ effectId: 849, name: 'Cloak agility', type: ItemType.ItemTypeBack });
const RING_STAMINA = makeUIEnchant({ effectId: 7301, name: 'Ring stamina', type: ItemType.ItemTypeFinger, requiredProfession: Profession.Enchanting });
const enchantsFor = (slot: ItemSlot) => (slot === ItemSlot.ItemSlotBack ? [CLOAK_AGILITY] : slot === ItemSlot.ItemSlotFinger1 ? [RING_STAMINA] : []);

const [WORN_GEM, BEST_GEM] = [301, 302].map(id => UIGem.create({ id, name: `Gem ${id}`, color: GemColor.GemColorRed }));

const WARP_SPLINTER_KEY = `drop:${BOTANICA}:${WARP_SPLINTER}`;
const dropItem = (id: number, type: ItemType, fields: Partial<UIItem> = {}) =>
	makeUIItem({
		id,
		name: `Drop ${id}`,
		type,
		armorType: ArmorType.ArmorTypeUnknown,
		weaponType: WeaponType.WeaponTypeUnknown,
		handType: HandType.HandTypeUnknown,
		unique: false,
		phase: 1,
		ilvl: 115,
		sources: [dropSource(BOTANICA, WARP_SPLINTER)],
		...fields,
	});
// The worn cloak with a socket, a chest, a ring of a later phase and a Horde-only ring, all from Warp Splinter.
const DROP_ITEMS = [
	dropItem(101, ItemType.ItemTypeBack, { gemSockets: [GemColor.GemColorRed] }),
	dropItem(102, ItemType.ItemTypeChest),
	dropItem(103, ItemType.ItemTypeFinger, { phase: 2 }),
	dropItem(104, ItemType.ItemTypeFinger, { factionRestriction: UIItem_FactionRestriction.HORDE_ONLY }),
];
const SLOTS: Partial<Record<ItemType, ItemSlot>> = {
	[ItemType.ItemTypeBack]: ItemSlot.ItemSlotBack,
	[ItemType.ItemTypeChest]: ItemSlot.ItemSlotChest,
	[ItemType.ItemTypeFinger]: ItemSlot.ItemSlotFinger1,
};

const lookupItemSpec = ({ id, enchant, gems }: ItemSpec) =>
	new EquippedItem({
		item: DROP_ITEMS.find(item => item.id === id)!,
		enchant: [CLOAK_AGILITY, RING_STAMINA].find(({ effectId }) => effectId === enchant) ?? null,
		gems: gems.map(gem => [WORN_GEM, BEST_GEM].find(({ id }) => id === gem) ?? null),
	});
const lookupEquipmentSpec = (spec: EquipmentSpec) =>
	new Gear(Object.fromEntries(spec.items.flatMap((item, slot) => (item.id ? [[slot, lookupItemSpec(item)]] : []))));

const cloak = (gem = WORN_GEM) => new EquippedItem({ item: DROP_ITEMS[0], enchant: CLOAK_AGILITY, gems: [gem] });
const wearing = (gear: Gear, ...ids: number[]) =>
	ids.reduce((worn, id) => {
		const item = DROP_ITEMS.find(entry => entry.id === id)!;
		return worn.withEquippedItem(SLOTS[item.type]!, new EquippedItem({ item }));
	}, gear);
const CURRENT_GEAR = new Gear({ [ItemSlot.ItemSlotBack]: cloak() });
/** The current gear in the gems the gem optimizer picks for it. */
const REGEMMED = new Gear({ [ItemSlot.ItemSlotBack]: cloak(BEST_GEM) });
const CHEST_GEAR = wearing(CURRENT_GEAR, 102);
const RING_GEAR = wearing(CURRENT_GEAR, 103);
const RAID_GEAR = wearing(new Gear({}), 102, 103);

const STRENGTH_BONUS = new Stats().withStat(Stat.StatStrength, 10);
const HIT_FLOOR = BulkStatConstraint.create({ unitStat: { oneofKind: 'stat', stat: Stat.StatMeleeHitRating }, value: 100 });

const LIVE_ROTATION = APLRotation.create({ type: APLRotationType.TypeAPL, priorityList: [APLListItem.create({ notes: 'live' })] });
const OPENER = APLRotation.create({ type: APLRotationType.TypeAPL, priorityList: [APLListItem.create({ notes: 'opener' })] });

const resolvedFor = (notes: string) => APLRotation.create({ priorityList: [APLListItem.create({ notes })] });

const CURRENT_ENCOUNTER_REF = BulkEncounterRef.create();
const eref = (name: string, preset = false) => BulkEncounterRef.create({ name, preset });
const COUNCIL_REF = eref('Council');

const RAID_SET = BulkGearSetRef.create({ name: 'Raid', preset: true });
const BUFFED_SET = BulkGearSetRef.create({ name: 'Buffed' });
const ARMS_REF = BulkTalentRef.create({ name: 'Arms', preset: true });
const HEALER_REF = BulkSettingsRef.create({ name: 'Healer' });
// A bundle on the saved Character entry "Healer" and the current consumables and buffs.
const HEALER_LABEL = 'Healer / bulk_tab.results.current_settings / bulk_tab.results.current_settings';

// A part left out is the current one.
const bundleOf = (parts: Partial<Pick<BulkBuildBundle, 'gearSet' | 'talents' | 'rotation' | 'character'>>) =>
	BulkBuildBundle.create({ ...parts, checked: true });

const RAID_BUNDLE = bundleOf({ gearSet: RAID_SET });
const ARMS_BUNDLE = bundleOf({ talents: ARMS_REF });

const writeSaved = <T extends object>(host: IndividualSimHost<any>, key: string, type: { toJson: (message: T) => unknown }, record: Record<string, T>) =>
	host.sim.env.storage.setItem(key, JSON.stringify(Object.fromEntries(Object.entries(record).map(([name, data]) => [name, type.toJson(data)]))));

const writeSavedTalents = (host: IndividualSimHost<any>, talentsString: string) =>
	writeSaved(host, SAVED_TALENTS_KEY, SavedTalents, { Fury: SavedTalents.create({ talentsString }) });

const CLOAKED_GEAR = new Gear({
	[ItemSlot.ItemSlotBack]: new EquippedItem({ item: DROP_ITEMS[0] }),
	[ItemSlot.ItemSlotChest]: new EquippedItem({ item: DROP_ITEMS[1] }),
});
const BUFFED = SavedGearSet.create({ gear: RAID_GEAR.asSpec(), bonusStatsStats: STRENGTH_BONUS.toProto() });

interface BatchOptions {
	mode?: BulkMode;
	powerTools?: boolean;
	bundles?: BulkBuildBundle[];
	currentBundleChecked?: boolean;
	encounters?: BulkEncounterRef[];
	/** With the gem optimizer on. */
	gems?: boolean;
}

// With live bonus stats of zero. The resolver gives a rotation by the talents alone. The sim describes a request on one
// seed with a fresh request id each time, and makes one candidate per item, on the gear it is given.
const batchHost = ({
	mode = 'builds',
	powerTools = true,
	bundles = [RAID_BUNDLE],
	currentBundleChecked = true,
	encounters = [CURRENT_ENCOUNTER_REF],
	gems = false,
}: BatchOptions = {}) => {
	const party = { setBuffs: vi.fn() };
	const db = { ...dropsDbFixture(DROP_ITEMS), getEnchants: enchantsFor, getRepFaction: () => undefined, lookupEquipmentSpec };
	const player = makeDropsPlayer({
		db,
		getGear: () => CURRENT_GEAR,
		getTalentsString: () => LIVE,
		aplRotation: LIVE_ROTATION,
		getBonusStats: () => new Stats(),
		getHealingModel: () => HealingModel.create({ hps: 550, cadenceSeconds: 1 }),
		getProfessions: () => [],
		hasProfession: () => false,
		getEnchants: enchantsFor,
		getResolvedAplRotationForBuild: vi.fn(({ talentsString }: { talentsString: string }) => resolvedFor(talentsString)),
		getEquippedItems: () => player.getGear().asArray(),
		getParty: () => party,
		setGearAsync: vi.fn(async () => {}),
		setGear: vi.fn(),
		setTalentsString: vi.fn(),
		setAplRotation: vi.fn(),
		setBonusStats: vi.fn(),
		setRace: vi.fn(),
		setProfessions: vi.fn(),
		setConsumes: vi.fn(),
		setBuffs: vi.fn(),
	});
	const { store } = player.sim;
	patchSlice(store, 'ui', { showPowerTools: powerTools });
	// The player sits in the raid, as on a spec page, so a change to it is a sim change.
	const { composition } = store.getState().raid;
	patchSlice(store, 'raid', { composition: [[player.storeKey, ...composition[0].slice(1)], ...composition.slice(1)] });
	patchBulkState(player, { mode, bundles, currentBundleChecked, encounters });
	const host = {
		player,
		sim: {
			store,
			env: player.sim.env,
			db,
			isNative: true,
			encounter: { toProto: () => Encounter.clone(CURRENT) },
			waitForInit: async () => {},
			signalManager: { abortType: vi.fn(async () => {}) },
			getBulkCombinationCount: vi.fn(async (settings: BulkSettings) => ({ combinations: settings.items.length })),
			getBulkCandidates: vi.fn(async ({ items }: BulkSettings, gear = CURRENT_GEAR) => ({
				combinations: items.length,
				candidates: items.map(({ id }, index) => ({ index, gear: wearing(gear, id).asSpec() })),
			})),
			makeBulkSimRequest: (bulkSettings: BulkSettings, { baselineGear = CURRENT_GEAR, encounter, targetErrorPct, topResults }: SentOverrides) =>
				BulkSimRequest.create({
					requestId: `${Math.random()}`,
					baseRequest: RaidSimRequest.create({
						raid: { parties: [{ players: [{ equipment: baselineGear.asSpec() }] }] },
						encounter,
						simOptions: { randomSeed: 7n, precision: { targetErrorPct } },
					}),
					bulkSettings: BulkSettings.clone(bulkSettings),
					topResults: topResults ?? 0,
				}),
			getShowPowerTools: () => store.getState().ui.showPowerTools,
			getShowHealingMetrics: () => store.getState().ui.showHealingMetrics,
			getShowThreatMetrics: () => store.getState().ui.showThreatMetrics,
			raid: { setBuffs: vi.fn() },
		},
		reforger: gems
			? {
					getReforgeOptimizeConfig: (gear: Gear) => ({
						gear,
						preCapEPWeights: new Stats(),
						undershootCaps: new Stats(),
						settings: ReforgeSettings.create(),
						softCaps: [],
					}),
					abortReforgeOptimization: vi.fn(async () => {}),
				}
			: null,
		individualConfig: {
			presets: {
				encounters: [{ name: 'Patchwerk', encounter: PATCHWERK }],
				talents: [{ name: 'Arms', data: SavedTalents.create({ talentsString: ARMS }) }],
				gear: [{ name: 'Raid', gear: RAID_GEAR.asSpec() }],
				rotations: [{ name: 'Opener', rotation: SavedRotation.create({ rotation: OPENER }) }],
			},
		},
		getSavedEncounterStorageKey: () => SAVED_KEY,
		getSavedTalentsStorageKey: () => SAVED_TALENTS_KEY,
		getSavedGearStorageKey: () => SAVED_GEAR_KEY,
		getStorageKey: (key: string) => `test-${key}`,
		getSavedRotationStorageKey: () => SAVED_ROTATIONS_KEY,
		handleCrash: (e: unknown) => Promise.reject(e),
	} as unknown as IndividualSimHost<any>;
	writeSaved(host, SAVED_KEY, SavedEncounter, { Council: SavedEncounter.create({ encounter: COUNCIL }) });
	writeSavedTalents(host, FURY);
	writeSaved(host, SAVED_GEAR_KEY, SavedGearSet, { Buffed: BUFFED, Cloaked: SavedGearSet.create({ gear: CLOAKED_GEAR.asSpec() }) });
	writeSaved(host, savedGroupStorageKey(host, 'character'), SavedSettings, { Healer: HEALER });
	return host;
};

type CoreArgs = Parameters<typeof runCoreBulkSim>;
type SentOverrides = NonNullable<CoreArgs[5]>;
type CoreResult = Awaited<ReturnType<typeof runCoreBulkSim>>;

const sentOf = ([context, gearSets, , reforgeConfig, bulkSettings, overrides]: CoreArgs) => ({
	context,
	gearSets,
	reforgeConfig,
	bulkSettings,
	overrides: overrides!,
});
const sent = () => vi.mocked(runCoreBulkSim).mock.calls.map(sentOf);
const sentEncounters = () => sent().map(({ overrides }) => overrides.encounter);
const sentTalents = () => sent().map(({ overrides }) => overrides.build?.talentsString);

/** Answers every request with what `answer` gives for it, and forgets the requests sent before. */
const answerWith = (answer: (sent: ReturnType<typeof sentOf>) => Promise<CoreResult> | CoreResult) =>
	vi
		.mocked(runCoreBulkSim)
		.mockReset()
		.mockImplementation(async (...args) => answer(sentOf(args)));

const metrics = (avg: number, stdev = 1) => ({ avg, stdev }) as CoreResult['referenceDpsMetrics'];
const CORE_RESULT: CoreResult = {
	referenceDpsMetrics: metrics(1000),
	baseline: { gear: CURRENT_GEAR, dpsMetrics: metrics(1000), candidateIndex: -1 },
	topGearResults: [],
	skippedByConstraints: 0,
	checkedByConstraints: 0,
	iterations: 100,
	metrics: {},
};

const pairedRow = (gear: Gear, gain: number, candidateIndex = 0) => ({
	candidateIndex,
	gear,
	dpsMetrics: metrics(1000 + gain),
	pairedErrorToBaseline: 1,
	pairedDiffToBaseline: gain,
});
const resultOf = (...topGearResults: CoreResult['topGearResults']): CoreResult => ({ ...CORE_RESULT, topGearResults });

// The sim's rows are the candidates it was sent, each below its baseline, which is the first candidate in a Builds
// request that sends its own.
const echo = ({ gearSets, overrides }: ReturnType<typeof sentOf>): CoreResult => {
	const rows = gearSets.map((gear, index) => ({ candidateIndex: index, gear, dpsMetrics: metrics(900 - index) }));
	return overrides.baselineFromCandidates
		? { ...CORE_RESULT, baseline: { ...rows[0], dpsMetrics: metrics(1000) }, topGearResults: rows.slice(1) }
		: resultOf(...rows);
};

const cancelInFlight = async (host: IndividualSimHost<any>): Promise<never> => {
	await cancelBulkBatch(host);
	throw new Error('Bulk Sim Aborted');
};

const steps = (host: IndividualSimHost<any>) => bulkProgress(host.player)!.steps;

const step = (
	encounter = 'bulk_tab.settings.encounters.current',
	talents = 'bulk_tab.results.current_talents',
	settings = 'bulk_tab.results.current_settings',
	rotation = 'bulk_tab.results.current_rotation',
) => ({ encounter, settings, talents, rotation });
const stepRows = (host: IndividualSimHost<any>) => steps(host).rows.map(({ encounterSummary: _, ...row }) => row);

const specsOf = (gears: readonly Gear[]) => gears.map(gear => gear.asSpec());
const rowsOf = (host: IndividualSimHost<any>) => bulkState(host.player).buildsResults![0].results.chains.flat();
const itemIds = (settings: BulkSettings | undefined) => settings?.items.map(({ id }) => id);

let consoleError: MockInstance;
beforeEach(() => {
	answerWith(() => CORE_RESULT);
	optimizer.suggestGems.mockReset().mockResolvedValue(REGEMMED);
	vi.mocked(trackSimOutcome).mockClear();
	consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
	vi.spyOn(console, 'warn').mockImplementation(() => {});
	vi.spyOn(console, 'debug').mockImplementation(() => {});
});

describe('runBulkBatch', () => {
	it('runs Gear mode as one request with the stored settings and no build or settings override', async () => {
		const host = batchHost({ mode: 'gear', bundles: [ARMS_BUNDLE], encounters: [CURRENT_ENCOUNTER_REF, COUNCIL_REF] });
		patchBulkState(host.player, { items: [ItemSpec.create({ id: 5 })] });
		saveEnchantPreset(host.player, { name: 'Agility', slots: [{ slot: ItemSlot.ItemSlotBack, effectIds: [CLOAK_AGILITY.effectId] }] });
		setEnchantPresetChecked(host.player, 'Agility', true);

		await runBulkBatch(host);

		expect(sent()).toHaveLength(1);
		const [{ overrides, bulkSettings }] = sent();
		expect(overrides).toEqual({ encounter: CURRENT, topResults: 5, rankingMetric: DPS });
		expect(bulkSettings!.items).toEqual([ItemSpec.create({ id: 5 })]);
		expect(bulkSettings!.enchants).toEqual([BulkEnchantSlotOptions.create({ slot: ItemSlot.ItemSlotBack, effectIds: [CLOAK_AGILITY.effectId] })]);
		expect(host.sim.getBulkCombinationCount).toHaveBeenCalled();
		expect(stepRows(host)).toEqual([step('common.custom')]);
		const [entry] = bulkState(host.player).gearResults!;
		expect([entry.name, entry.isCurrent, entry.results.originalGearResults.settings]).toEqual(['common.custom', false, null]);
		expect(entry.results.originalGearResults.rotation.rotation).toEqual(LIVE_ROTATION);
		expect(entry.results.originalGearResults.rotation.rotation).not.toBe(LIVE_ROTATION);
		expect(bulkState(host.player).bundles).toEqual([ARMS_BUNDLE]);
	});

	it('generates Gear mode’s candidates first in the browser, and sends them with only the stat constraints', async () => {
		const host = batchHost({ mode: 'gear' });
		host.sim.isNative = false;
		patchBulkState(host.player, { items: [ItemSpec.create({ id: 102 })], statConstraints: [HIT_FLOOR] });

		await runBulkBatch(host);

		const [{ gearSets, bulkSettings, overrides }] = sent();
		expect(specsOf(gearSets)).toEqual(specsOf([CHEST_GEAR]));
		expect(bulkSettings).toEqual(BulkSettings.create({ statConstraints: [HIT_FLOOR] }));
		expect(overrides).toEqual({ encounter: CURRENT, topResults: 5, rankingMetric: DPS });
	});

	it('runs Gear mode on the encounter loaded when the batch starts, under the name of the saved encounter it equals', async () => {
		const host = batchHost({ mode: 'gear' });
		host.sim.encounter.toProto = () => Encounter.clone(COUNCIL);

		await runBulkBatch(host);

		expect(sentEncounters()).toEqual([COUNCIL]);
		const [entry] = bulkState(host.player).gearResults!;
		expect([entry.name, entry.isCurrent, entry.duration]).toEqual(['Council', false, COUNCIL.duration]);
		expect(steps(host).rows[0].encounter).toBe('Council');
	});

	it('runs each encounter × bundle group, the Current bundle first, with the bundle’s settings, build override and gear', async () => {
		const host = batchHost({
			bundles: [bundleOf({ gearSet: RAID_SET, talents: ARMS_REF, character: HEALER_REF })],
			encounters: [CURRENT_ENCOUNTER_REF, COUNCIL_REF],
		});
		answerWith(echo);

		await runBulkBatch(host);

		expect(sent().map(({ overrides }) => [overrides.encounter?.duration, overrides.settings?.race, overrides.build?.talentsString])).toEqual([
			[180, undefined, LIVE],
			[180, Race.RaceTroll, ARMS],
			[90, undefined, LIVE],
			[90, Race.RaceTroll, ARMS],
		]);
		const [reference, arms] = sent();
		expect(reference).toMatchObject({ gearSets: [], bulkSettings: undefined });
		expect(reference.overrides).toMatchObject({ baselineGear: undefined, settings: undefined, baselineFromCandidates: false });
		expect(specsOf([arms.overrides.baselineGear!, ...arms.gearSets])).toEqual(specsOf([RAID_GEAR, RAID_GEAR]));
		expect(arms.overrides).toMatchObject({
			settings: HEALER,
			baselineFromCandidates: true,
			build: { talentsString: ARMS, rotation: resolvedFor(ARMS), bonusStats: new Stats().toProto() },
		});
		const settingsOf = (entry: BulkEncounterResults) => [...new Set(entry.results.chains.flat().map(row => row.settings?.name ?? null))].sort();
		expect(bulkState(host.player).buildsResults!.map(entry => [entry.name, entry.isCurrent, entry.duration, settingsOf(entry)])).toEqual([
			['', true, 180, ['', HEALER_LABEL]],
			['Council', false, 90, ['', HEALER_LABEL]],
		]);
	});

	it('sends each bundle’s gear set with its own enchants and with every picked enchant preset’s', async () => {
		const host = batchHost({ bundles: [bundleOf({ gearSet: BulkGearSetRef.create({ name: 'Cloaked' }), talents: ARMS_REF })] });
		saveEnchantPreset(host.player, { name: 'Agility', slots: [{ slot: ItemSlot.ItemSlotBack, effectIds: [CLOAK_AGILITY.effectId] }] });
		patchBulkState(host.player, { buildEnchantPresets: ['Agility'] });
		answerWith(echo);

		await runBulkBatch(host);

		// The live gear already wears the preset's enchant, so it runs once, as the baseline.
		const backEnchant = (gear: Gear) => gear.getEquippedItem(ItemSlot.ItemSlotBack)?.enchant?.effectId ?? null;
		expect(sent().map(({ gearSets }) => gearSets.map(backEnchant))).toEqual([[], [null, CLOAK_AGILITY.effectId]]);
		expect(rowsOf(host)).toHaveLength(3);
	});

	it('gives a setup one Compare row, on its own ring enchant, when a bundle without Enchanting sends it without', async () => {
		const host = batchHost({
			bundles: [RAID_BUNDLE, bundleOf({ gearSet: RAID_SET, character: HEALER_REF })],
			encounters: [CURRENT_ENCOUNTER_REF, COUNCIL_REF],
		});
		Object.assign(host.player, { getProfessions: () => [Profession.Enchanting] });
		saveEnchantPreset(host.player, { name: 'Rings', slots: [{ slot: ItemSlot.ItemSlotFinger1, effectIds: [RING_STAMINA.effectId] }] });
		patchBulkState(host.player, { buildEnchantPresets: ['Rings'] });
		answerWith(echo);

		await runBulkBatch(host);

		const ringEnchant = (gear: Gear | undefined) => gear?.getEquippedItem(ItemSlot.ItemSlotFinger1)?.enchant?.effectId ?? null;
		// Without Enchanting the preset's setup equals the set's own and runs as it.
		expect(sent().map(({ gearSets }) => gearSets.map(ringEnchant))).toEqual([[null, RING_STAMINA.effectId], [null], [null, RING_STAMINA.effectId], [null]]);
		const { rows } = compareMatrix(bulkState(host.player).buildsResults!);
		expect(
			rows
				.filter(row => row.gearSetup?.gearSet === 'Raid')
				.map(row => [row.settings?.name, ringEnchant(row.set?.gear), row.cells.map(cell => cell !== null)])
				.sort(),
		).toEqual([
			['', null, [true, true]],
			['', RING_STAMINA.effectId, [true, true]],
			[HEALER_LABEL, null, [true, true]],
		]);
	});

	it('puts the ring enchants a request without Enchanting left out back on the rows of a set that wears them', async () => {
		const ringed = RAID_GEAR.withEquippedItem(ItemSlot.ItemSlotFinger1, RAID_GEAR.getEquippedItem(ItemSlot.ItemSlotFinger1)!.withEnchant(RING_STAMINA));
		const host = batchHost({ bundles: [bundleOf({ gearSet: BulkGearSetRef.create({ name: 'Ringed' }), character: HEALER_REF })] });
		writeSaved(host, SAVED_GEAR_KEY, SavedGearSet, { Ringed: SavedGearSet.create({ gear: ringed.asSpec() }) });
		answerWith(echo);

		await runBulkBatch(host);

		expect(specsOf(sent()[1].gearSets)).toEqual(specsOf([RAID_GEAR]));
		const row = rowsOf(host).find(({ gearSetup }) => gearSetup?.gearSet === 'Ringed')!;
		expect(row.gear.asSpec()).toEqual(ringed.asSpec());
	});

	it('ranks every encounter against its best set while the Current bundle is unticked, with no current row in Compare', async () => {
		const host = batchHost({
			bundles: [bundleOf({ gearSet: RAID_SET, character: HEALER_REF })],
			currentBundleChecked: false,
			encounters: [CURRENT_ENCOUNTER_REF, COUNCIL_REF],
		});
		answerWith(echo);

		await runBulkBatch(host);

		expect(sentTalents()).toEqual([LIVE, LIVE]);
		expect(sent().every(({ overrides }) => overrides.baselineFromCandidates)).toBe(true);
		const results = bulkState(host.player).buildsResults!;
		expect(results.map(({ results }) => [results.referenceIsCurrent, results.originalGearResults.gearSetup?.gearSet])).toEqual([
			[false, 'Raid'],
			[false, 'Raid'],
		]);
		expect(compareMatrix(results).rows.map(row => [row.set?.number, row.cells.map(cell => cell && [cell.rank, cell.gainPct])])).toEqual([
			[
				1,
				[
					[1, 0],
					[1, 0],
				],
			],
		]);
	});

	it('sends no settings for the current settings', async () => {
		const host = batchHost({ encounters: [CURRENT_ENCOUNTER_REF, COUNCIL_REF] });

		await runBulkBatch(host);

		expect(sentEncounters()).toEqual([CURRENT, COUNCIL]);
		expect(sent().map(({ overrides }) => overrides.settings)).toEqual([undefined, undefined]);
		expect(bulkState(host.player).buildsResults!.map(entry => entry.results.originalGearResults.settings?.isCurrent)).toEqual([true, true]);
	});

	it('skips an encounter that sims like the ticked current one, whatever it is named, and runs it by name while that is unticked', async () => {
		const run = async (encounters: BulkEncounterRef[]) => {
			vi.mocked(runCoreBulkSim).mockClear();
			const host = batchHost({ encounters });
			writeSaved(host, SAVED_KEY, SavedEncounter, {
				Council: SavedEncounter.create({ encounter: COUNCIL }),
				'Three minutes': SavedEncounter.create({ encounter: CURRENT }),
			});
			await runBulkBatch(host);
			return host;
		};

		const ticked = await run([CURRENT_ENCOUNTER_REF, eref('Three minutes'), COUNCIL_REF]);
		expect(sentEncounters()).toEqual([CURRENT, COUNCIL]);
		expect(stepRows(ticked)).toEqual([step(), step('Council')]);

		// The saved encounters list Council before "Three minutes", and the batch runs them in list order.
		const unticked = await run([eref('Three minutes'), COUNCIL_REF]);
		expect(sentEncounters()).toEqual([COUNCIL, CURRENT]);
		expect(bulkState(unticked.player).buildsResults!.map(entry => [entry.name, entry.isCurrent])).toEqual([
			['Council', false],
			['Three minutes', false],
		]);
	});

	it('runs a saved talents entry with the talents it holds when the batch starts', async () => {
		const host = batchHost({ bundles: [bundleOf({ talents: BulkTalentRef.create({ name: 'Fury' }) })] });
		writeSavedTalents(host, FURY_EDITED);
		answerWith(echo);

		await runBulkBatch(host);

		expect(sentTalents()).toEqual([LIVE, FURY_EDITED]);
	});

	it('asks the sim for every candidate of each Builds request by default and ranks every row, or as many as the Builds top results', async () => {
		const host = batchHost({ bundles: [RAID_BUNDLE, bundleOf({ gearSet: BUFFED_SET })] });
		answerWith(echo);

		await runBulkBatch(host);
		expect(sent().map(({ gearSets, overrides }) => [gearSets.length, overrides.topResults])).toEqual([
			[1, 0],
			[1, 0],
		]);
		expect(rowsOf(host)).toHaveLength(3);

		setBulkTopResults(host.player, 'builds', 1);
		vi.mocked(runCoreBulkSim).mockClear();
		await runBulkBatch(host);
		expect(sent().map(({ overrides }) => overrides.topResults)).toEqual([1, 1]);
		expect(rowsOf(host)).toHaveLength(2);
	});

	it.each([
		[true, 2],
		[false, 5],
	])('sends Gear mode its stored top results with power tools %s, and 5 without', async (powerTools, topResults) => {
		const host = batchHost({ mode: 'gear', powerTools });
		setBulkTopResults(host.player, 'gear', 2);

		await runBulkBatch(host);

		expect(sent()[0].overrides.topResults).toBe(topResults);
	});

	it('runs one request per split inside a run’s single step', async () => {
		const host = batchHost({ bundles: [RAID_BUNDLE, bundleOf({ gearSet: BUFFED_SET })] });
		const running: number[] = [];
		answerWith(request => {
			running.push(steps(host).running);
			return echo(request);
		});

		await runBulkBatch(host);

		expect(sent().map(({ overrides }) => overrides.build?.bonusStats)).toEqual([new Stats().toProto(), STRENGTH_BONUS.toProto()]);
		expect(running).toEqual([0, 0]);
		expect(steps(host).rows).toHaveLength(1);
		expect(
			rowsOf(host)
				.map(row => row.gearSetup?.gearSet ?? null)
				.sort(),
		).toEqual(['Buffed', 'Raid', null]);
	});

	it('moves the running step’s progress with the iterations its requests sim, each weighted by its estimate, and never back', async () => {
		// Two groups of two splits each: the live gear with one candidate, and the Buffed set with none beside it.
		const host = batchHost({
			bundles: [RAID_BUNDLE, bundleOf({ gearSet: BUFFED_SET }), bundleOf({ gearSet: RAID_SET, talents: ARMS_REF })],
		});
		const seen: Array<[number, number]> = [];
		const bars: Array<string | undefined> = [];
		const framesAtStart: string[] = [];
		const record = () => seen.push([steps(host).running, Math.round(steps(host).progress * 1000) / 1000]);
		answerWith(request => {
			framesAtStart.push(bulkProgress(host.player)!.stage);
			const tick = (completedIterations: number, totalIterations: number, rankingStep = BulkRankingStep.BulkRankingStepSort) => {
				request.context.setSimProgress(ProgressMetrics.create({ rankingStep, completedIterations, totalIterations, totalSims: 2 }), 'title', 0);
				record();
				const { current, total, readout } = bulkProgress(host.player)!;
				bars.push(`${Math.ceil(current!)}/${total} ${readout}`);
			};
			record();
			tick(0, 20_000, BulkRankingStep.BulkRankingStepNarrow);
			tick(5_000, 20_000, BulkRankingStep.BulkRankingStepNarrow);
			// A total raised past the estimate reads lower, and leaves the progress where it was.
			tick(5_000, 30_000);
			tick(30_000, 30_000);
			return echo(request);
		});

		await runBulkBatch(host);

		expect(steps(host).groups).toEqual([0, 1]);
		const { weights, seconds } = steps(host);
		expect(weights.every(weight => weight > 0)).toBe(true);
		// The last frame went out while the second step ran, with the first step's time.
		expect(seconds).toHaveLength(1);
		const byStep = (running: number) => seen.filter(([at]) => at === running).map(([, progress]) => progress);
		for (const progress of [byStep(0), byStep(1)]) {
			expect(progress).toEqual([...progress].sort((a, b) => a - b));
			expect([progress[0], progress.at(-1)]).toEqual([0, 1]);
		}
		expect(byStep(0)).toHaveLength(10);
		// The bar reads the batch: half of it once the first of two steps is done.
		expect([bars[7], bars.at(-1)]).toEqual(['500/1000 50%', '1000/1000 100%']);
		// A later request starts on the last request's frame, so the bar keeps its readout line.
		expect(framesAtStart).toEqual(['preparing', 'sim', 'sim']);
	});

	it('shows a one-step batch’s bar at its request’s iteration fraction, and its time left by the projection', async () => {
		const host = batchHost({ mode: 'gear' });
		patchBulkState(host.player, { items: [ItemSpec.create({ id: 5 })] });
		const frames: Array<ReturnType<typeof bulkProgress>> = [];
		const clock = vi.spyOn(Date.prototype, 'getTime').mockReturnValue(30_000);
		answerWith(({ context }) => {
			const tick = (completedIterations: number, totalIterations: number, projectedIterations: number) => {
				context.setSimProgress(ProgressMetrics.create({ completedIterations, totalIterations, projectedIterations }), 'title', 0);
				frames.push(bulkProgress(host.player));
			};
			// A total held at 40,000 while the rule projects 120,000: 30 s for 10,000, so 330 s for the other 110,000.
			tick(10_000, 40_000, 120_000);
			tick(39_840, 40_000, 40_000);
			return CORE_RESULT;
		});

		await runBulkBatch(host);
		clock.mockRestore();

		expect(frames[0]).toMatchObject({ current: 250, total: 1000, readout: '25%', secondsRemaining: 330 });
		expect(frames[0]!.steps.projectedProgress).toBeCloseTo(1 / 12);
		// The batch is not done until it is: 99.6 % reads 99 %.
		expect(frames[1]).toMatchObject({ current: 996, total: 1000, readout: '99%' });
	});

	it('fills the bar with the gem optimizer’s own count, and leaves the batch’s fraction to the ranking', async () => {
		const host = batchHost({ mode: 'gear', gems: true });
		const frames: Array<ReturnType<typeof bulkProgress>> = [];
		answerWith(({ context }) => {
			const tick = (rankingStep: BulkRankingStep, completedIterations: number, totalIterations: number, totalSims = 0) => {
				context.setSimProgress(ProgressMetrics.create({ rankingStep, completedIterations, totalIterations, totalSims }), 'title', 0);
				frames.push(bulkProgress(host.player));
			};
			tick(BulkRankingStep.BulkRankingStepReforge, 30, 40);
			tick(BulkRankingStep.BulkRankingStepNarrow, 10_000, 40_000, 3);
			return CORE_RESULT;
		});

		await runBulkBatch(host);

		expect(frames[0]).toMatchObject({ stage: 'reforging', current: 30, total: 40 });
		expect(frames[0]!.steps.progress).toBe(0);
		expect(frames[1]).toMatchObject({ stage: 'sim', current: 250, total: 1000 });
		expect(frames[1]!.steps.progress).toBe(0.25);
	});

	it('lists one step per encounter and bundle group from the start, encounter outer, skipping a deleted entry', async () => {
		const host = batchHost({ bundles: [ARMS_BUNDLE], encounters: [CURRENT_ENCOUNTER_REF, eref('Gone'), COUNCIL_REF] });
		const seen: Array<[number, number]> = [];
		const record = () => seen.push([steps(host).rows.length, steps(host).running]);
		// The batch is marked running before it waits for the sim, so this is what the progress dialog finds as it mounts.
		host.sim.waitForInit = async () => void record();
		answerWith(request => {
			record();
			return echo(request);
		});

		await runBulkBatch(host);

		expect(seen).toEqual([
			[4, 0],
			[4, 0],
			[4, 1],
			[4, 2],
			[4, 3],
		]);
		expect(stepRows(host)).toEqual([step(), step(undefined, 'Arms'), step('Council'), step('Council', 'Arms')]);
	});

	it('never writes the player, party or raid while running', async () => {
		const opener = { talents: ARMS_REF, rotation: BulkRotationRef.create({ name: 'Opener', preset: true }), character: HEALER_REF };
		const host = batchHost({
			bundles: [RAID_BUNDLE, bundleOf({ gearSet: BUFFED_SET }), bundleOf({ ...opener, gearSet: RAID_SET }), bundleOf({ ...opener, gearSet: BUFFED_SET })],
			encounters: [CURRENT_ENCOUNTER_REF, COUNCIL_REF],
		});
		answerWith(echo);

		await runBulkBatch(host);

		expect(sent()).toHaveLength(8);
		const { player } = host;
		for (const write of [
			player.setGear,
			player.setTalentsString,
			player.setAplRotation,
			player.setBonusStats,
			player.setRace,
			player.setProfessions,
			player.setConsumes,
			player.setBuffs,
			player.getParty()!.setBuffs,
			host.sim.raid.setBuffs,
		]) {
			expect(write).not.toHaveBeenCalled();
		}
		expect(player.setGearAsync).toHaveBeenCalledExactlyOnceWith(CURRENT_GEAR);
	});

	it('does not count Gear-mode combinations in Builds mode', async () => {
		const host = batchHost();

		await runBulkBatch(host);

		expect(host.sim.getBulkCombinationCount).not.toHaveBeenCalled();
		expect(bulkState(host.player).combinationsPending).toBe(false);
	});

	it('runs only the current encounter with power tools off, keeping the stored bundles and encounters for when they are back on', async () => {
		const host = batchHost({ powerTools: false, bundles: [ARMS_BUNDLE], encounters: [CURRENT_ENCOUNTER_REF, eref('Patchwerk', true), COUNCIL_REF] });
		answerWith(echo);

		await runBulkBatch(host);
		expect(sent().map(({ overrides }) => overrides)).toEqual([{ encounter: CURRENT, topResults: 5, rankingMetric: DPS }]);
		expect(bulkState(host.player)).toMatchObject({ encounters: { length: 3 }, bundles: [ARMS_BUNDLE] });

		vi.mocked(runCoreBulkSim).mockClear();
		patchSlice(host.player.sim.store, 'ui', { showPowerTools: true });
		await runBulkBatch(host);
		expect(sentEncounters()).toEqual([CURRENT, CURRENT, PATCHWERK, PATCHWERK, COUNCIL, COUNCIL]);
		expect(sentTalents()).toEqual([LIVE, ARMS, LIVE, ARMS, LIVE, ARMS]);
	});

	it('clears and writes only its own mode’s results, leaving the other mode’s results in place', async () => {
		const host = batchHost();
		const gearResults: BulkEncounterResults[] = [];
		patchBulkState(host.player, { gearResults });
		let whileRunning = bulkState(host.player);
		answerWith(() => {
			whileRunning = bulkState(host.player);
			return CORE_RESULT;
		});

		await runBulkBatch(host);
		await runBulkBatch(host);
		expect(whileRunning.gearResults).toBe(gearResults);
		expect(whileRunning.buildsResults).toBeNull();
		expect(bulkState(host.player).buildsResults).toHaveLength(1);

		const { buildsResults } = bulkState(host.player);
		setBulkMode(host.player, 'gear');
		await runBulkBatch(host);
		expect(whileRunning.buildsResults).toBe(buildsResults);
		expect(whileRunning.gearResults).toBeNull();
		expect(bulkState(host.player).buildsResults).toBe(buildsResults);
		expect(bulkState(host.player).gearResults).toHaveLength(1);
	});

	it.each([
		['is cancelled', cancelInFlight],
		['fails', () => Promise.reject(new Error('worker crashed'))],
	])('keeps the finished encounters when a later one %s part-way', async (_, end) => {
		const host = batchHost({ bundles: [ARMS_BUNDLE], encounters: [CURRENT_ENCOUNTER_REF, COUNCIL_REF] });
		answerWith(request => (sent().length === 4 ? end(host) : echo(request)));

		await runBulkBatch(host);

		expect(sent()).toHaveLength(4);
		expect(bulkState(host.player).buildsResults!.map(entry => entry.isCurrent)).toEqual([true]);
		expect(bulkState(host.player).isRunning).toBe(false);
	});

	it('leaves no results when the first encounter fails, and tracks the error beneath the generic message', async () => {
		const host = batchHost({ encounters: [CURRENT_ENCOUNTER_REF, COUNCIL_REF] });
		answerWith(() => Promise.reject(new Error('the bulk sim failed', { cause: new Error('memory access out of bounds') })));

		await runBulkBatch(host);

		expect(consoleError).toHaveBeenCalled();
		expect(bulkState(host.player).buildsResults).toBeNull();
		expect(trackSimOutcome).toHaveBeenCalledWith('simulate', 'batch_error', expect.any(Number), 'memory access out of bounds', expect.anything());
	});

	it('shows a refused run without the mark that keeps it out of the crash report', async () => {
		const host = batchHost({ encounters: [CURRENT_ENCOUNTER_REF] });
		const addToast = vi.spyOn(toastManager, 'add').mockReturnValue('');
		answerWith(() => Promise.reject(new Error('[USER_ERROR] A run needs iterations.')));

		await runBulkBatch(host);

		expect(addToast).toHaveBeenCalledWith({ variant: 'error', body: 'A run needs iterations.' });
		addToast.mockRestore();
	});

	it.each([
		['gear', 'gearMetric', 'gearResults'],
		['drops', 'dropsMetric', 'dropsResults'],
		['builds', 'buildsMetric', 'buildsResults'],
	] as const)(
		'asks every %s request to rank on its stored metric while the display settings offer it, else on DPS, and keeps it with the results',
		async (mode, field, results) => {
			const host = batchHost({ mode, bundles: [ARMS_BUNDLE], encounters: [CURRENT_ENCOUNTER_REF, COUNCIL_REF] });
			setDropsSources(host.player, [WARP_SPLINTER_KEY]);
			patchBulkState(host.player, { [field]: PrecisionMetric.PrecisionMetricTps });
			answerWith(echo);

			await runBulkBatch(host);
			expect(bulkState(host.player)[results]![0].results.metric).toBe(DPS);
			patchSlice(host.player.sim.store, 'ui', { showThreatMetrics: true });
			vi.mocked(runCoreBulkSim).mockClear();
			await runBulkBatch(host);

			expect(new Set(sent().map(({ overrides }) => overrides.rankingMetric))).toEqual(new Set([PrecisionMetric.PrecisionMetricTps]));
			expect(bulkState(host.player)[results]![0].results.metric).toBe(PrecisionMetric.PrecisionMetricTps);
			expect(bulkState(host.player)[field]).toBe(PrecisionMetric.PrecisionMetricTps);
		},
	);

	it('stores each mode’s metric apart, and loads them back on the next page load', () => {
		const host = batchHost({ mode: 'gear' });
		setRankingMetric(host.player, 'gear', PrecisionMetric.PrecisionMetricTps);
		setRankingMetric(host.player, 'builds', PrecisionMetric.PrecisionMetricTmi);
		setRankingMetric(host.player, 'drops', PrecisionMetric.PrecisionMetricHps);

		initBulk(host);

		expect(bulkState(host.player)).toMatchObject({
			gearMetric: PrecisionMetric.PrecisionMetricTps,
			buildsMetric: PrecisionMetric.PrecisionMetricTmi,
			dropsMetric: PrecisionMetric.PrecisionMetricHps,
		});
	});

	it('shows DPS for a stored metric number no metric has, and leaves the stored blob as it was', () => {
		const host = batchHost({ mode: 'gear' });
		const stored = BulkRankingMetrics.create({ gear: 99 as PrecisionMetric, builds: 99 as PrecisionMetric });
		storeBulkRankingMetrics(host.player, stored);

		initBulk(host);

		expect([rankingMetricOf(host, 'gear'), rankingMetricOf(host, 'builds')]).toEqual([DPS, DPS]);
		expect(loadStoredBulkRankingMetrics(host.player)).toEqual(stored);
	});

	it('ranks on a tank’s DTPS and a healer’s HPS only for such a spec with its metrics shown, and each mode on its own', () => {
		const host = batchHost({ mode: 'gear' });
		patchBulkState(host.player, { gearMetric: PrecisionMetric.PrecisionMetricDtps, dropsMetric: PrecisionMetric.PrecisionMetricHps });
		patchSlice(host.player.sim.store, 'ui', { showThreatMetrics: true, showHealingMetrics: true });
		const ranksOn = () => [rankingMetricOf(host, 'gear'), rankingMetricOf(host, 'drops'), rankingMetricOf(host, 'builds')];
		const spec = vi.spyOn(host.player, 'getPlayerSpec');

		expect(ranksOn()).toEqual([DPS, DPS, DPS]);
		spec.mockReturnValue(PlayerSpecs.ProtectionWarrior);
		expect(ranksOn()).toEqual([PrecisionMetric.PrecisionMetricDtps, DPS, DPS]);
		spec.mockReturnValue(PlayerSpecs.HealerPriest);
		expect(ranksOn()).toEqual([DPS, PrecisionMetric.PrecisionMetricHps, DPS]);
	});
});

const dropsHost = ({ sources = [WARP_SPLINTER_KEY], ...options }: BatchOptions & { sources?: string[] } = {}) => {
	const host = batchHost({ mode: 'drops', ...options });
	setDropsSources(host.player, sources);
	return host;
};
const dropsResults = (host: IndividualSimHost<any>) => bulkState(host.player).dropsResults![0].results;
/** The later phase's ring beside the chest. */
const listRing = (host: IndividualSimHost<any>) => patchSlice(host.player.sim.store, 'sim', { phase: 2 });

describe('a Drops batch', () => {
	it('runs as one request of explicit candidates, one new item each, ranked to the baseline at the default target, and ranks every row it returns', async () => {
		const host = dropsHost();
		listRing(host);
		answerWith(() => resultOf(pairedRow(CHEST_GEAR, 50, 0), pairedRow(RING_GEAR, -20, 1)));

		await runBulkBatch(host);

		expect(sent()).toHaveLength(1);
		const [{ overrides, bulkSettings, gearSets, reforgeConfig }] = sent();
		const { candidates, baselineGear, ...rest } = overrides;
		expect(rest).toEqual({
			encounter: CURRENT,
			rankToBaseline: true,
			topResults: 0,
			targetErrorPct: ROUND_DEFAULT_TARGET_ERROR_PCT,
			rankingMetric: DPS,
		});
		expect(specsOf(candidates!)).toEqual(specsOf([CHEST_GEAR, RING_GEAR]));
		expect([gearSets, reforgeConfig]).toEqual([[], undefined]);
		expect(bulkSettings).toMatchObject({ singleChange: true, items: [{ id: 102 }, { id: 103 }] });
		expect(dropsResults(host).chains.flat()).toHaveLength(3); // every row and the current gear
		expect(bulkState(host.player)).toMatchObject({ gearResults: null, dropsRunSources: [WARP_SPLINTER_KEY] });

		// With no gem optimizer the baseline is the worn gear as it is.
		expect(baselineGear).toBe(CURRENT_GEAR);
		expect(optimizer.suggestGems).not.toHaveBeenCalled();
		expect(dropsResults(host).baselineGems).toBe('worn');
	});

	it('compares with the worn gear in the gems the optimizer picks, makes the drops’ sets on it, and leaves the worn gear alone', async () => {
		const host = dropsHost({ gems: true });
		patchBulkState(host.player, { statConstraints: [HIT_FLOOR] });
		answerWith(() => resultOf(pairedRow(wearing(REGEMMED, 102), 50)));

		await runBulkBatch(host);

		expect(optimizer.suggestGems).toHaveBeenCalledExactlyOnceWith(
			host.player.sim,
			host.player,
			expect.objectContaining({ gear: CURRENT_GEAR, statConstraints: [HIT_FLOOR] }),
		);
		const [{ overrides, bulkSettings, reforgeConfig }] = sent();
		expect(overrides.baselineGear).toBe(REGEMMED);
		expect(specsOf(overrides.candidates!)).toEqual(specsOf([wearing(REGEMMED, 102)]));
		expect(bulkSettings!.statConstraints).toEqual([HIT_FLOOR]);
		expect(reforgeConfig).toMatchObject({ gear: CURRENT_GEAR });

		const { originalGearResults, currentGear, baselineGems } = dropsResults(host);
		expect([originalGearResults.gear, currentGear, baselineGems]).toEqual([REGEMMED, CURRENT_GEAR, 'regemmed']);
		expect(bulkState(host.player).runGear).toBe(CURRENT_GEAR);
		expect(host.player.setGear).not.toHaveBeenCalled();
		expect(host.player.setGearAsync).toHaveBeenCalledExactlyOnceWith(CURRENT_GEAR);
	});

	it.each([
		['regemmed_unconstrained', () => optimizer.suggestGems.mockResolvedValueOnce(null), REGEMMED],
		['failed', () => optimizer.suggestGems.mockRejectedValue(new Error('timed out')), CURRENT_GEAR],
	] as const)('says its baseline is %s when the optimizer had to fall back to it', async (gems, mockSolve, baseline) => {
		const host = dropsHost({ gems: true });
		patchBulkState(host.player, { statConstraints: [HIT_FLOOR] });
		mockSolve();

		await runBulkBatch(host);

		expect(sent()[0].overrides.baselineGear).toBe(baseline);
		expect(dropsResults(host)).toMatchObject({ baselineGems: gems, originalGearResults: { gear: baseline } });
	});

	it('sends nothing when it is cancelled while the baseline is solved, and puts the worn gear back', async () => {
		const host = dropsHost({ gems: true });
		optimizer.suggestGems.mockImplementation(async () => {
			await Promise.resolve();
			await cancelBulkBatch(host);
			throw new Error('Gem optimizer aborted.');
		});

		await runBulkBatch(host);

		expect(sent()).toEqual([]);
		expect(host.sim.getBulkCandidates).not.toHaveBeenCalled();
		expect(host.reforger!.abortReforgeOptimization).toHaveBeenCalled();
		expect(bulkState(host.player)).toMatchObject({ isRunning: false, dropsResults: null });
		expect(host.player.setGearAsync).toHaveBeenCalledExactlyOnceWith(CURRENT_GEAR);
	});

	it('takes the gear a run starts on as its baseline, an item just equipped among it, and puts that gear back', async () => {
		const host = dropsHost();
		vi.spyOn(host.player, 'getGear').mockReturnValue(CHEST_GEAR);

		await runBulkBatch(host);

		// The one item of the source is worn, so there is nothing to compare.
		expect(host.sim.getBulkCandidates).not.toHaveBeenCalled();
		expect(sent()[0].overrides).toMatchObject({ candidates: [], baselineGear: CHEST_GEAR });
		expect(bulkState(host.player).runGear).toBe(CHEST_GEAR);
		expect(host.player.setGearAsync).toHaveBeenLastCalledWith(CHEST_GEAR);
	});

	it.each([
		[true, 0.35],
		[false, ROUND_DEFAULT_TARGET_ERROR_PCT],
	])('runs a stored Drops at the stored target with power tools %s, else at the default one', async (powerTools, target) => {
		const host = dropsHost({ powerTools });
		setDropsTarget(host.player, 0.35);

		await runBulkBatch(host);

		expect(sent()[0].overrides.targetErrorPct).toBe(target);
		expect(bulkState(host.player).dropsResults).toHaveLength(1);
	});

	it('goes through the gems, the constraints, the comparison and the combined upgrades, never back', async () => {
		const host = dropsHost({ gems: true });
		listRing(host);
		setDropsCombinedGain(host.player, true);
		patchBulkState(host.player, { statConstraints: [HIT_FLOOR] });
		const seen: string[] = [];
		const record = () => {
			const { phases, running, progress } = steps(host).drops!;
			seen.push(`${phases[running]} ${progress}`);
		};
		optimizer.suggestGems.mockImplementation(async () => {
			record();
			return REGEMMED;
		});
		answerWith(({ context, overrides }) => {
			const tick = (rankingStep: BulkRankingStep, completed: number, total: number, totalSims = 0) => {
				context.setSimProgress(ProgressMetrics.create({ rankingStep, completedIterations: completed, totalIterations: total, totalSims }), 'title', 0);
				record();
			};
			tick(BulkRankingStep.BulkRankingStepReforge, 1, 4);
			context.setConstraintsProgress!(1, 2);
			record();
			tick(BulkRankingStep.BulkRankingStepSort, 10_000, 20_000, 3);
			return resultOf(...overrides.candidates!.map((gear, index) => pairedRow(gear, 50, index)));
		});

		await runBulkBatch(host);

		// The combined sets' own gems and constraints are inside their step, which only their ranking fills.
		expect(seen).toEqual(['gems 0', 'gems 0.25', 'constraints 0.5', 'compare 0.5', 'combined 0', 'combined 0', 'combined 0.5']);
		expect(steps(host).drops!.phases).toEqual(['gems', 'constraints', 'compare', 'combined']);
	});

	it('lists only the comparison without the gem optimizer, constraints and the combined upgrades', async () => {
		const host = dropsHost();
		await runBulkBatch(host);
		expect(steps(host).drops!.phases).toEqual(['compare']);
	});
});

describe('the Drops combined gain', () => {
	const MAIN_RESULT = resultOf(pairedRow(CHEST_GEAR, 50, 0), pairedRow(RING_GEAR, 30, 1));
	const COMBINED_BASELINE = metrics(1003);
	// The set's paired difference, 37, is neither the single gains' sum nor its average's gap to this request's baseline.
	const combinedResult = ({ overrides }: ReturnType<typeof sentOf>): CoreResult => ({
		...resultOf(...overrides.candidates!.map((gear, index) => ({ ...pairedRow(gear, 37, index), dpsMetrics: metrics(1100) }))),
		referenceDpsMetrics: COMBINED_BASELINE,
	});
	/** The first request of a run gives `main`, and the one after it `combined`. */
	const answerRun = (main: CoreResult, combined: (request: ReturnType<typeof sentOf>) => CoreResult | Promise<CoreResult> = combinedResult) => {
		let first = true;
		return answerWith(request => {
			if (!first) return combined(request);
			first = false;
			return main;
		});
	};
	const combinedHost = (options: Parameters<typeof dropsHost>[0] = {}) => {
		const host = dropsHost(options);
		listRing(host);
		setDropsCombinedGain(host.player, true);
		return host;
	};
	const SET = { itemIds: [102, 103], leftOutIds: [], gain: 37, margin: ROUND_Z95, baselineAvg: 1003 };

	it('is off until set, and a run then sends the one Drops request', async () => {
		const host = dropsHost();
		listRing(host);
		answerRun(MAIN_RESULT);

		await runBulkBatch(host);

		expect(sent()).toHaveLength(1);
		expect(bulkState(host.player).dropsCombined).toBeNull();
	});

	it('sims a card’s upgrades together in one more request that shows every set at the Drops target, reading the gain from its own baseline', async () => {
		const host = combinedHost();
		setDropsTarget(host.player, 0.35);
		answerRun(MAIN_RESULT);

		await runBulkBatch(host);

		expect(sent()).toHaveLength(2);
		const { overrides, bulkSettings } = sent()[1];
		const { candidates, ...rest } = overrides;
		expect(bulkSettings).toEqual(BulkSettings.create());
		expect(rest).toEqual({
			encounter: CURRENT,
			rankToBaseline: true,
			topResults: 0,
			targetErrorPct: 0.35,
			rankingMetric: DPS,
			baselineGear: CURRENT_GEAR,
		});
		expect(specsOf(candidates!)).toEqual(specsOf([wearing(CURRENT_GEAR, 102, 103)]));
		expect(bulkState(host.player).dropsCombined).toEqual(new Map([[WARP_SPLINTER_KEY, SET]]));
		expect(bulkState(host.player).dropsResults).toHaveLength(1);
	});

	it('keeps the run’s regemmed baseline, gem settings and stat constraints, and says so of a set the constraints drop', async () => {
		const host = combinedHost({ gems: true });
		patchBulkState(host.player, { statConstraints: [HIT_FLOOR] });
		answerRun(resultOf(pairedRow(wearing(REGEMMED, 102), 50, 0), pairedRow(wearing(REGEMMED, 103), 30, 1)), () => ({
			...CORE_RESULT,
			skippedByConstraints: 1,
			checkedByConstraints: 1,
		}));

		await runBulkBatch(host);

		const [main, combined] = sent();
		expect(combined.overrides.baselineGear).toBe(REGEMMED);
		expect(combined.reforgeConfig).toEqual(main.reforgeConfig);
		expect(combined.bulkSettings).toEqual(BulkSettings.create({ statConstraints: [HIT_FLOOR] }));
		expect(optimizer.suggestGems).toHaveBeenCalledTimes(1);
		expect(bulkState(host.player).dropsCombined!.get(WARP_SPLINTER_KEY)).toMatchObject({ itemIds: [102, 103], failsConstraints: true });
	});

	it('reads the combined request as the batch’s second step on the bar', async () => {
		const host = combinedHost();
		const bars: string[] = [];
		answerRun(MAIN_RESULT, request => {
			request.context.setSimProgress(ProgressMetrics.create({ completedIterations: 2_500, totalIterations: 10_000, totalSims: 2 }), 'title', 0);
			const { current, total, readout, steps } = bulkProgress(host.player)!;
			bars.push(`${steps.running}: ${Math.ceil(current!)}/${total} ${readout}`);
			return combinedResult(request);
		});

		await runBulkBatch(host);

		// The Drops request is the first of two steps, and the one set is a quarter through.
		expect(bars).toEqual(['1: 625/1000 62%']);
	});

	it('keeps the run’s results and restores the gear when the combined request is cancelled, and a new run clears the sets', async () => {
		const host = combinedHost();
		answerRun(MAIN_RESULT);
		await runBulkBatch(host);
		expect(bulkState(host.player).dropsCombined).not.toBeNull();

		let combinedWhileRunning: unknown;
		answerRun(MAIN_RESULT, () => {
			combinedWhileRunning = bulkState(host.player).dropsCombined;
			return cancelInFlight(host);
		});
		await runBulkBatch(host);

		expect(combinedWhileRunning).toBeNull();
		expect(sent()).toHaveLength(2);
		expect(bulkState(host.player)).toMatchObject({ dropsResults: { length: 1 }, dropsCombined: null, isRunning: false });
		expect(host.player.setGearAsync).toHaveBeenLastCalledWith(CURRENT_GEAR);
	});

	it('skips the combined request when no card has two upgrades, and still ends the bar', async () => {
		const host = combinedHost();
		answerWith(({ context }) => {
			context.setSimProgress(ProgressMetrics.create({ completedIterations: 1, totalIterations: 2, totalSims: 3 }), 'title', 0);
			return resultOf(pairedRow(CHEST_GEAR, 50, 0));
		});

		await runBulkBatch(host);

		expect(sent()).toHaveLength(1);
		expect(bulkState(host.player).dropsCombined).toBeNull();
		expect(bulkProgress(host.player)).toMatchObject({ current: 1000, total: 1000 });
	});
});

describe('the Drops count', () => {
	const lastCount = (host: IndividualSimHost<any>) => vi.mocked(host.sim.getBulkCombinationCount).mock.calls.at(-1)![0];

	// The batch's settings as stored, so `initBulk` loads them. It reseeds the slice.
	const initedHost = async () => {
		const host = dropsHost();
		setBulkMode(host.player, 'drops');
		initBulk(host);
		await vi.waitFor(() => expect(itemIds(lastCount(host))).toEqual([102]));
		return host;
	};

	it('counts the Drops settings in Drops and Gear’s in Gear, recounting on a switch', async () => {
		const host = await initedHost();
		expect(lastCount(host).singleChange).toBe(true);

		setBulkMode(host.player, 'gear');
		await vi.waitFor(() => expect(lastCount(host).singleChange).toBe(false));

		setBulkMode(host.player, 'drops');
		await vi.waitFor(() => expect(lastCount(host).singleChange).toBe(true));
	});

	it('keeps the stored Drops selection when a setting changes before the sim is ready', () => {
		const host = dropsHost();
		initBulk(host);

		setDropsCombinedGain(host.player, true);

		expect(loadStoredBulkDropsSettings(host.player)).toMatchObject({ dropsSources: [WARP_SPLINTER_KEY], dropsCombinedGain: true });
	});

	it('recounts with the enchants of a preset ticked in Gear, and at another target', async () => {
		const host = await initedHost();
		saveEnchantPreset(host.player, { name: 'Agility', slots: [{ slot: ItemSlot.ItemSlotBack, effectIds: [CLOAK_AGILITY.effectId] }] });
		setEnchantPresetChecked(host.player, 'Agility', true);
		await vi.waitFor(() =>
			expect(lastCount(host).enchants).toEqual([BulkEnchantSlotOptions.create({ slot: ItemSlot.ItemSlotBack, effectIds: [CLOAK_AGILITY.effectId] })]),
		);

		const counted = vi.mocked(host.sim.getBulkCombinationCount).mock.calls.length;
		const key = bulkState(host.player).dropsCurrentKey;
		setDropsTarget(host.player, 0.5);
		await vi.waitFor(() => expect(vi.mocked(host.sim.getBulkCombinationCount).mock.calls.length).toBeGreaterThan(counted));
		expect(bulkState(host.player).dropsCurrentKey).not.toBe(key);
	});

	it('recounts when the phase, the race or the gear changes', async () => {
		const host = await initedHost();
		const { store } = host.player.sim;

		listRing(host);
		await vi.waitFor(() => expect(itemIds(lastCount(host))).toEqual([102, 103]));

		patchKeyed(store, 'players', host.player.storeKey, { race: Race.RaceOrc }, ['race']);
		expect(host.player.getFaction()).toBe(Faction.Horde);
		await vi.waitFor(() => expect(itemIds(lastCount(host))).toEqual([102, 103, 104]));

		// The chest goes on: worn, it is no longer sent.
		Object.assign(host.player, { getGear: () => CHEST_GEAR });
		patchKeyed(store, 'players', host.player.storeKey, {}, ['gear']);
		await vi.waitFor(() => expect(itemIds(lastCount(host))).toEqual([103, 104]));
	});
});

describe('a Drops batch with the cache on', () => {
	let restoreRelease: () => void;

	beforeEach(() => {
		cached.clear();
		vi.stubEnv('PROD', true);
		vi.stubEnv('MODE', 'production');
		restoreRelease = withRelease(RELEASE);
	});

	afterEach(() => {
		restoreRelease();
		vi.unstubAllEnvs();
	});

	const OTHER_METRICS = [
		BulkMetricResult.create({
			metric: PrecisionMetric.PrecisionMetricTps,
			distribution: { avg: 2100, stdev: 8, aggregatorData: { n: 300, sumSq: 16 } },
			pairedErrorToBaseline: 2,
			pairedDiffToBaseline: 90,
		}),
	];
	const measured = (gear: Gear, gain: number, tieGroup: number, otherMetrics: BulkMetricResult[] = []) => ({
		...pairedRow(gear, gain),
		dpsMetrics: { ...metrics(1000 + gain, 4), aggregatorData: { n: 300, sumSq: 9 } } as CoreResult['referenceDpsMetrics'],
		tieGroup,
		otherMetrics,
	});
	const ROWS = new Map([
		[102, measured(CHEST_GEAR, 48, 1, OTHER_METRICS)],
		[103, measured(RING_GEAR, -11, 2)],
	]);
	/** Each candidate's row, by the item it holds. An id in `none` made no candidate the sim gave a row for. */
	const answerRows = (none: readonly number[] = []) =>
		answerWith(({ overrides }) =>
			resultOf(
				...overrides.candidates!.flatMap(gear =>
					[...ROWS].filter(([id]) => !none.includes(id) && gear.asArray().some(item => item?.id === id)).map(([, row]) => ({ ...row, gear })),
				),
			),
		);
	const sentItems = () => sent().map(({ bulkSettings }) => itemIds(bulkSettings));
	const rowOf = (host: IndividualSimHost<any>, gear: Gear) =>
		dropsResults(host)
			.chains.flat()
			.find(row => getGearIdentityKey(row.gear.asSpec()) === getGearIdentityKey(gear.asSpec()));

	it('sims only the selected items it holds no rows for, and ranks the held rows with their own numbers and no tie to another run’s rows', async () => {
		const host = dropsHost();
		answerRows();
		await runBulkBatch(host);
		listRing(host);

		await runBulkBatch(host);

		expect(sentItems()).toEqual([[102], [103]]);
		expect(dropsResults(host).chains.flat()).toHaveLength(3);
		const chest = rowOf(host, CHEST_GEAR)!;
		expect(chest).toMatchObject({
			pairedErrorToBaseline: 1,
			pairedDiffToBaseline: 48,
			dpsMetrics: { avg: 1048, stdev: 4, aggregatorData: { n: 300, sumSq: 9 } },
		});
		expect(chest.otherMetrics).toEqual(OTHER_METRICS);
		expect(chest.tieGroup).toBeUndefined();
		expect(rowOf(host, RING_GEAR)!.tieGroup).toBe(2);
	});

	it('sims the baseline alone on an empty candidate list when it holds every selected item, one that made no candidate among them', async () => {
		const host = dropsHost({ gems: true });
		listRing(host);
		answerRows([103]);
		await runBulkBatch(host);

		await runBulkBatch(host);

		expect(sentItems()).toEqual([[102, 103], []]);
		expect(sent()[1].overrides.candidates).toEqual([]);
		expect(host.sim.getBulkCandidates).toHaveBeenCalledTimes(1);
		expect(rowOf(host, CHEST_GEAR)).toMatchObject({ pairedDiffToBaseline: 48 });
	});

	it('takes a row measured on another baseline as not held', async () => {
		const host = dropsHost({ gems: true });
		answerRows();
		await runBulkBatch(host);
		optimizer.suggestGems.mockRejectedValue(new Error('timed out'));

		await runBulkBatch(host);

		expect(sentItems()).toEqual([[102], [102]]);
		expect(dropsResults(host).baselineGems).toBe('failed');
	});

	it.each([
		['encounter', (host: IndividualSimHost<any>) => void (host.sim.encounter.toProto = () => Encounter.clone(COUNCIL))],
		['Drops target', (host: IndividualSimHost<any>) => setDropsTarget(host.player, 0.35)],
		[
			'enchant pool',
			(host: IndividualSimHost<any>) => {
				saveEnchantPreset(host.player, { name: 'Agility', slots: [{ slot: ItemSlot.ItemSlotBack, effectIds: [CLOAK_AGILITY.effectId] }] });
				setEnchantPresetChecked(host.player, 'Agility', true);
			},
		],
		['set of stat constraints', (host: IndividualSimHost<any>) => patchBulkState(host.player, { statConstraints: [HIT_FLOOR] })],
	])('sims every selected item again on another %s', async (_, change) => {
		const host = dropsHost();
		answerRows();
		await runBulkBatch(host);

		change(host);
		await runBulkBatch(host);

		expect(sentItems()).toEqual([[102], [102]]);
	});

	it('builds the combined sets from the held rows, and sends and stores the combined request past the cache', async () => {
		const host = dropsHost();
		listRing(host);
		setDropsCombinedGain(host.player, true);
		answerWith(({ overrides }) => resultOf(...overrides.candidates!.map((gear, index) => pairedRow(gear, 70, index))));
		await runBulkBatch(host);
		const stored = [...cached.keys()];

		await runBulkBatch(host);

		// Each run's Drops request, the second with every selected item held, then its combined request with its one set.
		expect(sent().map(({ overrides }) => overrides.candidates!.length)).toEqual([2, 1, 0, 1]);
		expect(bulkState(host.player).dropsCombined!.get(WARP_SPLINTER_KEY)).toMatchObject({ itemIds: [102, 103], gain: 70 });
		expect(stored).toHaveLength(2);
		expect([...cached.keys()]).toEqual(stored);
	});

	it.each([
		['on', true],
		['off', false],
	])('leaves the count’s key equal to the run’s key after a run, with the cache %s', async (_, on) => {
		if (!on) vi.stubEnv('PROD', false);
		const host = dropsHost();

		await runBulkBatch(host);

		const { dropsRunKey, dropsCurrentKey } = bulkState(host.player);
		expect(dropsRunKey).not.toBeNull();
		expect(dropsCurrentKey).toBe(dropsRunKey);
	});

	it('stores nothing from a cancelled or failed run', async () => {
		const host = dropsHost();
		answerWith(() => cancelInFlight(host));
		await runBulkBatch(host);
		answerWith(() => Promise.reject(new Error('boom')));
		await runBulkBatch(host);

		expect(cached.size).toBe(0);
	});

	it('counts the candidates it holds no rows for apart from the rows it holds, and runs with every selected item held while it holds a row', async () => {
		const host = dropsHost();
		listRing(host);
		answerRows([103]);
		await refreshBulkCombinations(host);
		expect(bulkState(host.player)).toMatchObject({ combinations: 2, dropsCached: 0 });

		await runBulkBatch(host);

		// The ring made no row: held with none, it counts as neither.
		expect(bulkState(host.player)).toMatchObject({ combinations: 0, dropsCached: 1 });
		expect(canRunDropsBatch(bulkState(host.player), 2, 100, 1_000_000)).toBe(true);
		patchBulkState(host.player, { dropsCached: 0 });
		expect(canRunDropsBatch(bulkState(host.player), 2, 100, 1_000_000)).toBe(false);
	});
});
