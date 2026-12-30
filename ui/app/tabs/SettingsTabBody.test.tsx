import { SETTINGS_TAB_ID } from '@features/hooks/useActivateTab';
import { BUFFS_CONFIG, DEBUFFS_CONFIG, PARTY_BUFFS_CONFIG } from '@features/settings/model/buffs_debuffs';
import * as OtherInputs from '@features/settings/model/other_inputs';
import type { RenderableStatOptions } from '@features/settings/model/stat_options';
import { withSelection } from '@features/stat-filters/model/stat_filters';
import { APLRotation } from '@generated/proto/apl';
import { ConsumableType, ConsumesSpec, PartyBuffs, Profession, RaidBuffs, ShattrathFaction, Spec, Stat, TristateEffect } from '@generated/proto/common';
import { Consumable } from '@generated/proto/db';
import { OnUseEffect } from '@generated/proto/spell';
import { UIDatabase } from '@generated/proto/ui';
import i18n from '@i18n/config';
import { UnitStat } from '@sim/proto/stats';
import { FakeIntersectionObserver } from '@testing/apl/dom';
import { stubMatchMedia } from '@testing/media';
import { renderWithHost } from '@testing/react';
import { chipNamed, nameInput, saveButton } from '@testing/saved_panel';
import { makeIndividualSim, serveDatabase } from '@testing/sim/individual_sim';
import { act, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StickyHeaderContext } from '@ui-kit/hooks/useStickyToolbar';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import english from '../../../assets/locales/en/translation.json';
import { SIM_TOUR_STEPS } from '../SimOnboarding/sim_tour';

vi.mock('@sim/workers/worker_pool', async () => (await import('@testing/sim/worker_pool')).idleWorkerPool());

const trackPageView = vi.hoisted(() => vi.fn());
vi.mock('../../tracking/utils', async importOriginal => ({ ...(await importOriginal<typeof import('../../tracking/utils')>()), trackPageView }));

// Not under test here. The buff sections stand in for the rows they are given, and record them.
vi.mock('@features/gear/components/SelectorModal', () => ({ SelectorModal: () => null }));
vi.mock('../PresetConfigurationPicker', () => ({
	PresetConfigurationPicker: ({ categories }: { categories: string[] }) => <h6>Presets: {categories.join(', ')}</h6>,
}));
vi.mock('@sim/hooks/useSimReady', () => ({ useSimReady: () => true }));
vi.mock('@features/encounter', async importOriginal => ({
	...(await importOriginal<typeof import('@features/encounter')>()),
	EncounterPicker: () => null,
	TargetsPicker: () => null,
}));
vi.mock('@features/settings', async importOriginal => ({
	...(await importOriginal<typeof import('@features/settings')>()),
	BuffSection: ({ section, empty, filter, children }: { section: string; empty: boolean; filter?: ReactNode; children: ReactNode }) => (
		<section data-section={section} data-empty={empty}>
			<h6>{section}</h6>
			{filter}
			{children}
		</section>
	),
	StatOptionRows: ({ options }: { options: RenderableStatOptions[] }) => {
		rendered.push(options);
		return null;
	},
	CustomSection: ({ section }: { section: { id: string } }) => <section data-custom-section={section.id} />,
}));

let rendered: RenderableStatOptions[][] = [];
const { SettingsTabBody } = await import('./SettingsTabBody');

const SPEC = {
	autoRotation: () => APLRotation.create(),
	presets: { epWeights: [] },
	playerIconInputs: [] as unknown[],
	displayStats: [UnitStat.fromStat(Stat.StatStrength)],
	// Stamina keeps Blood Pact on offer, so the Party Buffs section renders between the raid buffs and the debuffs.
	epStats: [Stat.StatAttackPower, Stat.StatStamina],
	includeBuffDebuffInputs: [] as unknown[],
	excludeBuffDebuffInputs: [] as unknown[],
	otherInputs: { inputs: [] as unknown[] },
};

const SCROLL_OF_AGILITY = 27498;
const GOBLIN_SAPPER = 10646;
const CONSUMABLES = [
	Consumable.create({ id: SCROLL_OF_AGILITY, type: ConsumableType.ConsumableTypeScroll }),
	Consumable.create({
		id: GOBLIN_SAPPER,
		type: ConsumableType.ConsumableTypeExplosive,
		requiredProfession: Profession.Engineering,
		anyLevel: true,
		itemEffects: [{ effect: { oneofKind: 'onUse', onUse: OnUseEffect.create({ cooldownMs: 300000 }) } }],
	}),
];

// The test setup loads no locale, and the cards are named by theirs.
beforeAll(() => {
	serveDatabase(UIDatabase.create({ consumables: CONSUMABLES }));
	i18n.addResourceBundle('en', 'translation', english, true, true);
});
afterAll(() => void i18n.removeResourceBundle('en', 'translation'));

let layout: ReturnType<typeof stubMatchMedia>;
beforeEach(() => {
	window.localStorage.clear();
	trackPageView.mockClear();
	layout = stubMatchMedia(true, '(min-width: 768px)');
	vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver);
});
afterEach(() => {
	layout.set(true);
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

const simHeader = document.createElement('div');

const setup = async (
	overrides: Partial<typeof SPEC> & { sections?: Array<{ id: string; title: string }> } = {},
	simDisabled = false,
	spec = Spec.SpecDpsWarrior,
) => {
	const config = { ...SPEC, ...overrides };
	const { sim, player, host } = await makeIndividualSim({ config, spec });
	rendered = [];
	// A key of its own per test: the storage hook caches a key's text across a file.
	const prefix = `test-${Math.random()}`;
	const page = (
		<StickyHeaderContext value={simHeader}>
			<SettingsTabBody />
		</StickyHeaderContext>
	);
	renderWithHost(page, {
		...host,
		simDisabled,
		getStorageKey: (keyPart: string) => prefix + keyPart,
		getSavedEncounterStorageKey: () => `${prefix}-encounters`,
	});
	await act(async () => {});
	return { sim, player, host };
};

const card = (name: string) => screen.getByRole('tab', { name: new RegExp(`^${name}`) });
const openCard = async (name: string) => act(async () => void fireEvent.click(card(name)));
const selectedCard = () => screen.getByRole('tab', { selected: true }).dataset.card;
// The blocks and the panels on screen, by their titles.
const shownTitles = () => screen.getAllByRole('heading', { level: 6 }).map(heading => heading.textContent);

const lastRaidPartyAndDebuffLists = () => rendered.slice(-3);
const unpickedOfferCounts = () => lastRaidPartyAndDebuffLists().map(rows => rows.filter(row => !row.config.keptBy).length);
const rowCounts = () => lastRaidPartyAndDebuffLists().map(rows => rows.length);
const section = (name: string) => document.querySelector<HTMLElement>(`[data-section="${name}"]`);

const showAll = async (slot: 'buffs' | 'debuffs') => {
	await act(async () => {
		fireEvent.click(screen.getByTestId(`${slot}-filter-button`));
	});
	act(() => {
		fireEvent.click(screen.getByTestId(`${slot}-filter-all`));
	});
};

describe('SettingsTabBody buff and debuff filters', () => {
	it('offers every buff once the buff filter shows every stat, and leaves the debuffs to their own filter', async () => {
		await setup();
		await openCard('Buffs & Debuffs');
		const [raidBuffs, partyBuffs, debuffs] = unpickedOfferCounts();

		await showAll('buffs');
		expect(unpickedOfferCounts()).toEqual([BUFFS_CONFIG.length, PARTY_BUFFS_CONFIG.length, debuffs]);
		expect(raidBuffs + partyBuffs).toBeLessThan(BUFFS_CONFIG.length + PARTY_BUFFS_CONFIG.length);
	});

	it('offers every debuff once the debuff filter shows every stat, and leaves the buffs to their own filter', async () => {
		await setup();
		await openCard('Buffs & Debuffs');
		const [raidBuffs, partyBuffs, debuffs] = unpickedOfferCounts();
		const all = DEBUFFS_CONFIG.length;
		expect(debuffs).toBeLessThan(all);

		await showAll('debuffs');
		expect(unpickedOfferCounts()).toEqual([raidBuffs, partyBuffs, all]);
	});

	it('lists no kept row until the filter is set, and every row from then on', async () => {
		const { sim } = await setup();
		await openCard('Buffs & Debuffs');
		expect(rowCounts()).toEqual(unpickedOfferCounts());

		act(() => sim.setFilters(withSelection(sim.getFilters(), 'buffs', [])));
		expect(rowCounts().slice(0, 2)).toEqual([BUFFS_CONFIG.length, PARTY_BUFFS_CONFIG.length]);
	});
});

describe('SettingsTabBody buff sections', () => {
	// The options without a stat show whatever the filter says, so the spec leaves them out.
	const untagged = [...BUFFS_CONFIG, ...PARTY_BUFFS_CONFIG].filter(option => !option.stats.length).map(option => option.config);

	it('shows Party Buffs while a party buff the filter hides is picked, and drops it once cleared', async () => {
		const { sim, player } = await setup({ excludeBuffDebuffInputs: untagged });
		await openCard('Buffs & Debuffs');
		const party = player.getParty()!;
		act(() => {
			party.setBuffs(PartyBuffs.create());
			sim.setFilters(withSelection(sim.getFilters(), 'buffs', []));
		});

		act(() => party.setBuffs(PartyBuffs.create({ bloodPact: TristateEffect.TristateEffectRegular })));
		expect(section('party_buffs')).not.toBeNull();

		act(() => party.setBuffs(PartyBuffs.create()));
		expect(section('party_buffs')).toBeNull();
	});

	it('collapses the raid buffs body while the filter hides every stat and no raid buff is picked', async () => {
		const { sim, player } = await setup({ excludeBuffDebuffInputs: untagged });
		await openCard('Buffs & Debuffs');
		expect(section('raid_buffs')?.getAttribute('data-empty')).toBe('false');

		act(() => sim.setFilters(withSelection(sim.getFilters(), 'buffs', [])));
		expect(section('raid_buffs')?.getAttribute('data-empty')).toBe('true');

		act(() => player.getRaid()!.setBuffs(RaidBuffs.create({ arcaneBrilliance: true })));
		expect(section('raid_buffs')?.getAttribute('data-empty')).toBe('false');
	});

	it('keeps the inputs no buff has a row for on screen while the filter hides every row', async () => {
		const inputs = [OtherInputs.TotemTwisting, OtherInputs.ExposeWeaknessUptime];
		const { sim, player } = await setup({ excludeBuffDebuffInputs: untagged, otherInputs: { inputs } });
		await openCard('Buffs & Debuffs');
		act(() => {
			player.getParty()!.setBuffs(PartyBuffs.create());
			sim.setFilters(withSelection(withSelection(sim.getFilters(), 'buffs', []), 'debuffs', []));
		});

		expect(within(section('party_buffs')!).getByRole('checkbox', { name: OtherInputs.TotemTwisting.label })).toBeDefined();
		expect(section('debuffs')?.getAttribute('data-empty')).toBe('false');
		expect(within(section('debuffs')!).getByRole('textbox', { name: OtherInputs.ExposeWeaknessUptime.label })).toBeDefined();
	});
});

describe('SettingsTabBody custom sections', () => {
	const sections = [
		{ id: 'healing-settings', title: 'Healing Settings' },
		{ id: 'healing-inputs', title: 'Healing Inputs' },
	];
	const customSections = () => [...document.querySelectorAll('[data-custom-section]')].map(node => node.getAttribute('data-custom-section'));

	it('shows the sections in a sim', async () => {
		await setup({ sections });

		expect(customSections()).toEqual(['healing-settings', 'healing-inputs']);
	});

	it('keeps the sections in a gear planner', async () => {
		await setup({ sections }, true);

		expect(customSections()).toEqual(['healing-settings', 'healing-inputs']);
	});
});

describe('SettingsTabBody tank inputs', () => {
	const TANK_INPUTS = [
		OtherInputs.TankAssignment,
		OtherInputs.InspirationUptime,
		OtherInputs.IncomingHps,
		OtherInputs.HealingCadence,
		OtherInputs.HealingCadenceVariation,
		OtherInputs.AbsorbFrac,
		OtherInputs.BurstWindow,
		OtherInputs.HpPercentForDefensives,
	];
	const PROTECTION_WARRIOR = { otherInputs: { inputs: [OtherInputs.InputDelay, ...TANK_INPUTS, OtherInputs.InFrontOfTarget] } };
	const HUNTER = { otherInputs: { inputs: [OtherInputs.InputDelay, OtherInputs.TankAssignment] } };

	const block = (name: string) => document.querySelector<HTMLElement>(`[data-block="${name}"]`);
	const rowsOf = (name: string, inputs: ReadonlyArray<{ label: string }>) =>
		inputs.filter(input => within(block(name)!).queryAllByLabelText(input.label).length > 0).map(input => input.label);

	it('shows a protection warrior eight tank rows under Encounter and none under Other', async () => {
		const { sim } = await setup(PROTECTION_WARRIOR, false, Spec.SpecProtectionWarrior);
		await openCard('Encounter');
		act(() => sim.applyDefaults(true, false));

		expect(rowsOf('tank-settings', TANK_INPUTS)).toEqual(TANK_INPUTS.map(input => input.label));
		expect(rowsOf('other-settings', TANK_INPUTS)).toEqual([]);
		expect(rowsOf('other-settings', [OtherInputs.InputDelay, OtherInputs.InFrontOfTarget])).toHaveLength(2);
	});

	it('puts the Tank block before the targets, in one row with them', async () => {
		const { sim } = await setup(PROTECTION_WARRIOR, false, Spec.SpecProtectionWarrior);
		await openCard('Encounter');
		act(() => sim.applyDefaults(true, false));

		expect(block('tank-settings')!.nextElementSibling).toBe(block('targets-settings'));
	});

	it('shows a hunter no Tank block while threat metrics are off', async () => {
		await setup(HUNTER, false, Spec.SpecHunter);
		await openCard('Encounter');

		expect(block('other-settings')).not.toBeNull();
		expect(block('tank-settings')).toBeNull();
	});

	it('shows a hunter the Tank Assignment row once threat metrics are on', async () => {
		const { sim } = await setup(HUNTER, false, Spec.SpecHunter);
		await openCard('Encounter');
		act(() => sim.setShowThreatMetrics(true));

		expect(rowsOf('tank-settings', TANK_INPUTS)).toEqual([OtherInputs.TankAssignment.label]);
	});
});

describe('SettingsTabBody Shattrath faction', () => {
	const faction = () => screen.getByRole('combobox', { name: 'Exalted With' });

	it('is always asked for, and travels with the settings', async () => {
		const { player, host } = await setup();
		expect(faction().textContent).toBe('The Aldor');
		const withAldor = host.toProto();
		await userEvent.click(faction());
		await userEvent.click(screen.getByRole('option', { name: 'The Scryers' }));
		expect(player.getShattFaction()).toBe(ShattrathFaction.ShattrathFactionScryer);

		const withScryers = host.toProto();
		await act(async () => host.fromProto(withAldor));
		expect(faction().textContent).toBe('The Aldor');
		await act(async () => host.fromProto(withScryers));
		expect(faction().textContent).toBe('The Scryers');
	});
});

describe('SettingsTabBody cards', () => {
	it('opens on Character with the four cards', async () => {
		await setup();

		const cards = within(screen.getByRole('tablist', { name: 'Settings sections' })).getAllByRole('tab');
		expect(cards.map(tab => tab.dataset.card)).toEqual(['character', 'encounter', 'consumables', 'buffs']);
		expect(selectedCard()).toBe('character');
		expect(shownTitles()).toEqual(['Player', 'Presets: settings', 'Saved Character']);
		expect(screen.getByRole('tabpanel', { name: /^Character/ })).toBeDefined();
	});

	it('shows the consumables and their save list when Consumables is opened', async () => {
		await setup();
		await openCard('Consumables');

		expect(selectedCard()).toBe('consumables');
		expect(shownTitles()).toEqual(['Consumables', 'Presets: settings', 'Saved Consumables']);
	});

	it('shows the encounter with its presets beside the settings ones', async () => {
		await setup();
		await openCard('Encounter');

		expect(shownTitles()).toEqual(['Encounter', 'Targets', 'Presets: settings, encounter', 'Saved Encounters']);
	});

	it('shows three cards and no debuffs on a gear planner', async () => {
		await setup({}, true);
		expect(screen.getAllByRole('tab').map(tab => tab.dataset.card)).toEqual(['character', 'consumables', 'buffs']);

		await openCard('Buffs');
		expect(shownTitles()).toEqual(['raid_buffs', 'party_buffs', 'Presets: settings', 'Saved Buffs']);
	});

	const save = (name: string) => {
		fireEvent.change(nameInput(), { target: { value: name } });
		fireEvent.click(saveButton());
	};
	const load = (name: string) => fireEvent.click(within(chipNamed(name) as HTMLElement).getByTestId('saved-data-set-name'));

	it.each([
		{
			title: 'Consumables',
			change: ({ player }: Awaited<ReturnType<typeof setup>>) => player.setConsumes(ConsumesSpec.create({ extraIds: [SCROLL_OF_AGILITY] })),
		},
		{ title: 'Encounter', change: ({ sim }: Awaited<ReturnType<typeof setup>>) => sim.encounter.setDuration(77) },
	])('tags the $title card with the save just made or loaded, and drops the tag on a change', async ({ title, change }) => {
		const mounted = await setup();
		await openCard(title);
		save('First');
		save('Second');
		expect(within(card(title)).queryByText('Second')).not.toBeNull();

		load('First');
		expect(within(card(title)).queryByText('First')).not.toBeNull();

		save('Third');
		expect(within(card(title)).queryByText('Third')).not.toBeNull();

		act(() => change(mounted));
		expect(within(card(title)).queryByText('Third')).toBeNull();
	});

	it('sends a page view for an opened card', async () => {
		await setup();
		expect(trackPageView).not.toHaveBeenCalled();

		await openCard('Consumables');
		expect(trackPageView).toHaveBeenCalledExactlyOnceWith('Consumables', 'settings-tab/consumables');
	});
});

describe('SettingsTabBody on a phone', () => {
	beforeEach(() => layout.set(false));

	const summary = () => screen.getByTestId('settings-summary').textContent;

	it('opens on Character under a tab per group, each named by its title alone', async () => {
		await setup();

		const tabs = within(screen.getByRole('tablist', { name: 'Settings sections' })).getAllByRole('tab');
		expect(tabs.map(tab => tab.textContent)).toEqual(['Character', 'Encounter', 'Consumables', 'Buffs & Debuffs']);
		expect(screen.getByRole('tabpanel', { name: 'Character' })).toBeDefined();
		expect(shownTitles()).toEqual(['Player', 'Presets: settings', 'Saved Character']);
	});

	it('opens a group from its tab, with its summary and its presets', async () => {
		await setup();
		await openCard('Consumables');
		expect(screen.getByRole('tabpanel', { name: 'Consumables' })).toBeDefined();
		expect(shownTitles()).toEqual(['Consumables', 'Presets: settings', 'Saved Consumables']);
		expect(summary()).toBe('None selected');
		expect(trackPageView).toHaveBeenCalledExactlyOnceWith('Consumables', 'settings-tab/consumables');

		await openCard('Encounter');
		expect(shownTitles()).toEqual(['Encounter', 'Targets', 'Presets: settings, encounter', 'Saved Encounters']);
	});

	it('names the save the open group matches', async () => {
		const { player } = await setup();
		await openCard('Consumables');
		fireEvent.change(nameInput(), { target: { value: 'Raid night' } });
		fireEvent.click(saveButton());
		expect(summary()).toBe('None selectedRaid night');

		act(() => player.setConsumes(ConsumesSpec.create({ extraIds: [SCROLL_OF_AGILITY] })));
		expect(summary()).toBe('1 selected');
	});

	it('goes to the top of a group opened from far down another, and leaves the page still before its tabs stick', async () => {
		const scrolled = vi.spyOn(Element.prototype, 'scrollIntoView');
		await setup();
		await openCard('Consumables');
		expect(scrolled).not.toHaveBeenCalled();

		const bar = screen.getByTestId('settings-tabs');
		Object.defineProperty(bar, 'clientHeight', { value: 42 });
		act(() => FakeIntersectionObserver.instances.at(-1)!.fire({ intersectionRatio: 0.5 }));
		expect(scrolled).not.toHaveBeenCalled();

		await openCard('Encounter');
		expect(scrolled.mock.contexts).toEqual([screen.getByTestId('settings-summary')]);
	});

	it('keeps the open group as the window changes its width', async () => {
		await setup();
		await openCard('Consumables');
		act(() => layout.set(true));
		expect(selectedCard()).toBe('consumables');

		await openCard('Encounter');
		act(() => layout.set(false));
		expect(screen.getByRole('tab', { selected: true }).textContent).toBe('Encounter');
		expect(shownTitles()).toEqual(['Encounter', 'Targets', 'Presets: settings, encounter', 'Saved Encounters']);
	});
});

// The Goblin Sapper Charge is an engineer's alone.
describe.each([
	{ width: 'a wide screen', wide: true },
	{ width: 'a phone', wide: false },
])('SettingsTabBody groups that are not open on $width', ({ wide }) => {
	beforeEach(() => layout.set(wide));

	it('clear a pick the character can no longer use, and give it back once they can', async () => {
		const { player } = await setup();
		act(() => {
			player.setProfession1(Profession.Engineering);
			player.setConsumes(ConsumesSpec.create({ extraIds: [GOBLIN_SAPPER] }));
		});

		act(() => player.setProfession1(Profession.Alchemy));
		expect(player.getConsumes().extraIds).toEqual([]);

		act(() => player.setProfession1(Profession.Engineering));
		expect(player.getConsumes().extraIds).toEqual([GOBLIN_SAPPER]);
	});

	it('keep what they cleared while the window changes its width', async () => {
		const { player } = await setup();
		act(() => {
			player.setProfession1(Profession.Engineering);
			player.setConsumes(ConsumesSpec.create({ extraIds: [GOBLIN_SAPPER] }));
		});
		act(() => player.setProfession1(Profession.Alchemy));
		expect(player.getConsumes().extraIds).toEqual([]);

		act(() => layout.set(!wide));
		act(() => player.setProfession1(Profession.Engineering));
		expect(player.getConsumes().extraIds).toEqual([GOBLIN_SAPPER]);
	});

	it('open from the tour, which shows what each of its settings steps explains', async () => {
		await setup({ otherInputs: { inputs: [OtherInputs.InputDelay] } });

		const steps = SIM_TOUR_STEPS.filter(step => step.tab === SETTINGS_TAB_ID && step.id !== 'settings_tab');
		expect(steps.map(step => step.id).sort()).toEqual(['buffs', 'consumables', 'encounter', 'other', 'player', 'settings_presets']);
		for (const { id, press, target } of steps) {
			if (press) await act(async () => document.querySelector<HTMLElement>(press)!.click());
			const element = document.querySelector(target!);
			expect(element, id).not.toBeNull();
			expect(element!.closest('[hidden]'), id).toBeNull();
		}
	});
});
