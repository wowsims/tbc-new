import { BulkEnchantSlotOptions, PrecisionMetric } from '@generated/proto/api';
import { APLListItem, APLRotation, APLRotation_Type as APLRotationType } from '@generated/proto/apl';
import { Encounter, type EquipmentSpec, HandType, ItemSlot, ItemType, Target } from '@generated/proto/common';
import {
	BulkBuildBundle,
	BulkEnchantPreset,
	BulkEncounterRef,
	BulkGearSetRef,
	BulkRotationRef,
	BulkTalentRef,
	BulkTopResults,
	SavedEncounter,
	SavedGearSet,
	SavedRotation,
	SavedTalents,
	type UIEnchant,
} from '@generated/proto/ui';
import i18n from '@i18n/config';
import { BulkSimItemSlot } from '@sim/bulk/constants_auto_gen';
import { SimHostProvider } from '@sim/context/SimHostContext';
import type { Player } from '@sim/player/player';
import type { PlayerSpec } from '@sim/player/player_spec';
import { PlayerSpecs } from '@sim/player/specs';
import type { PresetEncounter } from '@sim/presets/types';
import { Gear } from '@sim/proto/gear';
import { getGearIdentityKey } from '@sim/proto/items';
import { Stats } from '@sim/proto/stats';
import {
	bulkState,
	loadStoredBulkDropsSettings,
	loadStoredBulkRankingMetrics,
	loadStoredBulkTopResults,
	patchBulkState,
	seedBulkSettings,
} from '@sim/settings/bulk_settings';
import { type BulkMode, createSimStore, patchKeyed, patchSlice, PLAYER_FIELDS, seedKeyed, zeroVersions } from '@sim/state/sim_store';
import { ROUND_DEFAULT_TARGET_ERROR_PCT } from '@sim/wasm/rounds_constants_auto_gen';
import { memoryEnv } from '@testing/sim/memory_env';
import { makeEquippedItem } from '@testing/storybook/fixtures/gear';
import { makeUIEnchant } from '@testing/storybook/fixtures/protos';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import english from '../../../../../assets/locales/en/translation.json';
import { BulkBuildsProvider } from '../../context/BulkBuildsContext';
import { DropsSetupProvider } from '../../context/DropsSetupContext';
import { setBulkCurrentBundleChecked } from '../../model/builds/bundles';
import { setBulkEnchantPickChecked } from '../../model/builds/enchant_picks';
import { CURRENT_ENCOUNTER_REF, setBulkEncounterChecked } from '../../model/builds/encounters';
import { setBulkFrozenItem } from '../../model/gear/settings';
import { BuildBundles } from '../BuildBundles';
import type { BulkSettingsDock } from './BulkSettings';

const limits = vi.hoisted(() => ({ iterations: null as number | null }));

// Until the sim is ready the harness's `sim.db` is null, as the real one is. `setReady` lands it.
const init = vi.hoisted(() => ({ ready: true, listeners: new Set<() => void>() }));
vi.mock('@sim/hooks/useSimReady', async () => {
	const { useSyncExternalStore } = await import('react');
	const subscribe = (listener: () => void) => {
		init.listeners.add(listener);
		return () => init.listeners.delete(listener);
	};
	return { useSimReady: () => useSyncExternalStore(subscribe, () => init.ready) };
});
const setReady = () => {
	init.ready = true;
	init.listeners.forEach(listener => listener());
};

vi.mock('@sim/bulk/utils', async () => {
	const actual = await vi.importActual<typeof import('@sim/bulk/utils')>('@sim/bulk/utils');
	return { ...actual, getBulkPlayerCanDualWield: () => true, getBulkFreezeWeaponTypes: () => [] };
});
const reforgePanelProps = vi.fn();
vi.mock('@features/reforge/components/ReforgePanel', () => ({
	ReforgeSettingsPanel: (props: Record<string, unknown>) => {
		reforgePanelProps(props);
		return <div data-testid="reforge-settings-body" />;
	},
}));
vi.mock('../../model/run/run', () => ({ runBulkBatch: vi.fn() }));
// The Drops selection comes off the database and the live gear, which the stub host has none of. The card reads only
// the count.
const drops = vi.hoisted(() => ({ selectedIds: [] as number[], selectedKeys: [] as string[] }));
vi.mock('../../hooks/useDropsSetupRead', () => ({
	useDropsSetupRead: () => ({
		list: { items: drops.selectedIds.map(id => ({ item: { id }, excluded: false, worn: false })) },
		selectedKeys: new Set(drops.selectedKeys),
	}),
}));
// An encounter option's hover card reads the display metrics and zones off a full sim, which the stub host has none of.
vi.mock('@features/encounter/components/EncounterCard', () => ({ ConnectedEncounterCard: () => null }));
// The stub host has none of the raid and player getters the live settings are read from.
vi.mock('@features/settings/hooks/useCurrentSettings', () => ({ useCurrentSettings: () => null }));
// A worn item's icon and tooltip load the item database, which no test serves.
vi.mock('../BulkGearStrip', () => ({ BulkGearStrip: () => <div data-testid="bulk-gear-strip" /> }));
// Passing the web limit takes some hundred candidates in one run, so the warning case sets a limit of its own.
vi.mock('../../model/run/limits', async () => {
	const actual = await vi.importActual<typeof import('../../model/run/limits')>('../../model/run/limits');
	return { ...actual, bulkIterationsLimit: (isNative: boolean | undefined) => limits.iterations ?? actual.bulkIterationsLimit(isNative) };
});

const { BulkSettings } = await import('./BulkSettings');

// No i18n mock: the card shows the real copy, and the test setup loads no locale, so this suite loads the English one.
beforeAll(() => {
	i18n.addResourceBundle('en', 'translation', english, true, true);
});
afterAll(() => {
	i18n.removeResourceBundle('en', 'translation');
});

// Base UI's select opens and picks on the press and release, not on a bare click.
const press = (element: Element) =>
	act(async () => {
		fireEvent.pointerDown(element, { pointerType: 'mouse', button: 0 });
		fireEvent.mouseDown(element, { button: 0 });
		fireEvent.pointerUp(element, { pointerType: 'mouse', button: 0 });
		fireEvent.mouseUp(element, { button: 0 });
		fireEvent.click(element, { button: 0 });
		await new Promise(resolve => requestAnimationFrame(resolve));
	});

const STORE_KEY = 5;
const KEYS = {
	gear: 'test-saved-gear',
	encounters: 'test-saved-encounters',
	settings: 'test-saved-settings',
	talents: 'test-saved-talents',
	rotations: 'test-saved-rotations',
};
const LIVE = '30305001302';
const ARMS = '3030500130';

const CLOAK_AGILITY = makeUIEnchant({ effectId: 849, name: 'Cloak agility', type: ItemType.ItemTypeBack });
const CLOAK_ARMOR = makeUIEnchant({ effectId: 884, name: 'Cloak armor', type: ItemType.ItemTypeBack });
const BACK_ENCHANTS = (slot: ItemSlot) => (slot === ItemSlot.ItemSlotBack ? [CLOAK_AGILITY, CLOAK_ARMOR] : []);

const cloak = (enchant?: UIEnchant) => makeEquippedItem({ item: { id: 101, type: ItemType.ItemTypeBack, unique: false }, enchant });
const chest = (id: number) => makeEquippedItem({ item: { id, type: ItemType.ItemTypeChest, unique: false } });
const RING = makeEquippedItem({ item: { id: 102, type: ItemType.ItemTypeFinger, unique: false } });
const TWO_HANDER = makeEquippedItem({ item: { id: 104, handType: HandType.HandTypeTwoHand, unique: false } });

// The current gear already wears the Agility cloak enchant. The sets wear none.
const CURRENT_GEAR = new Gear({ [ItemSlot.ItemSlotBack]: cloak(CLOAK_AGILITY), [ItemSlot.ItemSlotFinger1]: RING });
const RAID_GEAR = new Gear({ [ItemSlot.ItemSlotBack]: cloak(), [ItemSlot.ItemSlotChest]: chest(103) });
const DUNGEON_GEAR = new Gear({ [ItemSlot.ItemSlotBack]: cloak(), [ItemSlot.ItemSlotChest]: chest(105) });
const TWO_HAND_GEAR = new Gear({ [ItemSlot.ItemSlotBack]: cloak(), [ItemSlot.ItemSlotMainHand]: TWO_HANDER });
const KNOWN_GEAR = [CURRENT_GEAR, RAID_GEAR, DUNGEON_GEAR, TWO_HAND_GEAR];

const enchantPreset = (name: string, effectIds: number[]) =>
	BulkEnchantPreset.create({ name, slots: [BulkEnchantSlotOptions.create({ slot: ItemSlot.ItemSlotBack, effectIds })] });

const LIVE_ROTATION = APLRotation.create({ type: APLRotationType.TypeAPL, priorityList: [APLListItem.create({ notes: 'live' })] });

// As the player's resolver: an APL goes as it is, and a Simple pick generates its list by whether the gear holds a weapon.
const resolve = ({ gear, rotation }: { talentsString: string; gear: Gear; rotation: APLRotation }) =>
	rotation.type === APLRotationType.TypeSimple
		? APLRotation.create({ priorityList: [APLListItem.create({ notes: gear.getEquippedItem(ItemSlot.ItemSlotMainHand) ? 'two-hand' : 'no weapon' })] })
		: rotation;

const PRESETS = {
	gear: [
		{ name: 'Raid', gear: RAID_GEAR.asSpec() },
		{ name: 'Two-hand', gear: TWO_HAND_GEAR.asSpec() },
	],
	encounters: [],
	talents: [{ name: 'Arms', data: SavedTalents.create({ talentsString: ARMS }) }],
	rotations: [{ name: 'Simple', rotation: SavedRotation.create({ rotation: APLRotation.create({ type: APLRotationType.TypeSimple }) }) }],
};

const SAVED: Record<keyof typeof KEYS, Record<string, unknown>> = {
	gear: {
		'Raid copy': SavedGearSet.toJson(SavedGearSet.create({ gear: RAID_GEAR.asSpec() })),
		Dungeon: SavedGearSet.toJson(SavedGearSet.create({ gear: DUNGEON_GEAR.asSpec() })),
	},
	encounters: { Council: SavedEncounter.toJson(SavedEncounter.create({ encounter: Encounter.create({ duration: 90, targets: [Target.create()] }) })) },
	settings: {},
	talents: {},
	rotations: { 'Live copy': SavedRotation.toJson(SavedRotation.create({ rotation: LIVE_ROTATION })) },
};

const COUNCIL = BulkEncounterRef.create({ name: 'Council' });

const gearSet = (name: string, preset: boolean) => BulkGearSetRef.create({ name, preset });

// The gear set alone, its other parts current.
const gearSetBundle = (name: string, preset: boolean) => BulkBuildBundle.create({ gearSet: gearSet(name, preset), checked: true });

const ARMS_SIMPLE_RAID = BulkBuildBundle.create({
	gearSet: gearSet('Raid', true),
	talents: BulkTalentRef.create({ name: 'Arms', preset: true }),
	rotation: BulkRotationRef.create({ name: 'Simple', preset: true }),
	checked: true,
});

interface MountOptions {
	powerTools?: boolean;
	mode?: BulkMode;
	combinations?: number;
	bundles?: BulkBuildBundle[];
	buildEnchantPresets?: string[];
	encounters?: BulkEncounterRef[];
	buildBundles?: boolean;
	encounterPresets?: PresetEncounter[];
	savedEncounters?: Record<string, unknown>;
	dock?: BulkSettingsDock;
	playerSpec?: PlayerSpec<any>;
	reforger?: object | null;
	gear?: Gear;
	getEnchants?: (slot: ItemSlot) => UIEnchant[];
	enchantPresets?: BulkEnchantPreset[];
}

const lookupEquipmentSpec = (spec: EquipmentSpec) => KNOWN_GEAR.find(known => getGearIdentityKey(known.asSpec()) === getGearIdentityKey(spec)) ?? new Gear({});

const mount = ({
	powerTools = true,
	mode = 'gear',
	combinations = 0,
	bundles = [],
	buildEnchantPresets = [],
	encounters = [CURRENT_ENCOUNTER_REF],
	buildBundles = false,
	encounterPresets = [],
	savedEncounters = SAVED.encounters,
	dock,
	playerSpec = PlayerSpecs.DpsWarrior,
	reforger = null,
	gear = CURRENT_GEAR,
	getEnchants = BACK_ENCHANTS,
	enchantPresets = [enchantPreset('Agility', [CLOAK_AGILITY.effectId]), enchantPreset('Cloaks', [CLOAK_AGILITY.effectId, CLOAK_ARMOR.effectId])],
}: MountOptions = {}) => {
	for (const [kind, key] of Object.entries(KEYS)) localStorage.setItem(key, JSON.stringify(SAVED[kind as keyof typeof KEYS]));
	localStorage.setItem(KEYS.encounters, JSON.stringify(savedEncounters));
	const store = createSimStore();
	patchSlice(store, 'encounter', { duration: 180, durationVariation: 5, targets: [Target.create()] });
	patchSlice(store, 'ui', { showPowerTools: powerTools });
	seedKeyed(store, 'players', STORE_KEY, {
		gear,
		bonusStats: new Stats(),
		talentsString: LIVE,
		profession1: 0,
		profession2: 0,
		v: zeroVersions(PLAYER_FIELDS),
	} as never);
	const db = { getEnchants, lookupEquipmentSpec };
	const player = {
		sim: {
			store,
			isNative: false,
			env: memoryEnv(),
			encounter: { fromProto: vi.fn() },
			get db() {
				return init.ready ? db : null;
			},
			getShowDamageMetrics: () => store.getState().ui.showDamageMetrics,
			getShowHealingMetrics: () => store.getState().ui.showHealingMetrics,
			getShowThreatMetrics: () => store.getState().ui.showThreatMetrics,
			raid: { getPlayer: () => ({ playerSpec }) },
		},
		storeKey: STORE_KEY,
		getGear: () => gear,
		getPlayerSpec: () => playerSpec,
		getClass: () => playerSpec.classID,
		aplRotation: LIVE_ROTATION,
		getResolvedAplRotationForBuild: resolve,
	} as unknown as Player<any>;
	seedBulkSettings(player);
	patchBulkState(player, {
		mode,
		combinations,
		bundles,
		enchantPresets,
		buildEnchantPresets,
		encounters,
	});
	const host = {
		player,
		sim: player.sim,
		reforger,
		reforgeOptions: null,
		individualConfig: { presets: { ...PRESETS, encounters: encounterPresets } },
		getStorageKey: (key: string) => `test-${key}`,
		getSavedGearStorageKey: () => KEYS.gear,
		getSavedEncounterStorageKey: () => KEYS.encounters,
		getSavedSettingsStorageKey: () => KEYS.settings,
		getSavedTalentsStorageKey: () => KEYS.talents,
		getSavedRotationStorageKey: () => KEYS.rotations,
	} as never;
	const { container } = render(
		<SimHostProvider host={host}>
			<BulkBuildsProvider>
				<DropsSetupProvider>
					<BulkSettings dock={dock} />
					{buildBundles && <BuildBundles />}
				</DropsSetupProvider>
			</BulkBuildsProvider>
		</SimHostProvider>,
	);
	const pick = async (id: string, index: number) => {
		const trigger = container.querySelector<HTMLElement>(`#${id}`)!;
		await press(trigger);
		const option = screen.getAllByRole('option')[index];
		const label = option.textContent;
		await press(option);
		return [trigger, label] as const;
	};
	const openGroup = (group: string) => fireEvent.click(container.querySelector(`[data-testid="bulk-settings-group-${group}-trigger"]`)!);
	const groups = () =>
		[...container.querySelectorAll('[data-testid^="bulk-settings-group-"][data-testid$="-trigger"]')].map(trigger => trigger.getAttribute('data-testid'));
	return { player, container, pick, openGroup, groups };
};

const text = (testId: string) => screen.getByTestId(testId).textContent;
const runsLabel = () => text('bulk-runs-label');
const simulate = () => screen.getByTestId('bulk-settings-btn') as HTMLButtonElement;
const topResultsInput = () => within(screen.getByTestId('bulk-top-results')).getByRole('textbox') as HTMLInputElement;
const allCheckbox = () => within(screen.getByTestId('bulk-top-results')).getByRole('checkbox');
const runEncounterBlock = () => screen.getByTestId('bulk-run-encounter');
const runEncounterPick = (container: HTMLElement) => container.querySelector('#bulk-run-encounter-pick')!;
const PATCHWERK_PRESET = { name: 'Patchwerk', encounter: Encounter.create({ duration: 300, targets: [Target.create()] }) };
const isAll = () => allCheckbox().getAttribute('aria-checked') === 'true';

beforeEach(() => {
	localStorage.clear();
	limits.iterations = null;
	drops.selectedIds = [];
	drops.selectedKeys = [];
	init.ready = true;
	reforgePanelProps.mockClear();
});

const MODES: BulkMode[] = ['gear', 'builds', 'drops'];

// Every mode's request sends the stat constraints and the gem settings, so every run card holds them.
describe('BulkSettings setting groups', () => {
	it.each(MODES)('in %s, offers the stat constraints, open before anything is stored, and the gem settings', mode => {
		const reforger = { settings: {} };
		const { openGroup } = mount({ mode, reforger });

		expect(screen.getByTestId('bulk-stat-constraints')).toBeTruthy();
		expect(screen.queryByTestId('reforge-settings-body')).toBeNull();
		openGroup('reforge');
		expect(screen.getByTestId('reforge-settings-body')).toBeTruthy();
		expect(reforgePanelProps).toHaveBeenCalledWith(expect.objectContaining({ model: reforger, idPrefix: 'bulk-reforge-optimizer' }));
	});

	it.each(MODES)('in %s, has no gem settings for a spec without the gem optimizer', mode => {
		const { groups } = mount({ mode });

		expect(groups()).toContain('bulk-settings-group-options-trigger');
		expect(groups()).not.toContain('bulk-settings-group-reforge-trigger');
	});

	it('leaves the other groups open as one opens, and stores the open ones', () => {
		const { container, openGroup } = mount();

		openGroup('freezes');

		expect(screen.getByTestId('bulk-stat-constraints')).toBeTruthy();
		expect(container.querySelector('#freeze-ring')).not.toBeNull();
		expect(JSON.parse(localStorage.getItem('test-__bulkSettingsGroups')!)).toEqual(['options', 'freezes']);
	});
});

describe('BulkSettings', () => {
	// Both selects list None, then the pair's first slot (Finger 1, Main Hand), then its second.
	it.each<[string, (player: Player<any>) => unknown, unknown]>([
		['freeze-ring', player => bulkState(player).frozenItems.get(BulkSimItemSlot.ItemSlotFinger), RING],
		['freeze-weapon', player => bulkState(player).frozenWeaponSlot, ItemSlot.ItemSlotMainHand],
	])('keeps the picked slot in the %s select', async (id, stored, expected) => {
		const { player, pick, openGroup } = mount();
		openGroup('freezes');

		const [select, picked] = await pick(id, 1);

		expect(stored(player)).toBe(expected);
		expect(select.textContent).toBe(picked);
	});

	it('shows combinations and iterations only with power tools off, and keeps the stored bundles and encounters as they are', () => {
		const encounters = [CURRENT_ENCOUNTER_REF, COUNCIL];
		const { player, groups } = mount({
			powerTools: false,
			mode: 'builds',
			combinations: 2,
			buildEnchantPresets: ['Cloaks'],
			bundles: [ARMS_SIMPLE_RAID],
			encounters,
		});

		// The two combinations and the baseline, each at the estimate's 10,000.
		expect(text('bulk-combinations')).toBe('2');
		expect(text('bulk-total-iterations')).toBe('30,000');
		expect(screen.queryByTestId('bulk-gear-setups')).toBeNull();
		expect(screen.queryByTestId('bulk-runs-count')).toBeNull();
		expect(groups()).toEqual(['bulk-settings-group-enchants-trigger', 'bulk-settings-group-options-trigger', 'bulk-settings-group-freezes-trigger']);

		act(() => patchSlice(player.sim.store, 'ui', { showPowerTools: true }));

		// The current gear with its own Agility or with Armor, and Raid bare or with either.
		expect(text('bulk-gear-setups')).toBe('5');
		expect(groups()).toEqual(['bulk-settings-group-options-trigger']);
		expect(bulkState(player).bundles).toEqual([ARMS_SIMPLE_RAID]);
		expect(bulkState(player).encounters).toEqual(encounters);
	});

	it('turns Simulate off while the batch holds only the current build, and on once a ticked preset adds a setup to compare', () => {
		const { player } = mount({ mode: 'builds' });

		expect(text('bulk-gear-setups')).toBe('1');
		expect(text('bulk-runs-count')).toBe('1 run');
		expect(simulate().disabled).toBe(true);
		expect(text('bulk-runs-hint')).toBe('Select a second build to compare.');

		act(() => setBulkEnchantPickChecked(player, 'Cloaks', true, ['Agility', 'Cloaks']));

		expect(text('bulk-gear-setups')).toBe('2');
		expect(simulate().disabled).toBe(false);
		expect(screen.queryByTestId('bulk-runs-hint')).toBeNull();
	});

	it('turns Simulate off and names each column with nothing ticked', () => {
		const { player } = mount({ mode: 'builds' });
		const hints = () => [...screen.getByTestId('bulk-runs-hint').querySelectorAll('p')].map(line => line.textContent);

		expect(hints()).toEqual([]);
		act(() => setBulkCurrentBundleChecked(player, false));

		expect(simulate().disabled).toBe(true);
		expect(hints()).toEqual(['Select at least one option under Builds to run.']);

		act(() => setBulkEncounterChecked(player, CURRENT_ENCOUNTER_REF, false, []));

		expect(hints()).toEqual(['Select at least one option under Builds to run.', 'Select at least one option under Encounters to run.']);
	});

	it('counts a bundle that sims like the Current bundle in its place once the Current bundle is unticked, over two encounters too', () => {
		// The live gear, talents and settings with a saved rotation holding the live list: a twin of the Current bundle.
		const twin = BulkBuildBundle.create({ rotation: BulkRotationRef.create({ name: 'Live copy' }), checked: true });
		const { player } = mount({ mode: 'builds', bundles: [twin], encounters: [CURRENT_ENCOUNTER_REF, COUNCIL] });

		expect(runsLabel()).toBe('1 bundle × 2 encounters');
		expect(simulate().disabled).toBe(false);

		act(() => setBulkCurrentBundleChecked(player, false));

		expect(runsLabel()).toBe('1 bundle × 2 encounters');
		expect(simulate().disabled).toBe(false);
		expect(screen.queryByTestId('bulk-runs-hint')).toBeNull();
		expect(bulkState(player).bundles).toEqual([twin]);
	});

	it('says under an off Find best combination to add an item, with a dash for the estimate, until there is a set to compare', () => {
		const { player } = mount({ combinations: 1 });

		expect(text('bulk-run-hint')).toBe('Add an item to any slot to compare it with your gear.');
		expect(text('bulk-total-iterations')).toBe('–');

		act(() => patchBulkState(player, { combinations: 2 }));

		expect(screen.queryByTestId('bulk-run-hint')).toBeNull();
		expect(text('bulk-total-iterations')).not.toBe('–');
	});

	it('keeps Simulate off and shows a spinner for the count in Gear mode until the sim is ready', () => {
		init.ready = false;
		const { player } = mount();
		act(() => patchBulkState(player, { combinations: 2 }));

		expect(screen.getByTestId('bulk-combinations').querySelector('[data-testid="loader"]')).not.toBeNull();
		expect(simulate().disabled).toBe(true);

		act(setReady);

		expect(text('bulk-combinations')).toBe('2');
		expect(simulate().disabled).toBe(false);
	});

	it('lists no bundle holding a gear set and shows spinners for the counts in Builds mode until the sim is ready, keeping the bundle stored', () => {
		init.ready = false;
		const raid = gearSetBundle('Raid', true);
		const { player } = mount({ mode: 'builds', buildBundles: true, bundles: [raid], buildEnchantPresets: ['Cloaks'] });

		expect(screen.queryAllByTestId('bulk-bundle')).toHaveLength(0);
		expect(screen.getByTestId('bulk-gear-setups').querySelector('[data-testid="loader"]')).not.toBeNull();
		expect(screen.getByTestId('bulk-total-iterations').querySelector('[data-testid="loader"]')).not.toBeNull();
		expect(simulate().disabled).toBe(true);
		expect(bulkState(player).bundles).toEqual([raid]);

		act(setReady);

		// The Current bundle runs the current gear with its own Agility or with Armor, the Raid bundle its set bare or with
		// either.
		expect(screen.queryAllByTestId('bulk-bundle')).toHaveLength(1);
		expect(text('bulk-gear-setups')).toBe('5');
		expect(simulate().disabled).toBe(false);
		expect(bulkState(player).bundles).toEqual([raid]);
	});

	it('holds the single sim’s encounter picker, which loads the picked encounter into the sim', async () => {
		const { player, container, pick } = mount({ encounterPresets: [PATCHWERK_PRESET] });
		expect(runEncounterPick(container).textContent).toBe('Custom');
		const summaryId = runEncounterPick(container).getAttribute('aria-describedby')!;
		expect(document.getElementById(summaryId)!.textContent).toContain('3:00');

		const [, label] = await pick('bulk-run-encounter-pick', 2);

		expect(label).toBe('Council');
		expect(vi.mocked(player.sim.encounter.fromProto).mock.calls.map(([encounter]) => encounter.duration)).toEqual([90]);
	});

	it('shows the encounter picker in Gear mode, a stored Builds mode with power tools off included, and not in Builds', () => {
		mount({ mode: 'builds', powerTools: false });
		expect(runEncounterBlock()).toBeTruthy();
		cleanup();
		mount({ mode: 'builds' });
		expect(screen.queryByTestId('bulk-run-encounter')).toBeNull();
	});

	it('shows the worn gear in Gear and Drops mode, and not in Builds', () => {
		mount();
		expect(screen.getByTestId('bulk-gear-strip')).toBeTruthy();
		cleanup();
		mount({ mode: 'drops' });
		expect(screen.getByTestId('bulk-gear-strip')).toBeTruthy();
		cleanup();
		mount({ mode: 'builds' });
		expect(screen.queryByTestId('bulk-gear-strip')).toBeNull();
	});

	it('offers the top results only with power tools on, Gear at 5 and Builds at All', () => {
		mount({ powerTools: false });
		expect(screen.queryByTestId('bulk-top-results')).toBeNull();
		cleanup();

		mount();
		expect(topResultsInput().value).toBe('5');
		expect(isAll()).toBe(false);
		cleanup();

		mount({ mode: 'builds' });
		expect(isAll()).toBe(true);
		expect(topResultsInput().disabled).toBe(true);
	});

	it('estimates the Gear minimum iterations with the top results picked, warns past the limit, and stores the pick', () => {
		limits.iterations = 1_000_000;
		const { player } = mount({ combinations: 100 });

		// The ranking's first 1,000 iterations with the ceiling dropping, then the five shown rows and the baseline to 10,000.
		expect(text('bulk-total-iterations')).toBe('93,600');
		expect(screen.queryByTestId('warning')).toBeNull();
		expect(simulate().disabled).toBe(false);

		fireEvent.click(allCheckbox());

		// Every combination and the baseline to 10,000, past this limit of 1,000,000.
		expect(text('bulk-total-iterations')).toContain('1,010,000');
		expect(screen.getByTestId('warning').getAttribute('aria-label')).toContain('Lower Top results');
		expect(simulate().disabled).toBe(true);
		expect(loadStoredBulkTopResults(player)).toEqual(BulkTopResults.create({ gear: 0, builds: 0 }));

		fireEvent.click(allCheckbox());
		expect(topResultsInput().value).toBe('5');
		expect(simulate().disabled).toBe(false);
		fireEvent.change(topResultsInput(), { target: { value: '3' } });

		expect(bulkState(player).gearTopResults).toBe(3);
		expect(loadStoredBulkTopResults(player)).toEqual(BulkTopResults.create({ gear: 3, builds: 0 }));
	});

	it('keeps the Builds top results apart from the Gear ones', () => {
		const { player } = mount({ mode: 'builds' });

		fireEvent.click(allCheckbox());

		expect(loadStoredBulkTopResults(player)).toEqual(BulkTopResults.create({ gear: 5, builds: 5 }));
		expect(bulkState(player).buildsTopResults).toBe(5);
	});

	it.each([
		[false, false, false],
		[true, true, true],
	])('with power tools %s gates Simulate on a Gear batch past the iterations limit: off %s, hint %s', (powerTools, simulateOff, hint) => {
		// 100 combinations at the default 5 cost 93,600 iterations, within 5,000 combinations but past this limit.
		limits.iterations = 90_000;
		mount({ powerTools, combinations: 100 });

		const warning = screen.getByTestId('warning').getAttribute('aria-label')!;
		expect(simulate().disabled).toBe(simulateOff);
		expect(warning.includes('Lower Top results')).toBe(hint);
	});

	it('judges the warning and Simulate on the largest request’s iterations in Builds mode', () => {
		// Each encounter runs one request with one candidate: 20,000 iterations each, 40,000 in all.
		const options = { mode: 'builds' as const, buildEnchantPresets: ['Cloaks'], encounters: [CURRENT_ENCOUNTER_REF, COUNCIL] };
		limits.iterations = 30_000;
		mount(options);

		expect(text('bulk-total-iterations')).toBe('40,000');
		expect(screen.queryByTestId('warning')).toBeNull();
		expect(simulate().disabled).toBe(false);
		cleanup();

		limits.iterations = 19_999;
		mount(options);

		expect(screen.getByTestId('warning')).toBeTruthy();
		expect(simulate().disabled).toBe(true);
	});

	it('counts ten slots with two new enchants each in Builds mode without building their gear, and warns with Simulate off', () => {
		const slotTypes: Array<[ItemSlot, ItemType]> = [
			[ItemSlot.ItemSlotHead, ItemType.ItemTypeHead],
			[ItemSlot.ItemSlotShoulder, ItemType.ItemTypeShoulder],
			[ItemSlot.ItemSlotBack, ItemType.ItemTypeBack],
			[ItemSlot.ItemSlotChest, ItemType.ItemTypeChest],
			[ItemSlot.ItemSlotWrist, ItemType.ItemTypeWrist],
			[ItemSlot.ItemSlotHands, ItemType.ItemTypeHands],
			[ItemSlot.ItemSlotLegs, ItemType.ItemTypeLegs],
			[ItemSlot.ItemSlotFeet, ItemType.ItemTypeFeet],
			[ItemSlot.ItemSlotFinger1, ItemType.ItemTypeFinger],
			[ItemSlot.ItemSlotFinger2, ItemType.ItemTypeFinger],
		];
		const typeOf = new Map(slotTypes);
		const getEnchants = (slot: ItemSlot) => [1, 2].map(n => makeUIEnchant({ effectId: typeOf.get(slot)! * 10 + n, type: typeOf.get(slot) }));
		const slots = slotTypes.map(([slot]) => BulkEnchantSlotOptions.create({ slot, effectIds: getEnchants(slot).map(({ effectId }) => effectId) }));
		const asMap = vi.spyOn(Gear.prototype, 'asMap');

		mount({
			mode: 'builds',
			gear: new Gear(Object.fromEntries(slotTypes.map(([slot, type]) => [slot, makeEquippedItem({ item: { id: 200 + slot, type, unique: false } })]))),
			getEnchants,
			enchantPresets: [BulkEnchantPreset.create({ name: 'All', slots })],
			buildEnchantPresets: ['All'],
		});

		// The nine pairs of ring enchants, which are counted by key.
		expect(asMap.mock.calls.length).toBeLessThan(20);
		asMap.mockRestore();
		expect(text('bulk-gear-setups')).toBe('59,049');
		// Without Enchanting the ring enchants stay home, so the request sends 6,561.
		expect(text('bulk-total-iterations')).toBe('65,610,000');
		expect(screen.getByTestId('warning')).toBeTruthy();
		expect(simulate().disabled).toBe(true);
		expect(screen.queryByTestId('bulk-runs-hint')).toBeNull();
	});

	it('hands the run button and the count to the dock for its bar and the rest for its sheet, and tells it as a run starts', () => {
		const onRunStart = vi.fn();
		const layout: BulkSettingsDock['layout'] = ({ action, summary, panel }) => (
			<>
				<div data-testid="dock-bar">
					{summary}
					{action}
				</div>
				<div data-testid="dock-sheet">{panel}</div>
			</>
		);
		mount({ combinations: 4, dock: { layout, onRunStart } });

		const bar = screen.getByTestId('dock-bar');
		expect(bar.contains(simulate())).toBe(true);
		expect(bar.contains(screen.getByTestId('bulk-dock-summary'))).toBe(true);
		expect(screen.getByTestId('dock-sheet').contains(screen.getByTestId('bulk-run-card'))).toBe(true);

		fireEvent.click(simulate());

		expect(onRunStart).toHaveBeenCalledOnce();
	});
});

describe('BulkSettings in Drops mode', () => {
	it('shows the Drops run card with Find next upgrade, the enchants and the options and no Top results', () => {
		const { groups } = mount({ mode: 'drops' });

		expect(groups()).toEqual(['bulk-settings-group-enchants-trigger', 'bulk-settings-group-options-trigger']);
		expect(screen.queryByTestId('bulk-top-results')).toBeNull();
		expect(screen.getByTestId('bulk-run-encounter')).toBeTruthy();
		expect(simulate().textContent).toBe('Find next upgrade');
	});

	it('offers its own Target ± in a cog beside the run button only in Drops with power tools on, at the default until set, and keeps a typed one for the next run', () => {
		const cog = () => screen.queryByTestId('drops-precision-settings');
		mount({ mode: 'drops', powerTools: false });
		expect(cog()).toBeNull();
		cleanup();
		mount();
		expect(cog()).toBeNull();
		cleanup();
		mount({ mode: 'builds' });
		expect(cog()).toBeNull();
		cleanup();
		const { player } = mount({ mode: 'drops' });
		fireEvent.click(cog()!);
		const input = () => within(screen.getByTestId('drops-target')).getByRole('textbox') as HTMLInputElement;
		expect(Number(input().value)).toBe(ROUND_DEFAULT_TARGET_ERROR_PCT);

		fireEvent.change(input(), { target: { value: '0.35' } });
		fireEvent.change(input(), { target: { value: '' } });

		expect(loadStoredBulkDropsSettings(player)?.dropsTarget).toBe(0.35);
		expect(input().value).toBe('0.35');
	});

	it('turns the Target ± cog off while a batch runs', () => {
		const { player } = mount({ mode: 'drops' });
		const cog = () => screen.getByTestId('drops-precision-settings') as HTMLButtonElement;
		expect(cog().disabled).toBe(false);

		act(() => patchBulkState(player, { isRunning: true }));

		expect(cog().disabled).toBe(true);
	});

	it('lists the selected items, the candidates with how they are built behind a help icon, and the expected iterations', async () => {
		drops.selectedIds = [1, 2, 3];
		mount({ mode: 'drops', combinations: 5 });

		expect(text('drops-run-selected')).toBe('3');
		expect(text('drops-run-candidates')).toBe('5');
		expect(screen.queryByTestId('drops-run-variants')).toBeNull();
		expect(text('bulk-total-iterations')).toBe('15,000');
		expect(screen.queryByTestId('drops-run-selected-help')).toBeNull();

		fireEvent.focus(screen.getByTestId('drops-run-candidates-help'));
		expect(await screen.findAllByTestId('drops-run-note')).toHaveLength(3);
	});

	it('counts and estimates the candidates the cache holds with the others', () => {
		drops.selectedIds = [1, 2, 3];
		const { player } = mount({ mode: 'drops', combinations: 2 });
		act(() => patchBulkState(player, { dropsCached: 3 }));

		expect(text('drops-run-candidates')).toBe('5');
		expect(text('bulk-total-iterations')).toBe('15,000');
	});

	it('keeps Find next upgrade off with nothing selected, whatever the count', () => {
		const { player } = mount({ mode: 'drops', combinations: 0 });

		expect(simulate().disabled).toBe(true);

		act(() => patchBulkState(player, { combinations: 1 }));
		expect(simulate().disabled).toBe(true);
	});

	it('says under an off Find next upgrade to select a source, with a dash for the estimate', () => {
		mount({ mode: 'drops', combinations: 0 });

		expect(text('bulk-run-hint')).toBe('Select a source to pick items.');
		expect(simulate().getAttribute('aria-describedby')).toBe(screen.getByTestId('bulk-run-hint').id);
		expect(text('bulk-total-iterations')).toBe('–');
	});

	it('says that no selected item is left to sim once a source is selected and no item is', () => {
		drops.selectedKeys = ['drop:1583:10429'];
		mount({ mode: 'drops', combinations: 0 });

		expect(text('bulk-run-hint')).toBe("There's no more selected items left to sim. Select more sources or items.");
	});

	it('shows no hint once an item is selected', () => {
		drops.selectedIds = [7];
		mount({ mode: 'drops', combinations: 1 });

		expect(screen.queryByTestId('bulk-run-hint')).toBeNull();
		expect(simulate().getAttribute('aria-describedby')).toBeNull();
		expect(text('bulk-total-iterations')).toBe('11,000');
	});

	it('keeps the hint while the count is pending', () => {
		const { player } = mount({ mode: 'drops', combinations: 0 });
		expect(screen.getByTestId('bulk-run-hint')).toBeTruthy();

		act(() => patchBulkState(player, { combinationsPending: true }));

		expect(text('bulk-run-hint')).toBe('Select a source to pick items.');
	});

	it('turns Find next upgrade on once an item is selected and counted', () => {
		drops.selectedIds = [7];
		const { player } = mount({ mode: 'drops', combinations: 0 });

		expect(simulate().disabled).toBe(true);

		act(() => patchBulkState(player, { combinations: 1 }));
		expect(simulate().disabled).toBe(false);
	});

	it('warns past the iterations limit with power tools off and gates on it with them on', () => {
		limits.iterations = 10000;
		drops.selectedIds = [7];
		const { player } = mount({ mode: 'drops', combinations: 5, powerTools: false });

		expect(screen.getByTestId('bulk-total-iterations').querySelector('[data-testid="warning"]')).not.toBeNull();
		expect(simulate().disabled).toBe(false);

		act(() => patchSlice(player.sim.store, 'ui', { showPowerTools: true }));

		expect(simulate().disabled).toBe(true);
	});

	it('unfreezes a frozen ring taken off in Drops, so wearing it again leaves it unfrozen', () => {
		const { player } = mount({ mode: 'drops' });
		act(() => setBulkFrozenItem(player, BulkSimItemSlot.ItemSlotFinger, RING));

		act(() => patchKeyed(player.sim.store, 'players', STORE_KEY, { gear: new Gear({ [ItemSlot.ItemSlotBack]: cloak(CLOAK_AGILITY) }) }));
		act(() => patchKeyed(player.sim.store, 'players', STORE_KEY, { gear: CURRENT_GEAR }));

		expect(bulkState(player).frozenItems.get(BulkSimItemSlot.ItemSlotFinger)).toBeNull();
	});

	it('ticks an enchant preset in Drops that Gear shows ticked too', async () => {
		const { player, openGroup } = mount({ mode: 'drops' });
		openGroup('enchants');
		const agility = () => within(screen.getByTestId('bulk-enchant-presets')).getAllByRole('checkbox')[0];

		await press(agility());

		expect(bulkState(player).enchantPresets.find(preset => preset.name === 'Agility')!.checked).toBe(true);
		act(() => patchBulkState(player, { mode: 'gear' }));
		expect(agility().getAttribute('aria-checked')).toBe('true');
	});
});

describe('BulkSettings Rank by', () => {
	const metrics = english.sidebar.results.metrics;
	const options = () => within(screen.getByTestId('bulk-ranking-metric')).getAllByRole('button') as HTMLButtonElement[];
	const labels = () => options().map(option => option.textContent);
	const pressed = () => options().find(option => option.getAttribute('aria-pressed') === 'true')?.textContent;
	const picker = () => screen.queryByTestId('bulk-ranking-metric-field');

	it.each(MODES)('in %s, offers DPS alone with damage metrics shown, so there is no picker', mode => {
		const { player } = mount({ mode });
		expect(picker()).toBeNull();

		act(() => patchSlice(player.sim.store, 'ui', { showHealingMetrics: true }));
		expect(picker()).toBeNull();
	});

	it.each(MODES)('in %s, offers a tank DPS, TPS, DTPS and TMI with threat metrics shown', mode => {
		const { player } = mount({ mode, playerSpec: PlayerSpecs.ProtectionWarrior });
		act(() => patchSlice(player.sim.store, 'ui', { showThreatMetrics: true }));

		expect(labels()).toEqual([metrics.dps.label, metrics.tps.label, metrics.dtps.label, metrics.tmi.label]);
	});

	it.each([
		['gear', 'builds'],
		['builds', 'gear'],
	] as const)('stores the %s pick under its own mode, leaves the %s one and the count alone, and shows each mode its own', async (mode, other) => {
		const { player } = mount({ mode, playerSpec: PlayerSpecs.ProtectionWarrior });
		act(() => patchSlice(player.sim.store, 'ui', { showThreatMetrics: true }));
		const version = bulkState(player).v.settings;

		await press(options()[3]);

		expect(pressed()).toBe(metrics.tmi.label);
		expect(loadStoredBulkRankingMetrics(player)).toEqual({ [mode]: PrecisionMetric.PrecisionMetricTmi, [other]: PrecisionMetric.PrecisionMetricDps });
		expect(bulkState(player).v.settings).toBe(version);

		act(() => patchBulkState(player, { mode: other }));
		expect(pressed()).toBe(metrics.dps.label);
	});

	it('shows the Gear metric for a stored Builds with power tools off, which runs as Gear', () => {
		const { player } = mount({ mode: 'builds', powerTools: false, playerSpec: PlayerSpecs.ProtectionWarrior });
		act(() => {
			patchSlice(player.sim.store, 'ui', { showThreatMetrics: true });
			patchBulkState(player, { gearMetric: PrecisionMetric.PrecisionMetricDtps, buildsMetric: PrecisionMetric.PrecisionMetricTmi });
		});

		expect(pressed()).toBe(metrics.dtps.label);
	});
});
