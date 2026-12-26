import { CURRENT_ENCOUNTER_REF } from '@features/bulk/model/builds/encounters';
import { groupOf } from '@features/settings/model/settings_groups';
import { BulkEnchantSlotOptions } from '@generated/proto/api';
import { APLListItem, APLRotation, APLRotation_Type as APLRotationType } from '@generated/proto/apl';
import { Encounter, EquipmentSpec, ItemSlot, ItemSpec, ItemType, Race, Target } from '@generated/proto/common';
import {
	BulkBuildBundle,
	BulkEnchantPreset,
	BulkEncounterRef,
	BulkGearSetRef,
	BulkRotationRef,
	BulkSettingsRef,
	BulkTalentRef,
	SavedEncounter,
	SavedGearSet,
	SavedRotation,
	SavedSettings,
	SavedTalents,
} from '@generated/proto/ui';
import i18n from '@i18n/config';
import { SimHostProvider } from '@sim/context/SimHostContext';
import type { Player } from '@sim/player/player';
import { PlayerSpecs } from '@sim/player/specs';
import type { PresetGear } from '@sim/presets/types';
import { Gear } from '@sim/proto/gear';
import { Stats } from '@sim/proto/stats';
import { bulkState, loadStoredBulkBundles, loadStoredBulkEncounters, patchBulkState, seedBulkSettings } from '@sim/settings/bulk_settings';
import { type BulkMode, createSimStore, patchSlice, PLAYER_FIELDS, seedKeyed, zeroVersions } from '@sim/state/sim_store';
import { SAVED_BUFFS_STORAGE_KEY, SAVED_CHARACTER_STORAGE_KEY, SAVED_CONSUMABLES_STORAGE_KEY } from '@sim/state/storage_keys';
import { memoryEnv } from '@testing/sim/memory_env';
import { compareGearSet } from '@testing/storybook/fixtures/bulk-compare';
import { makeEquippedItem } from '@testing/storybook/fixtures/gear';
import { makeUIEnchant } from '@testing/storybook/fixtures/protos';
import { act, createEvent, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import english from '../../../assets/locales/en/translation.json';
import { UpgradesRunSlotProvider, useUpgradesRunSlotRef } from '../UpgradesRunSlot';
import { BulkTabBody } from './BulkTabBody';

// No i18n mock: the columns show the real copy, and the test setup loads no locale, so this suite loads the English one.
beforeAll(() => {
	i18n.addResourceBundle('en', 'translation', english, true, true);
});
afterAll(() => {
	i18n.removeResourceBundle('en', 'translation');
});

// Until the sim is ready no gear set is listed, and `setReady` lands it.
const init = vi.hoisted(() => ({ ready: true, listeners: new Set<() => void>() }));
// The shell's Upgrades run panel slot, which the Upgrades tab body portals its settings into.
const SlotPanel = () => <div ref={useUpgradesRunSlotRef(null)} data-testid="upgrades-slot-panel" />;
const UpgradesPanelSlot = ({ children }: { children: ReactNode }) => (
	<UpgradesRunSlotProvider>
		<SlotPanel />
		{children}
	</UpgradesRunSlotProvider>
);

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

vi.mock('@features/bulk/components/BulkPickerGroups', () => ({ BulkPickerGroups: () => <div data-testid="bulk-picker-groups-stub" /> }));
vi.mock('@features/bulk/components/BulkProgress', () => ({ BulkProgressDialog: () => null }));
vi.mock('@features/bulk/components/BulkSettings', () => ({ BulkSettings: () => <div data-testid="bulk-settings-stub" /> }));
vi.mock('@features/gear/components/SelectorModal', () => ({ SelectorModal: () => null }));
vi.mock('@features/enchant-presets/components/EnchantPresets/EnchantPresetDialog', () => ({
	EnchantPresetDialog: () => <div data-testid="enchant-preset-dialog-stub" />,
}));
vi.mock('@features/import-export', () => ({ BulkGearImporterDialog: () => null }));
// The stub host has none of the raid and player getters the live settings are read from.
vi.mock('@features/settings/hooks/useCurrentSettings', () => ({ useCurrentSettings: () => LIVE_SETTINGS }));

// Base UI's select picks on the press and release, not on a bare click.
const click = async (element: Element) => {
	await act(async () => {
		fireEvent.pointerDown(element, { button: 0, pointerType: 'mouse' });
		fireEvent.mouseDown(element, { button: 0 });
	});
	await act(async () => {
		fireEvent.pointerUp(element, { button: 0, pointerType: 'mouse' });
		fireEvent.mouseUp(element, { button: 0 });
		fireEvent.click(element);
	});
};

// happy-dom lays nothing out, so each row is given a box, 20px apart from the top.
const place = (rows: HTMLElement[]) => rows.forEach((row, index) => vi.spyOn(row, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, index * 20, 20, 20)));

// happy-dom's DragEvent is a plain Event, which drops `clientY` from its init.
const dragEvent = (type: 'drop', target: HTMLElement, y: number) => {
	const event = createEvent[type](target, { dataTransfer: new DataTransfer() });
	Object.defineProperty(event, 'clientY', { value: y });
	fireEvent(target, event);
};

const STORE_KEY = 7;
// The host puts `test-` in front of each storage key.
const KEYS = {
	gear: 'saved-gear',
	encounters: 'saved-encounters',
	character: `test-${SAVED_CHARACTER_STORAGE_KEY}`,
	consumables: `test-${SAVED_CONSUMABLES_STORAGE_KEY}`,
	buffs: `test-${SAVED_BUFFS_STORAGE_KEY}`,
	talents: 'saved-talents',
	rotations: 'saved-rotations',
};

// The stubbed database turns a spec into the set wearing its first item's id as a helm, so the id stands for the set.
const spec = (id: number) => EquipmentSpec.create({ items: [ItemSpec.create({ id })] });

// A second item's enchant the stubbed database puts on a ring the set also wears.
const ringSpec = (id: number, ringEnchant: number) =>
	EquipmentSpec.create({ items: [ItemSpec.create({ id }), ItemSpec.create({ id: 50, enchant: ringEnchant })] });

const gearOfSpec = ({ items: [helm, ring] }: EquipmentSpec) => {
	const gear = compareGearSet(helm?.id ?? 0);
	if (!ring?.enchant) return gear;
	const enchant = makeUIEnchant({ effectId: ring.enchant, type: ItemType.ItemTypeFinger });
	return new Gear({
		...gear.asMap(),
		[ItemSlot.ItemSlotFinger1]: makeEquippedItem({ item: { id: ring.id, type: ItemType.ItemTypeFinger, unique: false }, enchant }),
	});
};

const encounter = (duration: number) => Encounter.create({ duration, targets: [Target.create()] });

const LIVE_SETTINGS = SavedSettings.create({ race: Race.RaceOrc });

const LIVE_ROTATION = APLRotation.create({ type: APLRotationType.TypeAPL, priorityList: [APLListItem.create({ notes: 'live' })] });

const GENERATED = APLRotation.create({ type: APLRotationType.TypeAPL, priorityList: [APLListItem.create({ notes: 'generated' })] });

// As the player's resolver, with one list that every Simple and Auto pick generates. Any other rotation goes as it is.
const resolve = ({ rotation }: { rotation: APLRotation }) =>
	rotation.type === APLRotationType.TypeSimple || rotation.type === APLRotationType.TypeAuto ? GENERATED : rotation;

const rotationOf = (type: APLRotationType) => SavedRotation.create({ rotation: APLRotation.create({ type }) });

const enchants = (name: string, effectIds: number[]) =>
	BulkEnchantPreset.create({ name, slots: [BulkEnchantSlotOptions.create({ slot: ItemSlot.ItemSlotMainHand, effectIds })] });

const GEAR_PRESETS: PresetGear[] = [
	{ name: 'P1 Fury', gear: spec(2) },
	{ name: 'Not for this player', gear: spec(3), enableWhen: () => false },
	{ name: 'Pre-BiS', gear: spec(4) },
];

const PRESETS = {
	gear: GEAR_PRESETS,
	encounters: [{ name: 'Patchwerk', encounter: encounter(300) }],
	settings: [{ name: 'Tank healing', race: Race.RaceHuman }],
	talents: [{ name: 'Arms', data: SavedTalents.create({ talentsString: '3030500130' }) }],
	rotations: [
		{ name: 'Fury APL', rotation: SavedRotation.create({ rotation: APLRotation.create() }) },
		{ name: 'Simple', rotation: rotationOf(APLRotationType.TypeSimple) },
	],
};

const SAVED: Record<keyof typeof KEYS, Record<string, unknown>> = {
	gear: { 'My raid set': SavedGearSet.toJson(SavedGearSet.create({ gear: spec(5) })) },
	encounters: { Council: SavedEncounter.toJson(SavedEncounter.create({ encounter: encounter(90) })) },
	character: { Healer: SavedSettings.toJson(SavedSettings.create({ race: Race.RaceDwarf })) },
	consumables: {},
	buffs: {},
	talents: { 'Deep Cruelty': SavedTalents.toJson(SavedTalents.create({ talentsString: '3030500130-05' })) },
	rotations: {
		'My APL': SavedRotation.toJson(SavedRotation.create({ rotation: APLRotation.create() })),
		Auto: SavedRotation.toJson(rotationOf(APLRotationType.TypeAuto)),
	},
};

const encounterRef = (name: string, preset = false) => BulkEncounterRef.create({ name, preset });

type Part = readonly [name: string, preset: boolean];

// A part left out is the current one.
const bundle = (
	{ gearSet, talents, rotation, character, buffs }: Partial<Record<'gearSet' | 'talents' | 'rotation' | 'character' | 'buffs', Part>>,
	checked = true,
) =>
	BulkBuildBundle.create({
		gearSet: gearSet && BulkGearSetRef.create({ name: gearSet[0], preset: gearSet[1] }),
		talents: talents && BulkTalentRef.create({ name: talents[0], preset: talents[1] }),
		rotation: rotation && BulkRotationRef.create({ name: rotation[0], preset: rotation[1] }),
		character: character && BulkSettingsRef.create({ name: character[0], preset: character[1] }),
		buffs: buffs && BulkSettingsRef.create({ name: buffs[0], preset: buffs[1] }),
		checked,
	});

const ARMS_FURY = bundle({ talents: ['Arms', true], rotation: ['Fury APL', true] });
const ARMS_FURY_LABEL = 'Current gear · Arms · Fury APL · Current settings';

interface MountOptions {
	powerTools?: boolean;
	mode?: BulkMode;
	presets?: typeof PRESETS | Record<keyof typeof PRESETS, []>;
	saved?: Partial<Record<keyof typeof KEYS, Record<string, unknown>>>;
	bundles?: BulkBuildBundle[];
	currentBundleChecked?: boolean;
	enchantPresets?: BulkEnchantPreset[];
	buildEnchantPresets?: string[];
	encounters?: BulkEncounterRef[];
	currentEncounter?: Encounter;
}

const mount = ({
	powerTools = true,
	mode = 'builds',
	presets = PRESETS,
	saved = SAVED,
	bundles = [ARMS_FURY],
	currentBundleChecked = true,
	enchantPresets = [enchants('Undead', [1898]), enchants('Outdoor', [2504])],
	buildEnchantPresets = [],
	encounters = [],
	currentEncounter,
}: MountOptions = {}) => {
	for (const [kind, key] of Object.entries(KEYS)) localStorage.setItem(key, JSON.stringify(saved[kind as keyof typeof KEYS] ?? {}));
	const store = createSimStore();
	patchSlice(store, 'ui', { showPowerTools: powerTools });
	if (currentEncounter) patchSlice(store, 'encounter', currentEncounter);
	seedKeyed(store, 'players', STORE_KEY, { gear: compareGearSet(1), bonusStats: new Stats(), talentsString: '', v: zeroVersions(PLAYER_FIELDS) } as never);
	const player = {
		sim: {
			store,
			isNative: false,
			env: memoryEnv(),
			db: { lookupEquipmentSpec: gearOfSpec, getEnchants: () => [], getZone: () => undefined },
			getShowDamageMetrics: () => true,
			getShowHealingMetrics: () => false,
			getShowThreatMetrics: () => false,
		},
		storeKey: STORE_KEY,
		getPlayerSpec: () => PlayerSpecs.DpsWarrior,
		aplRotation: LIVE_ROTATION,
		getResolvedAplRotationForBuild: resolve,
	} as unknown as Player<any>;
	seedBulkSettings(player);
	patchBulkState(player, {
		mode,
		bundles,
		currentBundleChecked,
		enchantPresets,
		buildEnchantPresets,
		encounters: [CURRENT_ENCOUNTER_REF, ...encounters],
	});
	const host = {
		player,
		sim: player.sim,
		individualConfig: { presets },
		getStorageKey: (key: string) => `test-${key}`,
		getSavedGearStorageKey: () => KEYS.gear,
		getSavedEncounterStorageKey: () => KEYS.encounters,
		getSavedTalentsStorageKey: () => KEYS.talents,
		getSavedRotationStorageKey: () => KEYS.rotations,
	} as never;
	render(
		<SimHostProvider host={host}>
			<UpgradesPanelSlot>
				<BulkTabBody />
			</UpgradesPanelSlot>
		</SimHostProvider>,
	);
	return player;
};

const column = (name: 'builds' | 'encounters') => screen.getByTestId(`bulk-builds-column-${name}`);
const box = (name: string) => screen.getByRole('checkbox', { name });
// The texts a checkbox is described by: the row's summary, then the duplicate reason when there is one.
const descriptions = (name: string) => (box(name).getAttribute('aria-describedby') ?? '').split(' ').map(id => document.getElementById(id)?.textContent);
const texts = (elements: HTMLElement[]) => elements.map(element => element.textContent);
const listRows = (list: string, row: string) =>
	within(screen.getByTestId(list))
		.getAllByTestId(new RegExp(`^${row}(-current)?$`))
		.map(element => element.querySelector('label')?.textContent);
const bundleRows = () => listRows('bulk-bundles', 'bulk-bundle');
const state = (name: string) => [box(name).getAttribute('aria-checked'), box(name).getAttribute('aria-disabled')];
const storedBundles = (player: Player<any>) => loadStoredBulkBundles(player)?.bundles;

const dialog = () => screen.getByTestId('bulk-bundle-dialog');
const saveButton = () => screen.getByTestId('bulk-bundle-save') as HTMLButtonElement;
const picker = (name: string) => within(dialog()).getByRole('combobox', { name });
const openNewBundle = () => click(screen.getByTestId('bulk-bundle-new'));
const editBundle = (label: string) => click(within(column('builds')).getByRole('button', { name: `Edit ${label}` }));
const pick = async (name: string, option: string) => {
	await click(picker(name));
	await click(screen.getByRole('option', { name: option }));
};

beforeEach(() => {
	localStorage.clear();
	init.ready = true;
});

describe('BulkTabBody in Builds mode', () => {
	it('shows the Builds and Encounters columns in place of the slot pickers in Builds mode', () => {
		mount();

		expect(texts((['builds', 'encounters'] as const).map(name => within(column(name)).getByRole('heading', { level: 5 })))).toEqual([
			'Builds',
			'Encounters',
		]);
		expect(
			within(column('builds')).getByText(
				"Each bundle runs its gear set as saved, gems included, with its own talents, rotation and settings, and also tries each selected enchant preset's enchants in their slots.",
			),
		).toBeTruthy();
		expect(within(column('encounters')).getByText('Every selected bundle runs on each encounter, and each encounter gets its own ranking.')).toBeTruthy();
		expect(screen.queryByTestId('bulk-picker-groups-stub')).toBeNull();
		expect(screen.queryByTestId('bulk-gear-actions')).toBeNull();
		expect(screen.getByTestId('bulk-settings-stub')).toBeTruthy();
	});

	it.each<[string, MountOptions]>([
		['in Gear mode', { mode: 'gear' }],
		['with power tools off', { powerTools: false }],
	])('shows the slot pickers and no columns %s', (_case, options) => {
		mount(options);

		expect(screen.getByTestId('bulk-picker-groups-stub')).toBeTruthy();
		expect(screen.getByTestId('bulk-gear-actions')).toBeTruthy();
		expect(screen.queryByTestId(/^bulk-builds-column-/)).toBeNull();
	});

	it('shows the Current bundle ticked first and stores it unticked', () => {
		const player = mount();

		expect(bundleRows()).toEqual(['Current bundle', ARMS_FURY_LABEL]);
		expect(state('Current bundle')).toEqual(['true', null]);

		fireEvent.click(box('Current bundle'));

		expect(state('Current bundle')).toEqual(['false', null]);
		expect(bulkState(player).currentBundleChecked).toBe(false);
		expect(loadStoredBulkBundles(player)!.currentUnchecked).toBe(true);
		expect(bundleRows()).toEqual(['Current bundle', ARMS_FURY_LABEL]);
	});

	it('adds a bundle from the dialog, checked, at the end of the list, named from its parts, and stores it', async () => {
		const player = mount();
		await openNewBundle();
		expect(within(dialog()).getByRole('heading', { name: 'New bundle' })).toBeTruthy();

		await pick('Gear set', 'Pre-BiS');
		await pick('Talents', 'Arms');
		await pick('Rotation', 'Fury APL');
		await pick('Character', 'Tank healing');
		await click(saveButton());

		const label = 'Pre-BiS · Arms · Fury APL · Tank healing / Current settings / Current settings';
		expect(screen.queryByTestId('bulk-bundle-dialog')).toBeNull();
		expect(bundleRows()).toEqual(['Current bundle', ARMS_FURY_LABEL, label]);
		expect(state(label)).toEqual(['true', null]);
		const added = BulkBuildBundle.create({
			gearSet: BulkGearSetRef.create({ name: 'Pre-BiS', preset: true }),
			talents: BulkTalentRef.create({ name: 'Arms', preset: true }),
			rotation: BulkRotationRef.create({ name: 'Fury APL', preset: true }),
			character: BulkSettingsRef.create({ name: 'Tank healing', preset: true }),
			consumables: BulkSettingsRef.create(),
			buffs: BulkSettingsRef.create(),
			checked: true,
		});
		expect(bulkState(player).bundles).toEqual([ARMS_FURY, added]);
		expect(storedBundles(player)).toEqual([ARMS_FURY, added]);
	});

	it('keeps Save off while all six pickers are on Current, in a new bundle and in an edited one', async () => {
		mount();

		await openNewBundle();
		expect(saveButton().disabled).toBe(true);
		await pick('Talents', 'Arms');
		expect(saveButton().disabled).toBe(false);
		await pick('Talents', 'Current talents');
		expect(saveButton().disabled).toBe(true);
		await click(within(dialog()).getByRole('button', { name: 'Cancel' }));

		await editBundle(ARMS_FURY_LABEL);
		expect(saveButton().disabled).toBe(false);
		await pick('Talents', 'Current talents');
		await pick('Rotation', 'Current rotation');
		expect(saveButton().disabled).toBe(true);
	});

	it('keeps Save on for a named bundle edited unchanged, and off while its name is another bundle’s', async () => {
		mount({
			bundles: [
				{ ...ARMS_FURY, name: 'Arms raid' },
				{ ...bundle({ talents: ['Arms', true] }), name: 'Arms solo' },
			],
		});

		await editBundle('Arms raid');
		expect(saveButton().disabled).toBe(false);
		const name = within(dialog()).getByRole('textbox', { name: 'Name' });
		fireEvent.change(name, { target: { value: 'Arms solo' } });
		expect(saveButton().disabled).toBe(true);
	});

	it('describes a named bundle by its gear set, talents, rotation and three settings picks', () => {
		mount({ bundles: [{ ...bundle({ character: ['Healer', false] }), name: 'Healer raid' }] });

		expect(descriptions('Healer raid')).toEqual([
			'Gear: Current gear, Talents: Current talents, Rotation: Current rotation, Character: Healer, Consumables: Current settings, Buffs & Debuffs: Current settings',
		]);
	});

	it('reopens a bundle’s six picks with its pencil and replaces it on Save, keeping its place and checked state', async () => {
		const unticked = bundle({ gearSet: ['My raid set', false], character: ['Healer', false] }, false);
		const player = mount({ bundles: [unticked, ARMS_FURY] });
		const label = 'My raid set · Current talents · Current rotation · Healer / Current settings / Current settings';

		await editBundle(label);

		expect(within(dialog()).getByRole('heading', { name: 'Edit bundle' })).toBeTruthy();
		expect(['Gear set', 'Talents', 'Rotation', 'Character', 'Consumables', 'Buffs & Debuffs'].map(name => picker(name).textContent)).toEqual([
			'My raid set',
			'Current talents',
			'Current rotation',
			'Healer',
			'Current settings',
			'Current settings',
		]);

		await pick('Talents', 'Deep Cruelty');
		await click(saveButton());

		const edited = 'My raid set · Deep Cruelty · Current rotation · Healer / Current settings / Current settings';
		expect(bundleRows()).toEqual(['Current bundle', edited, ARMS_FURY_LABEL]);
		expect(state(edited)).toEqual(['false', null]);
		const replaced = BulkBuildBundle.create({
			gearSet: BulkGearSetRef.create({ name: 'My raid set' }),
			talents: BulkTalentRef.create({ name: 'Deep Cruelty' }),
			rotation: BulkRotationRef.create(),
			character: BulkSettingsRef.create({ name: 'Healer' }),
			consumables: BulkSettingsRef.create(),
			buffs: BulkSettingsRef.create(),
			checked: false,
		});
		expect(storedBundles(player)).toEqual([replaced, ARMS_FURY]);
	});

	it('deletes a bundle with its × once confirmed, reachable by keyboard', async () => {
		const player = mount();
		const remove = within(column('builds')).getByRole('button', { name: `Delete ${ARMS_FURY_LABEL}` });

		// A native button, so Enter clicks it in a browser.
		expect(remove.tagName).toBe('BUTTON');
		act(() => remove.focus());
		expect(document.activeElement).toBe(remove);
		await click(remove);

		expect(screen.getByText(`Delete ${ARMS_FURY_LABEL}?`)).toBeTruthy();
		expect(bundleRows()).toEqual(['Current bundle', ARMS_FURY_LABEL]);

		await click(screen.getByRole('button', { name: 'Delete' }));

		expect(bundleRows()).toEqual(['Current bundle']);
		expect(bulkState(player).bundles).toEqual([]);
		expect(storedBundles(player)).toEqual([]);
	});

	it('unchecks a bundle and keeps it in the list', () => {
		const player = mount();

		fireEvent.click(box(ARMS_FURY_LABEL));

		expect(state(ARMS_FURY_LABEL)).toEqual(['false', null]);
		expect(bundleRows()).toEqual(['Current bundle', ARMS_FURY_LABEL]);
		expect(storedBundles(player)).toEqual([{ ...ARMS_FURY, checked: false }]);
	});

	it('makes the first enchant preset from the Builds column, and drops the button once one is saved', async () => {
		const player = mount({ enchantPresets: [] });

		expect(within(column('builds')).getByText('No enchant presets yet.')).toBeTruthy();
		await click(within(column('builds')).getByRole('button', { name: 'New preset' }));
		expect(screen.getByTestId('enchant-preset-dialog-stub')).toBeTruthy();

		act(() => patchBulkState(player, { enchantPresets: [enchants('Undead', [1898])] }));
		expect(listRows('bulk-enchant-picks', 'bulk-enchant-pick')).toEqual(['Undead']);
		expect(within(column('builds')).queryByRole('button', { name: 'New preset' })).toBeNull();
	});

	it('keeps a bundle in its place, unticked and marked missing, once its saved gear set is deleted', () => {
		const raid = bundle({ gearSet: ['My raid set', false] });
		const player = mount({ bundles: [raid, ARMS_FURY] });
		const raidLabel = 'My raid set · Current talents · Current rotation · Current settings';

		expect(bundleRows()).toEqual(['Current bundle', raidLabel, ARMS_FURY_LABEL]);

		act(() => {
			localStorage.setItem(KEYS.gear, '{}');
			window.dispatchEvent(new StorageEvent('storage', { key: KEYS.gear }));
		});

		expect(bundleRows()).toEqual(['Current bundle', raidLabel, ARMS_FURY_LABEL]);
		expect(state(raidLabel)).toEqual(['false', 'true']);
		expect(screen.getByText('Missing: Gear set "My raid set"')).toBeTruthy();
		expect(bulkState(player).bundles).toEqual([raid, ARMS_FURY]);
		expect(storedBundles(player)).toBeUndefined();
	});

	describe('fixing bundles whose saved talents are gone', () => {
		const summary = (player: Player<any>) => bulkState(player).bundles.map(({ name, checked, talents }) => [name, checked, talents?.name]);
		// A different rotation keeps the second bundle from being the first one's duplicate once both are repaired.
		const named = (name: string, checked: boolean, rotation?: Part) => ({ ...bundle({ talents: ['Gone', false], rotation }, checked), name });
		const mountBroken = () => {
			const first = named('Raid A', true);
			const second = named('Raid B', false, ['Simple', true]);
			return { first, second, player: mount({ bundles: [first, second] }) };
		};
		const fixFirst = async () => {
			await click(within(column('builds')).getByRole('button', { name: 'Fix Raid A' }));
			await pick('Talents', 'Arms');
		};
		const alsoUse = () => within(dialog()).getByRole('checkbox', { name: 'Also use it in 1 other bundle missing "Gone"' });

		it('repairs the other bundle too while the box is ticked, keeping names and ticks', async () => {
			const { player } = mountBroken();
			expect(screen.getAllByText('Missing: Talents "Gone"')).toHaveLength(2);

			await fixFirst();
			expect(alsoUse().getAttribute('aria-checked')).toBe('true');
			await click(saveButton());

			expect(summary(player)).toEqual([
				['Raid A', true, 'Arms'],
				['Raid B', false, 'Arms'],
			]);
			expect(screen.queryByText(/Missing:/)).toBeNull();
			expect(bundleRows()).toEqual(['Current bundle', 'Raid A', 'Raid B']);
			expect(state('Raid A')).toEqual(['true', null]);
			expect(state('Raid B')).toEqual(['false', null]);
		});

		it('repairs only the edited bundle when the box is unticked', async () => {
			const { second, player } = mountBroken();

			await fixFirst();
			await click(alsoUse());
			await click(saveButton());

			expect(summary(player)).toEqual([
				['Raid A', true, 'Arms'],
				['Raid B', false, 'Gone'],
			]);
			expect(bulkState(player).bundles[1]).toEqual(second);
			expect(screen.getAllByText(/Missing:/).map(element => element.textContent)).toEqual(['Missing: Talents "Gone"']);
			expect(state('Raid B')).toEqual(['false', 'true']);
		});
	});

	it('names an unavailable gear set after the missing part on one danger line, and keeps Fix', () => {
		mount({ bundles: [bundle({ gearSet: ['Not for this player', true], talents: ['Gone', false] })] });
		expect(screen.getByText('Missing: Talents "Gone". Not available right now: Gear set "Not for this player"')).toBeTruthy();
		expect(screen.getByRole('button', { name: /^Fix / })).toBeTruthy();
	});

	it('lists a bundle with a part missing only once the sim is ready, and never drops a stored bundle', () => {
		init.ready = false;
		const raid = bundle({ gearSet: ['My raid set', false] });
		const gone = bundle({ gearSet: ['Deleted set', false] });
		const player = mount({ bundles: [raid, gone, ARMS_FURY] });
		const raidLabel = 'My raid set · Current talents · Current rotation · Current settings';
		const goneLabel = 'Deleted set · Current talents · Current rotation · Current settings';

		expect(bundleRows()).toEqual(['Current bundle', ARMS_FURY_LABEL]);
		expect(bulkState(player).bundles).toEqual([raid, gone, ARMS_FURY]);
		expect(storedBundles(player)).toBeUndefined();

		act(setReady);

		expect(bundleRows()).toEqual(['Current bundle', raidLabel, goneLabel, ARMS_FURY_LABEL]);
		expect(state(raidLabel)).toEqual(['true', null]);
		expect(state(goneLabel)).toEqual(['false', 'true']);
		expect(screen.getAllByText(/^Missing: /).map(element => element.textContent)).toEqual(['Missing: Gear set "Deleted set"']);
		expect(bulkState(player).bundles).toEqual([raid, gone, ARMS_FURY]);
	});

	it('shows the later of two bundles whose rotation picks resolve to the same list disabled, naming the earlier, and keeps it editable and deletable', () => {
		const simple = bundle({ talents: ['Arms', true], rotation: ['Simple', true] });
		const auto = bundle({ talents: ['Arms', true], rotation: ['Auto', false] });
		const player = mount({ bundles: [simple, auto] });
		const earlier = 'Current gear · Arms · Simple · Current settings';
		const later = 'Current gear · Arms · Auto · Current settings';

		expect(bundleRows()).toEqual(['Current bundle', earlier, later]);
		expect([state(earlier), state(later)]).toEqual([
			['true', null],
			['false', 'true'],
		]);
		expect(descriptions(later)).toEqual([`Same as ${earlier}`]);
		const buttons = [`Edit ${later}`, `Delete ${later}`].map(name => within(column('builds')).getByRole('button', { name }) as HTMLButtonElement);
		expect(buttons.map(button => button.disabled)).toEqual([false, false]);
		expect(bulkState(player).bundles).toEqual([simple, auto]);
	});

	it('shows a bundle that sims like the ticked Current bundle disabled, naming it, and enabled once that is unticked, a copy of it naming the bundle it copies', () => {
		const liveCopy = SavedRotation.toJson(SavedRotation.create({ rotation: LIVE_ROTATION }));
		const twin = bundle({ rotation: ['Live copy', false] });
		const copy = bundle({ rotation: ['Live copy 2', false] });
		const player = mount({ saved: { ...SAVED, rotations: { ...SAVED.rotations, 'Live copy': liveCopy, 'Live copy 2': liveCopy } }, bundles: [twin, copy] });
		const twinLabel = 'Current gear · Current talents · Live copy · Current settings';
		const copyLabel = 'Current gear · Current talents · Live copy 2 · Current settings';

		expect(bundleRows()).toEqual(['Current bundle', twinLabel, copyLabel]);
		expect([state(twinLabel), state(copyLabel)]).toEqual([
			['false', 'true'],
			['false', 'true'],
		]);
		expect(descriptions(twinLabel)).toEqual(['Same as Current bundle']);
		expect(descriptions(copyLabel)).toEqual([`Same as ${twinLabel}`]);

		fireEvent.click(box('Current bundle'));

		expect(state('Current bundle')).toEqual(['false', null]);
		expect([state(twinLabel), state(copyLabel)]).toEqual([
			['true', null],
			['false', 'true'],
		]);
		expect(descriptions(copyLabel)).toEqual([`Same as ${twinLabel}`]);
		expect(bulkState(player).bundles).toEqual([twin, copy]);
	});

	it('leaves a bundle on the current gear, talents and rotation with a Buffs & Debuffs entry holding the live ones enabled while the Current bundle is unticked', () => {
		const buffs = { 'Live settings': SavedSettings.toJson(groupOf(LIVE_SETTINGS, 'buffs')) };
		const live = bundle({ buffs: ['Live settings', false] });
		const player = mount({ saved: { ...SAVED, buffs }, bundles: [live], currentBundleChecked: false });
		const label = 'Current gear · Current talents · Current rotation · Current settings / Current settings / Live settings';

		expect(bundleRows()).toEqual(['Current bundle', label]);
		expect([state('Current bundle'), state(label)]).toEqual([
			['false', null],
			['true', null],
		]);
		expect(bulkState(player).bundles).toEqual([live]);
	});

	it('shows a bundle on a Buffs & Debuffs entry holding the live ones disabled when it sims like the Current bundle, and one on another Character entry enabled', () => {
		const rotations = { ...SAVED.rotations, 'Live copy': SavedRotation.toJson(SavedRotation.create({ rotation: LIVE_ROTATION })) };
		const buffs = { 'Live settings': SavedSettings.toJson(groupOf(LIVE_SETTINGS, 'buffs')) };
		const twin = bundle({ rotation: ['Live copy', false], buffs: ['Live settings', false] });
		const healer = bundle({ rotation: ['Live copy', false], character: ['Healer', false] });
		const player = mount({ saved: { ...SAVED, rotations, buffs }, bundles: [twin, healer] });
		const twinLabel = 'Current gear · Current talents · Live copy · Current settings / Current settings / Live settings';
		const healerLabel = 'Current gear · Current talents · Live copy · Healer / Current settings / Current settings';

		expect(bundleRows()).toEqual(['Current bundle', twinLabel, healerLabel]);
		expect([state(twinLabel), state(healerLabel)]).toEqual([
			['false', 'true'],
			['true', null],
		]);
		expect(descriptions(twinLabel)).toEqual(['Same as Current bundle']);
		expect(bulkState(player).bundles).toEqual([twin, healer]);
	});

	it('moves a dragged bundle above the row it is dropped on, stores the order, and disables the later of two duplicates', () => {
		const simple = bundle({ talents: ['Arms', true], rotation: ['Simple', true] });
		const auto = bundle({ talents: ['Arms', true], rotation: ['Auto', false] });
		const player = mount({ bundles: [simple, auto] });
		const simpleLabel = 'Current gear · Arms · Simple · Current settings';
		const autoLabel = 'Current gear · Arms · Auto · Current settings';
		const [simpleRow, autoRow] = screen.getAllByTestId('bulk-bundle');
		place([simpleRow!, autoRow!]);

		fireEvent.mouseDown(within(autoRow!).getByRole('button', { name: `Move ${autoLabel}` }));
		fireEvent.dragStart(autoRow!, { dataTransfer: new DataTransfer() });
		dragEvent('drop', simpleRow!, 2);

		expect(bundleRows()).toEqual(['Current bundle', autoLabel, simpleLabel]);
		expect([state(autoLabel), state(simpleLabel)]).toEqual([
			['true', null],
			['false', 'true'],
		]);
		expect(descriptions(simpleLabel)).toEqual([`Same as ${autoLabel}`]);
		expect(bulkState(player).bundles).toEqual([auto, simple]);
		expect(storedBundles(player)).toEqual([auto, simple]);
	});

	it('keeps a bundle hidden until the sim is ready in its stored place when another is dragged', () => {
		init.ready = false;
		const raid = bundle({ gearSet: ['My raid set', false] });
		const simple = bundle({ talents: ['Arms', true], rotation: ['Simple', true] });
		const player = mount({ bundles: [raid, ARMS_FURY, simple] });
		const simpleLabel = 'Current gear · Arms · Simple · Current settings';
		const [furyRow, simpleRow] = screen.getAllByTestId('bulk-bundle');
		place([furyRow!, simpleRow!]);

		fireEvent.mouseDown(within(simpleRow!).getByRole('button', { name: `Move ${simpleLabel}` }));
		fireEvent.dragStart(simpleRow!, { dataTransfer: new DataTransfer() });
		dragEvent('drop', furyRow!, 2);

		expect(bulkState(player).bundles).toEqual([raid, simple, ARMS_FURY]);
	});

	it('shows a bundle whose gear is sent like an earlier one of its group disabled, naming it: without Enchanting the ring enchants drop', () => {
		const stamina = bundle({ gearSet: ['Stamina ring', false], talents: ['Arms', true] });
		const agility = bundle({ gearSet: ['Agility ring', false], talents: ['Arms', true] });
		const gear = {
			...SAVED.gear,
			'Stamina ring': SavedGearSet.toJson(SavedGearSet.create({ gear: ringSpec(6, 7301) })),
			'Agility ring': SavedGearSet.toJson(SavedGearSet.create({ gear: ringSpec(6, 7302) })),
		};
		const player = mount({ saved: { ...SAVED, gear }, bundles: [stamina, agility] });
		const earlier = 'Stamina ring · Arms · Current rotation · Current settings';
		const later = 'Agility ring · Arms · Current rotation · Current settings';

		expect([state(earlier), state(later)]).toEqual([
			['true', null],
			['false', 'true'],
		]);
		expect(descriptions(later)).toEqual([`Same as ${earlier}`]);
		expect(bulkState(player).bundles).toEqual([stamina, agility]);
	});

	it("shows an encounter's card on its label's hover, with no source badge on the current encounter's", async () => {
		mount({ currentEncounter: encounter(120) });
		const label = (name: string) => within(screen.getByTestId('bulk-encounters')).getByText(name, { selector: 'label' });
		// react-tooltip mounts a tooltip before it shows it, so the card is read once the show class is on.
		const shown = () => screen.queryAllByRole('tooltip').filter(tooltip => tooltip.classList.contains('react-tooltip__show'));

		for (const [name, badges] of [
			['Patchwerk', ['Preset']],
			['Council', ['Saved']],
			['Current encounter', []],
		] as const) {
			fireEvent.mouseOver(label(name));
			await waitFor(() => expect(shown()).toHaveLength(1));
			const card = within(shown()[0]!).getByTestId('encounter-card');
			expect(within(card).getByText(name)).toBeTruthy();
			expect(texts(within(card).queryAllByTestId('encounter-card-source'))).toEqual(badges);
			fireEvent.mouseOut(label(name));
			await waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull());
		}
	});

	it('disables an encounter that sims like the ticked current one and a later duplicate of an earlier ticked one, naming it, keeping its stored state', () => {
		const player = mount({
			currentEncounter: encounter(300),
			saved: {
				...SAVED,
				encounters: { ...SAVED.encounters, 'Council copy': SavedEncounter.toJson(SavedEncounter.create({ encounter: encounter(90) })) },
			},
			encounters: [encounterRef('Patchwerk', true), encounterRef('Council'), encounterRef('Council copy')],
		});

		expect(listRows('bulk-encounters', 'bulk-encounter')).toEqual(['Current encounter', 'Patchwerk', 'Council', 'Council copy']);
		expect([state('Patchwerk'), state('Council'), state('Council copy')]).toEqual([
			['false', 'true'],
			['true', null],
			['false', 'true'],
		]);
		expect(descriptions('Patchwerk')).toEqual(['5:00 ±0s · 1 target', 'Same as Current encounter']);
		expect(descriptions('Council copy')).toEqual(['1:30 ±0s · 1 target', 'Same as Council']);

		fireEvent.click(box('Council copy'));
		expect(state('Council copy')).toEqual(['false', 'true']);
		expect(bulkState(player).encounters).toEqual([
			CURRENT_ENCOUNTER_REF,
			encounterRef('Patchwerk', true),
			encounterRef('Council'),
			encounterRef('Council copy'),
		]);

		fireEvent.click(box('Council'));

		expect([state('Council'), state('Council copy')]).toEqual([
			['false', null],
			['true', null],
		]);
		expect(descriptions('Council copy')).toEqual(['1:30 ±0s · 1 target']);
		expect(loadStoredBulkEncounters(player)?.encounters).toEqual([CURRENT_ENCOUNTER_REF, encounterRef('Patchwerk', true), encounterRef('Council copy')]);

		fireEvent.click(box('Current encounter'));

		expect(state('Patchwerk')).toEqual(['true', null]);
		expect(descriptions('Patchwerk')).toEqual(['5:00 ±0s · 1 target']);
	});
});
