import { BUFFS_CONFIG, DEBUFFS_CONFIG, DEBUFFS_MISC_CONFIG, PARTY_BUFFS_CONFIG } from '@features/settings/model/buffs_debuffs';
import type { RenderableStatOptions } from '@features/settings/model/stat_options';
import { withSelection } from '@features/stat-filters/model/stat_filters';
import { APLRotation } from '@generated/proto/apl';
import { PartyBuffs, RaidBuffs, Stat, TristateEffect } from '@generated/proto/common';
import { UnitStat } from '@sim/proto/stats';
import { renderWithHost } from '@testing/react';
import { makeIndividualSim, serveDatabase } from '@testing/sim/individual_sim';
import { act, fireEvent, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('@sim/workers/worker_pool', async () => (await import('@testing/sim/worker_pool')).idleWorkerPool());

// Everything the tab mounts besides the buff and debuff sections. None of it is under test here.
vi.mock('@features/encounter', () => ({ EncounterPicker: () => null, SavedEncounter: () => null }));
vi.mock('@features/gear/components/SelectorModal', () => ({ SelectorModal: () => null }));
vi.mock('../PresetConfigurationPicker', () => ({ PresetConfigurationPicker: () => null }));
vi.mock('@sim/hooks/useSimReady', () => ({ useSimReady: () => true }));
vi.mock('@features/settings', () => ({
	BuffSection: ({ section, empty, filter, children }: { section: string; empty: boolean; filter?: ReactNode; children: ReactNode }) => (
		<section data-section={section} data-empty={empty}>
			{filter}
			{children}
		</section>
	),
	RaidBuffs: ({ options, miscOptions }: { options: RenderableStatOptions[]; miscOptions: RenderableStatOptions[] }) => {
		rendered.push([...options, ...miscOptions]);
		return null;
	},
	ConsumesFilters: () => null,
	ConsumesPicker: () => null,
	CustomSection: ({ section }: { section: { id: string } }) => <section data-custom-section={section.id} />,
	OtherSettings: () => null,
	PlayerSettings: () => null,
	SavedSettings: () => null,
}));

let rendered: RenderableStatOptions[][] = [];
const { SettingsTabBody } = await import('./SettingsTabBody');

const SPEC = {
	autoRotation: () => APLRotation.create(),
	presets: { epWeights: [] },
	displayStats: [UnitStat.fromStat(Stat.StatStrength)],
	// Stamina keeps Blood Pact on offer, so the Party Buffs section renders between the raid buffs and the debuffs.
	epStats: [Stat.StatAttackPower, Stat.StatStamina],
	includeBuffDebuffInputs: [] as unknown[],
	excludeBuffDebuffInputs: [] as unknown[],
	otherInputs: { inputs: [] },
	encounterPicker: { showExecuteProportion: false },
};

beforeAll(() => serveDatabase());

const setup = async (overrides: Partial<typeof SPEC> & { sections?: Array<{ id: string; title: string }> } = {}, simDisabled = false) => {
	const config = { ...SPEC, ...overrides };
	const { sim, player } = await makeIndividualSim({ config });
	rendered = [];
	renderWithHost(<SettingsTabBody />, { sim, player, individualConfig: config, simDisabled, getStorageKey: (keyPart: string) => `test${keyPart}` });
	return { sim, player };
};

const lastRaidPartyAndDebuffLists = () => rendered.slice(-3);
const unpickedOfferCounts = () => lastRaidPartyAndDebuffLists().map(rows => rows.filter(row => !row.config.keptBy).length);
const rowCounts = () => lastRaidPartyAndDebuffLists().map(rows => rows.length);
const section = (name: string) => document.querySelector(`[data-section="${name}"]`);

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
		const [raidBuffs, partyBuffs, debuffs] = unpickedOfferCounts();

		await showAll('buffs');
		expect(unpickedOfferCounts()).toEqual([BUFFS_CONFIG.length, PARTY_BUFFS_CONFIG.length, debuffs]);
		expect(raidBuffs + partyBuffs).toBeLessThan(BUFFS_CONFIG.length + PARTY_BUFFS_CONFIG.length);
	});

	it('offers every debuff once the debuff filter shows every stat, and leaves the buffs to their own filter', async () => {
		await setup();
		const [raidBuffs, partyBuffs, debuffs] = unpickedOfferCounts();
		const all = DEBUFFS_CONFIG.length + DEBUFFS_MISC_CONFIG.length;
		expect(debuffs).toBeLessThan(all);

		await showAll('debuffs');
		expect(unpickedOfferCounts()).toEqual([raidBuffs, partyBuffs, all]);
	});

	it('lists no kept row until the filter is set, and every row from then on', async () => {
		const { sim } = await setup();
		expect(rowCounts()).toEqual(unpickedOfferCounts());

		act(() => sim.setFilters(withSelection(sim.getFilters(), 'buffs', [])));
		expect(rowCounts().slice(0, 2)).toEqual([BUFFS_CONFIG.length, PARTY_BUFFS_CONFIG.length]);
	});
});

describe('SettingsTabBody sections', () => {
	// The options without a stat show whatever the filter says, so the spec leaves them out.
	const untagged = [...BUFFS_CONFIG, ...PARTY_BUFFS_CONFIG].filter(option => !option.stats.length).map(option => option.config);

	it('shows Party Buffs while a party buff the filter hides is picked, and drops it once cleared', async () => {
		const { sim, player } = await setup({ excludeBuffDebuffInputs: untagged });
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
		expect(section('raid_buffs')?.getAttribute('data-empty')).toBe('false');

		act(() => sim.setFilters(withSelection(sim.getFilters(), 'buffs', [])));
		expect(section('raid_buffs')?.getAttribute('data-empty')).toBe('true');

		act(() => player.getRaid()!.setBuffs(RaidBuffs.create({ arcaneBrilliance: true })));
		expect(section('raid_buffs')?.getAttribute('data-empty')).toBe('false');
	});
});

describe('SettingsTabBody in a gear planner', () => {
	it('leaves the debuffs out and keeps the sections of the spec', async () => {
		await setup({ sections: [{ id: 'curses', title: 'Curses' }] }, true);

		expect(document.querySelector('[data-custom-section="curses"]')).not.toBeNull();
		expect(section('debuffs')).toBeNull();
	});
});
