import { groupOf, savedGroupStorageKey, SETTINGS_GROUPS, type SettingsGroup } from '@features/settings/model/settings_groups';
import {
	ConsumesSpec,
	Debuffs,
	IndividualBuffs,
	ItemSlot,
	ItemSpec,
	ItemSwap,
	PartyBuffs,
	Race,
	RaidBuffs,
	Spec,
	type UnitStats,
} from '@generated/proto/common';
import { SavedSettings as SavedSettingsProto } from '@generated/proto/ui';
import { DpsWarrior, DpsWarrior_Options } from '@generated/proto/warrior';
import { specTypeFunctions } from '@sim/proto/spec_functions';
import { Stats } from '@sim/proto/stats';
import { createSimStore } from '@sim/state/sim_store';
import { getEnumValues } from '@sim/utils/collections';
import { renderWithHost } from '@testing/react';
import { chipNamed, chips, nameInput, olderUnitStats, readStored, renderReady, saveButton, source } from '@testing/saved_panel';
import { act, fireEvent } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { SavedSettings } from './SavedSettings';

vi.mock('@sim/state/subscriptions', async () =>
	(await import('@testing/sim/subscriptions')).mockSubscriptions((await import('@testing/saved_panel')).source.subscribe),
);

const savedSettingsModel = vi.hoisted(() => ({
	readSavedSettings: vi.fn(),
	applySavedSettings: vi.fn(),
}));
vi.mock('@features/settings/model/saved_settings', () => savedSettingsModel);

const STRINGS = vi.hoisted(
	() =>
		({
			'settings_tab.saved_character.settings': 'Character',
			'settings_tab.saved_character.title': 'Saved Character',
			'settings_tab.saved_character.settings_name': 'Character Name',
			'settings_tab.saved_character.save_settings': 'Save Character',
			'settings_tab.saved_consumables.settings': 'Consumables',
			'settings_tab.saved_consumables.title': 'Saved Consumables',
			'settings_tab.saved_consumables.settings_name': 'Consumables Name',
			'settings_tab.saved_consumables.save_settings': 'Save Consumes',
			'settings_tab.saved_buffs.settings': 'Buffs & Debuffs',
			'settings_tab.saved_buffs.title': 'Saved Buffs & Debuffs',
			'settings_tab.saved_buffs.settings_name': 'Buffs Name',
			'settings_tab.saved_buffs.save_settings': 'Save Buffs',
			'common.name': 'Name',
		}) as Record<string, string>,
);
vi.mock('@i18n/config', () => ({ default: { t: (key: string) => STRINGS[key] ?? key } }));

const trackEvent = vi.hoisted(() => vi.fn());
vi.mock('../../../../tracking/utils', () => ({ trackEvent }));

const STORAGE_PREFIX = 'mop-warrior-';

// As the live settings hold it with no swap weapon: every slot and the bonus stats.
const WHOLE_SWAP = ItemSwap.create({ items: getEnumValues(ItemSlot).map(() => ItemSpec.create()), prepullBonusStats: new Stats().toProto() });

const settingsWith = (race: Race) => SavedSettingsProto.create({ race, itemSwap: WHOLE_SWAP });
const storedJson = (race: Race) => SavedSettingsProto.toJson(settingsWith(race));
const rageSpec = (startingRage: number): SavedSettingsProto['spec'] => ({
	oneofKind: 'dpsWarrior',
	dpsWarrior: DpsWarrior.create({ options: { classOptions: { startingRage } } }),
});

// Live settings with something set in every group, and every buffs message as the live settings hold them.
const LIVE = SavedSettingsProto.create({
	race: Race.RaceTroll,
	spec: rageSpec(50),
	itemSwap: WHOLE_SWAP,
	consumables: ConsumesSpec.create({ flaskId: 1 }),
	raidBuffs: RaidBuffs.create({ arcaneBrilliance: true }),
	partyBuffs: PartyBuffs.create(),
	playerBuffs: IndividualBuffs.create(),
	debuffs: Debuffs.create(),
});
const OTHER = SavedSettingsProto.create({
	race: Race.RaceOrc,
	consumables: ConsumesSpec.create({ foodId: 2 }),
	raidBuffs: RaidBuffs.create({ bloodlust: true }),
	debuffs: Debuffs.create({ misery: true }),
});

let host: any;
let presets: Array<any>;
let itemSwapPresets: Array<any>;

const setup = () => {
	source.listeners.clear();
	trackEvent.mockClear();
	window.localStorage.clear();
	presets = [];
	itemSwapPresets = [];

	let current = settingsWith(Race.RaceHuman);
	savedSettingsModel.readSavedSettings.mockImplementation(() => current);
	savedSettingsModel.applySavedSettings.mockImplementation((_h: unknown, settings: SavedSettingsProto) => {
		current = settings;
		source.notify();
	});

	let config: { presets: { settings: Array<any>; itemSwaps: Array<any> } } | undefined;
	host = {
		player: { getParty: () => ({}), getSpec: () => Spec.SpecDpsWarrior, specTypeFunctions: specTypeFunctions[Spec.SpecDpsWarrior] },
		sim: { store: createSimStore(), waitForInit: () => Promise.resolve(), raid: {} },
		get individualConfig() {
			config ??= { presets: { settings: presets, itemSwaps: itemSwapPresets } };
			return config;
		},
		getSavedSettingsStorageKey: () => `${STORAGE_PREFIX}__savedSettings__`,
		getStorageKey: (keyPart: string) => `${STORAGE_PREFIX}${keyPart}`,
	};
};

const renderPanel = (group: SettingsGroup = 'character') => renderReady(<SavedSettings group={group} />, host);
const groupKey = (group: SettingsGroup) => savedGroupStorageKey(host, group);
const stored = (group: SettingsGroup = 'character') => readStored(groupKey(group));
const seed = (group: SettingsGroup, entries: Record<string, SavedSettingsProto>) =>
	window.localStorage.setItem(
		groupKey(group),
		JSON.stringify(Object.fromEntries(Object.entries(entries).map(([name, data]) => [name, SavedSettingsProto.toJson(data)]))),
	);
const setLive = (settings: SavedSettingsProto) => savedSettingsModel.readSavedSettings.mockImplementation(() => settings);
const loadChip = (name: string) => fireEvent.click(chipNamed(name).querySelector('[data-testid="saved-data-set-name"]')!);
const lastApplied = (): SavedSettingsProto => savedSettingsModel.applySavedSettings.mock.lastCall![1];
const presetNamesByGroup = async () => {
	const listed: Record<string, Array<string | null>> = {};
	for (const group of SETTINGS_GROUPS) {
		const { unmount } = await renderPanel(group);
		listed[group] = chips('presets').map(chip => chip.textContent);
		unmount();
	}
	return listed;
};

beforeEach(setup);

describe('SavedSettings', () => {
	describe('saving', () => {
		it('writes the current settings under the typed name and shows it as a chip', async () => {
			savedSettingsModel.readSavedSettings.mockReturnValue(settingsWith(Race.RaceOrc));
			await renderPanel();

			fireEvent.change(nameInput(), { target: { value: 'Raiding' } });
			fireEvent.click(saveButton());

			expect(chips('custom').map(chip => chip.textContent)).toEqual(['Raiding']);
			expect(stored()).toEqual({ Raiding: storedJson(Race.RaceOrc) });
			expect(trackEvent).toHaveBeenCalledWith({ action: 'settings', category: 'save', label: 'Character' });
		});

		it('saves only its group', async () => {
			setLive(LIVE);
			await renderPanel('consumables');

			fireEvent.change(nameInput(), { target: { value: 'Raid night' } });
			fireEvent.click(saveButton());

			expect(stored('consumables')['Raid night']).toEqual({ consumables: expect.any(Object) });
			expect(stored('consumables')['Raid night']).toEqual(SavedSettingsProto.toJson(groupOf(LIVE, 'consumables')));
			expect(window.localStorage.getItem(host.getSavedSettingsStorageKey())).toBeNull();
			expect(window.localStorage.getItem(groupKey('character'))).toBeNull();
			expect(window.localStorage.getItem(groupKey('buffs'))).toBeNull();
		});
	});

	describe('loading', () => {
		it('applies a stored set through applySavedSettings and reports it', async () => {
			window.localStorage.setItem(groupKey('character'), JSON.stringify({ Raiding: storedJson(Race.RaceOrc) }));
			await renderPanel();

			loadChip('Raiding');

			expect(savedSettingsModel.applySavedSettings).toHaveBeenCalledTimes(1);
			expect(savedSettingsModel.applySavedSettings.mock.calls[0]![1].race).toBe(Race.RaceOrc);
			expect(trackEvent).toHaveBeenCalledWith({ action: 'settings', category: 'load', label: 'Character' });
		});

		it("loads a settings preset's item swap set with it", async () => {
			const itemSwap = ItemSwap.create({ items: [ItemSpec.create({ id: 15257 })] });
			presets = [{ name: 'Swap', playerOptions: { enableItemSwap: true, itemSwap } }];
			await renderPanel();

			loadChip('Swap');

			const loaded = lastApplied();
			expect(loaded.enableItemSwap).toBe(true);
			expect(loaded.itemSwap).toEqual(itemSwap);
		});

		it("loads a settings preset's spec options with it, and none for a preset without them", async () => {
			presets = [
				{ name: 'Rage', specOptions: DpsWarrior_Options.create({ classOptions: { startingRage: 50 } }) },
				{ name: 'Plain', race: Race.RaceOrc },
			];
			await renderPanel();

			loadChip('Rage');
			expect(lastApplied().spec).toEqual({
				oneofKind: 'dpsWarrior',
				dpsWarrior: DpsWarrior.create({ options: { classOptions: { startingRage: 50 } } }),
			});

			loadChip('Plain');
			expect(lastApplied().spec.oneofKind).toBeUndefined();
		});

		// The item-swap preset holds the settings read when the presets are built, without spec options. A later race
		// change drops it from active, a spec option toggle does not.
		it("bakes the item-swap preset's settings at build time without spec options, which loading it leaves alone", async () => {
			const swapSettings = (race: Race, startingRage: number) =>
				SavedSettingsProto.create({ race, enableItemSwap: true, itemSwap: WHOLE_SWAP, spec: rageSpec(startingRage) });
			let live = swapSettings(Race.RaceHuman, 0);
			savedSettingsModel.readSavedSettings.mockImplementation(() => live);
			savedSettingsModel.applySavedSettings.mockImplementation((_h: unknown, next: SavedSettingsProto) => {
				live = next;
				source.notify();
			});
			itemSwapPresets = [{ name: 'Council Swap', itemSwap: ItemSwap.create() }];
			await renderPanel();

			expect(chipNamed('Council Swap').hasAttribute('data-active')).toBe(true);

			await act(async () => {
				savedSettingsModel.applySavedSettings(host, swapSettings(Race.RaceHuman, 50));
			});
			expect(chipNamed('Council Swap').hasAttribute('data-active')).toBe(true);

			loadChip('Council Swap');
			expect(lastApplied().spec.oneofKind).toBeUndefined();

			await act(async () => {
				savedSettingsModel.applySavedSettings(host, swapSettings(Race.RaceOrc, 50));
			});
			expect(chipNamed('Council Swap').hasAttribute('data-active')).toBe(false);
		});

		it('keeps the live spec options for a Character entry without them', async () => {
			setLive(LIVE);
			seed('character', { Troll: settingsWith(Race.RaceTroll) });
			await renderPanel('character');

			expect(chipNamed('Troll').hasAttribute('data-active')).toBe(true);
			loadChip('Troll');
			expect(lastApplied().spec.oneofKind).toBeUndefined();
		});
	});

	describe('presets', () => {
		it('lists a settings preset in each card it states something for', async () => {
			presets = [
				{
					name: 'Defaults',
					race: Race.RaceOrc,
					specOptions: DpsWarrior_Options.create(),
					consumables: OTHER.consumables,
					raidBuffs: OTHER.raidBuffs,
					debuffs: OTHER.debuffs,
					playerOptions: { distanceFromTarget: 25 },
				},
				{ name: 'Food', consumables: OTHER.consumables },
				{ name: 'Marks', debuffs: OTHER.debuffs },
				{ name: 'Distance', playerOptions: { distanceFromTarget: 5 } },
			];

			expect(await presetNamesByGroup()).toEqual({
				character: ['Defaults', 'Distance'],
				consumables: ['Defaults', 'Food'],
				buffs: ['Defaults', 'Marks'],
			});
		});

		it("loads a settings preset's part for the card it is loaded from", async () => {
			setLive(LIVE);
			presets = [{ name: 'Defaults', race: Race.RaceOrc, consumables: OTHER.consumables, raidBuffs: OTHER.raidBuffs }];
			await renderPanel('consumables');

			loadChip('Defaults');

			const loaded = lastApplied();
			expect(ConsumesSpec.equals(loaded.consumables!, OTHER.consumables!)).toBe(true);
			expect(loaded.race).toBe(Race.RaceTroll);
			expect(RaidBuffs.equals(loaded.raidBuffs!, LIVE.raidBuffs!)).toBe(true);
		});

		it('lists an item swap preset under Character alone', async () => {
			itemSwapPresets = [{ name: 'Council Swap', itemSwap: ItemSwap.create() }];

			expect(await presetNamesByGroup()).toEqual({ character: ['Council Swap'], consumables: [], buffs: [] });
		});
	});

	describe('active entry', () => {
		const storedWithRage = (startingRage: number) => SavedSettingsProto.toJson({ ...settingsWith(Race.RaceHuman), spec: rageSpec(startingRage) });

		beforeEach(() => setLive({ ...settingsWith(Race.RaceHuman), spec: rageSpec(50) }));

		it('shows an entry saved without spec options as active when the rest matches, and fills the name input with it', async () => {
			window.localStorage.setItem(groupKey('character'), JSON.stringify({ Old: storedJson(Race.RaceHuman), 'No Rage': storedWithRage(0) }));
			await renderPanel();

			expect(chipNamed('Old').hasAttribute('data-active')).toBe(true);
			expect(chipNamed('No Rage').hasAttribute('data-active')).toBe(false);
			expect(nameInput().value).toBe('Old');
		});

		it('shows an entry with the live spec options as active, and a settings preset without spec options', async () => {
			presets = [{ name: 'Plain', race: Race.RaceHuman }];
			window.localStorage.setItem(groupKey('character'), JSON.stringify({ Rage: storedWithRage(50) }));
			await renderPanel();

			expect(chipNamed('Rage').hasAttribute('data-active')).toBe(true);
			expect(chipNamed('Plain').hasAttribute('data-active')).toBe(true);
		});

		it("shows an entry saved under an older proto version as active, and stores the swap's bonus stats in the current form", async () => {
			const withSwapStats = (prepullBonusStats: UnitStats) =>
				SavedSettingsProto.create({ race: Race.RaceHuman, spec: rageSpec(50), itemSwap: { ...WHOLE_SWAP, prepullBonusStats } });
			const bonusStats = new Stats().toProto();
			savedSettingsModel.readSavedSettings.mockImplementation(() => withSwapStats(bonusStats));
			window.localStorage.setItem(groupKey('character'), JSON.stringify({ Old: SavedSettingsProto.toJson(withSwapStats(olderUnitStats(bonusStats))) }));
			await renderPanel();

			expect(chipNamed('Old').hasAttribute('data-active')).toBe(true);
			expect(stored()).toEqual({ Old: SavedSettingsProto.toJson(withSwapStats(bonusStats)) });
		});

		it('marks an entry active on its own group alone', async () => {
			let live = LIVE;
			savedSettingsModel.readSavedSettings.mockImplementation(() => live);
			seed('buffs', { Mine: groupOf(LIVE, 'buffs') });
			await renderPanel('buffs');

			expect(chipNamed('Mine').hasAttribute('data-active')).toBe(true);

			await act(async () => {
				live = { ...LIVE, race: Race.RaceOrc, consumables: OTHER.consumables };
				source.notify();
			});
			expect(chipNamed('Mine').hasAttribute('data-active')).toBe(true);

			await act(async () => {
				live = { ...LIVE, raidBuffs: OTHER.raidBuffs };
				source.notify();
			});
			expect(chipNamed('Mine').hasAttribute('data-active')).toBe(false);
		});
	});

	it('titles the Buffs panel with the debuffs outside a gear planner', async () => {
		await renderPanel('buffs');

		expect(document.body.textContent).toContain('Saved Buffs & Debuffs');
	});

	it("shows a settings preset's tooltip", async () => {
		presets = [{ name: 'Council', race: Race.RaceOrc, tooltip: 'For the council fight' }];
		await renderPanel();

		expect(chipNamed('Council').querySelector('[data-testid="saved-data-set-name"]')!.getAttribute('data-tooltip-content')).toBe('For the council fight');
	});

	it('holds the presets back until the sim is ready', async () => {
		presets = [{ name: 'Council', race: Race.RaceOrc }];
		window.localStorage.setItem(groupKey('character'), JSON.stringify({ Mine: storedJson(Race.RaceOrc) }));
		let resolveInit = () => {};
		host.sim.waitForInit = () => new Promise<void>(resolve => (resolveInit = resolve));

		renderWithHost(<SavedSettings group="character" />, host);

		expect(chips('presets')).toHaveLength(0);
		expect(chips('custom').map(chip => chip.textContent)).toEqual(['Mine']);
		await act(async () => resolveInit());
	});

	it('removes a deleted set from its own list alone once confirmed', async () => {
		seed('character', { Raiding: settingsWith(Race.RaceOrc), Other: settingsWith(Race.RaceHuman) });
		seed('buffs', { Raiding: OTHER });
		await renderPanel();

		fireEvent.click(chipNamed('Raiding').querySelector('[data-testid="saved-data-set-delete"]')!);
		const [, confirm] = document.querySelectorAll<HTMLButtonElement>('[data-testid="sim-confirm-popover-actions"] button');
		fireEvent.click(confirm);

		expect(chips('custom').map(chip => chip.textContent)).toEqual(['Other']);
		expect(stored()).toEqual({ Other: storedJson(Race.RaceHuman) });
		expect(Object.keys(stored('buffs'))).toEqual(['Raiding']);
		expect(trackEvent).toHaveBeenCalledWith({ action: 'settings', category: 'delete', label: 'Character' });
	});
});
