import { BulkBuildsProvider } from '@features/bulk/context/BulkBuildsContext';
import { applicableSteps, OnboardingTour } from '@features/onboarding';
import * as OtherInputs from '@features/settings/model/other_inputs';
import { APLRotation_Type as APLRotationType } from '@generated/proto/apl';
import { Drums, EquipmentSpec, IndividualBuffs, ItemSlot, Profession, Spec } from '@generated/proto/common';
import { IndividualSimSettings } from '@generated/proto/ui';
import { SimHostProvider } from '@sim/context/SimHostContext';
import { Player } from '@sim/player/player';
import { PlayerSpecs } from '@sim/player/specs';
import { Sim } from '@sim/sim';
import { registerSpecConfig, type SpecDefinition } from '@sim/spec_config';
import { memoryEnv } from '@testing/sim/memory_env';
import { loadRealDatabase } from '@testing/sim/real_database';
import { makeEquipmentSpec } from '@testing/storybook/fixtures/protos';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import translations from '../../assets/locales/en/translation.json';

// The addon importer asks GitHub for its version as the module loads.
vi.hoisted(() => {
	(globalThis as unknown as { fetch: unknown }).fetch = () => Promise.reject(new Error('offline'));
});

import { SimHostObject } from './individual_sim_ui';
import { SimImportExport } from './SimImportExport';
import { SIM_TOUR_STEPS } from './SimOnboarding/sim_tour';
import { SimPowerTools, SimRunActions } from './SimRunCard';
import { GearTabBody } from './tabs/GearTabBody';
import { RotationTabBody } from './tabs/RotationTabBody';
import { SettingsTabBody } from './tabs/SettingsTabBody';
import { TalentsTabBody } from './tabs/TalentsTabBody';
import { UpgradesRunPanel } from './UpgradesRunSlot';

vi.mock('@sim/workers/worker_pool', async () => (await import('@testing/sim/worker_pool')).idleWorkerPool());
vi.mock('../tracking/utils', () => ({ trackPageView: () => {}, trackEvent: () => {} }));
vi.mock('@i18n/config', () => ({ default: { t: (key: string) => key, language: 'en' } }));

// The spell id old settings stored before the drums became a party buff.
const GREATER_DRUMS_OF_BATTLE = 351355 as number;

// The parts of the shell only TBC has. Each is a place where taking the other game's file whole would drop it without a
// type error, so they run on a real host built from a real spec.
const specs = import.meta.glob<{ default: SpecDefinition<any> }>('../specs/{warrior/dps,warrior/protection,warlock/dps,paladin/holy}/spec.ts');
const loadSpec = async (path: string) => (await specs[`../specs/${path}/spec.ts`]()).default;

const buildHost = async (path: string, { healing = false } = {}) => {
	const def = await loadSpec(path);
	registerSpecConfig(def.spec, def);
	const sim = new Sim({ env: memoryEnv(), storedItems: EquipmentSpec.create() });
	const playerSpec = PlayerSpecs.fromProto(def.spec as Spec);
	const player = new Player(playerSpec, sim);
	if (healing) vi.spyOn(player, 'getPlayerSpec').mockReturnValue({ ...playerSpec, isHealingSpec: true } as never);
	sim.raid.setPlayer(0, player);
	// The host adds to the definition's inputs, and a page builds one host.
	const config = { ...def, otherInputs: { ...def.otherInputs } } as SpecDefinition<any>;
	const host = new SimHostObject({ root: document.body }, player, config);
	await act(() => sim.waitForInit());
	return host;
};

const mount = async (host: SimHostObject<any>, ui: ReactElement) => {
	const view = render(<SimHostProvider host={host}>{ui}</SimHostProvider>);
	await act(async () => {});
	return view;
};

const blocks = () => [...document.querySelectorAll('[data-block]')].map(block => block.getAttribute('data-block'));

beforeAll(async () => {
	await loadRealDatabase();
}, 60_000);

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllEnvs();
	vi.restoreAllMocks();
});

describe('TBC-only parts of the shell', () => {
	it('keeps Suggest Gems with its settings, and Stat Sweep, in the run row', async () => {
		const host = await buildHost('warrior/dps');
		await mount(host, <SimRunActions host={host} sim={host.sim} />);

		const row = within(screen.getByTestId('sim-run-card-run-row'));
		expect(row.getByTestId('suggest-reforges-action-button')).toBeTruthy();
		expect(within(row.getByTestId('suggest-reforges-settings-group')).getAllByRole('button')).toHaveLength(2);
		expect(row.getByTestId('ep-weights-action')).toBeTruthy();
		expect(row.getByTestId('dps-action')).toBeTruthy();
		expect(row.queryByTestId('stat-sweep-action')).toBeNull();

		act(() => host.sim.setShowPowerTools(true));
		expect(row.getByTestId('stat-sweep-action')).toBeTruthy();
	});

	it('leaves the power tools out of the dock’s bar and shows them in its sheet', async () => {
		const host = await buildHost('warrior/dps');
		host.sim.setShowPowerTools(true);
		await mount(
			host,
			<>
				<SimRunActions host={host} sim={host.sim} dock />
				<SimPowerTools host={host} sim={host.sim} />
			</>,
		);

		const bar = within(screen.getByTestId('sim-run-card-run-row'));
		expect(bar.getByTestId('suggest-reforges-action-button')).toBeTruthy();
		expect(bar.getByTestId('dps-action')).toBeTruthy();
		const sheet = within(screen.getByTestId('sim-dock-power-tools'));
		for (const tool of ['stat-sweep-action', 'sim-precision-settings']) {
			expect(bar.queryByTestId(tool)).toBeNull();
			expect(sheet.getByTestId(tool)).toBeTruthy();
		}

		act(() => host.sim.setShowPowerTools(false));
		expect(screen.queryByTestId('sim-dock-power-tools')).toBeNull();
	});

	it('keeps the gem summary in the Gear tab', async () => {
		const host = await buildHost('warrior/dps');
		expect(host.player.getGear().getAllGems().length).toBeGreaterThan(0);
		await mount(host, <GearTabBody />);

		expect(within(screen.getByTestId('summary-table-root')).getAllByTestId('summary-table-row').length).toBeGreaterThan(0);
	});

	it('keeps the stat constraints and the reforge settings of a batch in the run slot', async () => {
		const host = await buildHost('warrior/dps');
		await mount(
			host,
			<BulkBuildsProvider>
				<UpgradesRunPanel />
			</BulkBuildsProvider>,
		);

		expect(screen.getByTestId('bulk-settings-group-options').textContent).toContain('bulk_tab.settings.stat_constraints.label');
		expect(screen.getByTestId('bulk-settings-group-reforge')).toBeTruthy();
	});

	it('migrates old TBC settings before it applies them', async () => {
		const host = await buildHost('warrior/dps');
		const old = host.toProto();
		old.apiVersion = 6;
		old.player!.consumables!.drumsId = GREATER_DRUMS_OF_BATTLE;
		old.partyBuffs!.drums = Drums.DrumsUnknown;

		act(() => host.fromProto(IndividualSimSettings.clone(old)));

		expect(host.sim.raid.getParty(0)!.getBuffs().drums).toBe(Drums.LesserDrumsOfBattle);
		expect(host.player.getConsumes().drumsId).toBe(0);
	});

	it('shows the Expose Weakness inputs of an attack power spec with the debuffs, and Totem Twisting with the party buffs', async () => {
		await mount(await buildHost('warrior/dps'), <SettingsTabBody />);
		const labelled = (block: string) => [...document.querySelectorAll(`[data-block="${block}"] label`)].map(label => label.textContent);

		const uptime = OtherInputs.ExposeWeaknessUptime.label;
		expect(labelled('debuffs-settings')).toEqual([OtherInputs.ExposeWeaknessHunterAgility.label, uptime]);
		expect(labelled('party-buffs-settings')).toContain(OtherInputs.TotemTwisting.label);
		expect(labelled('other-settings')).not.toContain(uptime);
	});

	it('takes the DPS of the Shadow Priest at Vampiric Touch alone', async () => {
		const host = await buildHost('warlock/dps');
		host.player.setBuffs(IndividualBuffs.create({ shadowPriestDps: 1100 }));
		await mount(host, <SettingsTabBody />);

		const boxes = screen.getAllByDisplayValue('1100');
		expect(boxes.map(box => box.closest('[data-block]')?.getAttribute('data-block'))).toEqual(['party-buffs-settings']);
		fireEvent.input(boxes[0], { target: { value: '1300' } });
		fireEvent.change(boxes[0]);
		expect(host.player.getBuffs().shadowPriestDps).toBe(1300);
	});

	it.each([
		['shows', true, 1],
		['skips', false, 0],
	])('%s the healing disclaimer (healing spec: %s)', async (_name, healing, times) => {
		vi.stubEnv('DEV', false);
		const alert = vi.fn();
		vi.stubGlobal('alert', alert);
		await buildHost('warlock/dps', { healing });

		expect(alert).toHaveBeenCalledTimes(times);
		if (healing) expect(alert).toHaveBeenCalledWith('sim.healing_sim_disclaimer');
	});

	it('keeps party buffs, custom sections, imbues and drums in the Settings tab', async () => {
		const host = await buildHost('warlock/dps');
		// Drums are a Leatherworker's.
		host.player.setProfession1(Profession.Leatherworking);
		host.player.setGear(host.sim.db.lookupEquipmentSpec(makeEquipmentSpec({ [ItemSlot.ItemSlotMainHand]: { id: 28768 } })));
		await mount(host, <SettingsTabBody />);

		expect(blocks()).toEqual(expect.arrayContaining(['buffs-settings', 'party-buffs-settings', 'debuffs-settings', 'consumes-settings', 'other-settings']));
		expect(screen.getByTestId('consumes-imbue').childElementCount).toBeGreaterThan(0);
		expect(screen.getByTestId('consumes-drums').childElementCount).toBeGreaterThan(0);
		const titles = screen.getAllByTestId('content-block-title').map(title => title.textContent);
		expect(host.individualConfig.sections).toHaveLength(1);
		expect(titles).toContain(host.individualConfig.sections![0].title);
	});

	it('opens a talent row every five points', async () => {
		const host = await buildHost('warrior/dps');
		await mount(host, <TalentsTabBody />);
		const secondRow = () =>
			within(screen.getAllByTestId('talent-tree')[0])
				.getAllByTestId('talent-picker-root')
				.filter(talent => talent.style.gridRow === '2')
				.map(talent => talent.dataset.canAdd);

		act(() => host.player.setTalentsString('4--'));
		expect(new Set(secondRow())).toEqual(new Set(['false']));
		act(() => host.player.setTalentsString('32--'));
		expect(secondRow()).toContain('true');
	});

	it('names the Sixty Upgrades entries for TBC', async () => {
		expect([translations.import.menu.sixty_upgrades, translations.export.menu.sixty_upgrades_ep]).toEqual(['60U TBC', '60U TBC EP']);
		const host = await buildHost('warrior/dps');
		await mount(host, <SimImportExport />);

		await act(async () => void fireEvent.click(screen.getByTestId('import-link')));
		expect(await screen.findByText('import.menu.sixty_upgrades')).toBeTruthy();
		await act(async () => void fireEvent.click(screen.getByTestId('export-link')));
		expect(await screen.findByText('export.menu.sixty_upgrades_ep')).toBeTruthy();
	});
});

// Every healer page is a gear planner in TBC, so the healer here is one.
describe.each(['warrior/dps', 'warrior/protection', 'paladin/holy'])('the guided tour of %s', path => {
	// The tab strip, the side switch, the result and the results' own tabs are the shell's, which is not mounted here.
	const elsewhere = (id: string) => ['result', 'bulk_tab', 'simulate'].includes(id) || id.endsWith('_tab') || id.startsWith('results_');

	const mountTabs = async () => {
		const host = await buildHost(path);
		await mount(
			host,
			<>
				<SimImportExport />
				<SimRunActions host={host} sim={host.sim} />
				<GearTabBody />
				<SettingsTabBody />
				<TalentsTabBody />
				{!host.simDisabled && <RotationTabBody rotationType={APLRotationType.TypeAuto} />}
			</>,
		);
		const steps = applicableSteps(SIM_TOUR_STEPS, { canSimulate: !host.simDisabled, hasResult: false });
		return steps;
	};

	// The tour passes over a step whose part is missing without a word, so a lost test id would not show otherwise. It
	// mounts every tab and walks the whole tour, which a busy machine does not finish in the default 5 seconds.
	it('holds every part of the tabs and the run card that the tour rings, and reaches the last card', async () => {
		const steps = await mountTabs();
		// A spec with no settings of its own has no such block, and the step says so.
		const missing = steps.filter(step => step.target && !elsewhere(step.id) && !step.optional && !document.querySelector(step.target));
		expect(missing.map(step => step.id)).toEqual([]);

		// happy-dom lays nothing out, and the tour passes over an element with an empty box.
		vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(40, 40, 120, 30));
		vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(() => {});
		vi.useFakeTimers();
		const onEnd = vi.fn();
		const seen: Array<string> = [];
		render(<OnboardingTour steps={steps} text={step => ({ title: step.id, body: step.id })} onEnd={onEnd} />);
		// In short steps, so the effects a step's state change starts run before the clock moves on.
		for (let tick = 0; tick < 2000 && !onEnd.mock.calls.length; tick++) {
			await act(() => vi.advanceTimersByTimeAsync(100));
			const card = screen.queryByTestId('tour-card');
			if (!card) continue;
			seen.push(screen.getByTestId('tour').getAttribute('data-step')!);
			fireEvent.click(within(card).getByTestId('tour-card-next'));
		}
		vi.useRealTimers();

		expect(onEnd.mock.calls[0]?.[0].outcome).toBe('done');
		expect(seen).toEqual(expect.arrayContaining(['gear_list', 'gear_presets', 'enchants', 'settings_presets', 'stat_weights', 'finish']));
		// Nothing of the parts left unmounted is shown.
		expect(seen).not.toContain('bulk_tab');
	}, 30_000);
});
