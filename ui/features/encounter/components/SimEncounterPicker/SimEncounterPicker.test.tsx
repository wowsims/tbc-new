import { APLRotation } from '@generated/proto/apl';
import { Encounter, HealingModel, PresetEncounter, Spec, Target } from '@generated/proto/common';
import { SavedEncounter, UIDatabase } from '@generated/proto/ui';
import i18n from '@i18n/config';
import { renderWithHost } from '@testing/react';
import { chipNamed } from '@testing/saved_panel';
import { makeIndividualSim, serveDatabase } from '@testing/sim/individual_sim';
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import english from '../../../../../assets/locales/en/translation.json';
import { SavedEncounter as SavedEncounterPanel } from '../SavedEncounter';
import { SimEncounterPicker } from './SimEncounterPicker';

vi.mock('@sim/workers/worker_pool', async () => (await import('@testing/sim/worker_pool')).idleWorkerPool());

const STORAGE_KEY = 'sim-encounter-saved';

const encounter = (duration: number, targets = 1) =>
	Encounter.create({ duration, durationVariation: 5, targets: Array.from({ length: targets }, () => Target.create({ level: 73 })) });

const BOSS = PresetEncounter.create({
	path: 'Raid/Boss',
	targets: [{ path: 'Raid/Boss', target: Target.create({ level: 73 }) }],
});

beforeAll(() => {
	serveDatabase(UIDatabase.create({ encounters: [BOSS] }));
	i18n.addResourceBundle('en', 'translation', english, true, true);
});
afterAll(() => {
	i18n.removeResourceBundle('en', 'translation');
});
beforeEach(() => window.localStorage.clear());

const COUNCIL = encounter(90, 3);

const renderPicker = async (ui: ReactElement = <SimEncounterPicker />, spec = Spec.SpecDpsWarrior) => {
	window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ Council: SavedEncounter.toJson(SavedEncounter.create({ encounter: COUNCIL })) }));
	const config = {
		autoRotation: () => APLRotation.create(),
		epStats: [],
		presets: { epWeights: [], encounters: [{ name: 'Patchwerk', encounter: encounter(300), healingModel: HealingModel.create({ hps: 1337 }) }] },
	};
	const { sim, host } = await makeIndividualSim({ spec, config });
	renderWithHost(ui, { ...host, getSavedEncounterStorageKey: () => STORAGE_KEY } as unknown as Record<string, unknown>);
	return sim;
};

const trigger = () => screen.getByRole('combobox');
const summary = () => screen.getByTestId('sim-encounter').querySelector('#sim-encounter-summary')!.textContent;

const pick = async (name: string) => {
	await userEvent.click(trigger());
	await userEvent.click(screen.getByRole('option', { name }));
};

describe('SimEncounterPicker', () => {
	it('offers the presets, then the saved encounters, and loads the one picked into the live encounter', async () => {
		const sim = await renderPicker();
		expect(trigger().textContent).toBe('Custom');

		await userEvent.click(trigger());
		expect(screen.getAllByRole('option').map(option => option.textContent)).toEqual(['Custom', 'Patchwerk', 'Council']);
		await userEvent.click(screen.getByRole('option', { name: 'Council' }));

		expect(sim.encounter.getDuration()).toBe(90);
		expect(sim.encounter.getTargets()).toHaveLength(3);
		expect(trigger().textContent).toBe('Council');
		expect(summary()).toBe('1:30 ±5s · 3 targets');
	});

	it('shows Custom once the loaded encounter is edited', async () => {
		const sim = await renderPicker();
		await pick('Patchwerk');
		expect(trigger().textContent).toBe('Patchwerk');

		act(() => sim.encounter.setDuration(240));

		expect(trigger().textContent).toBe('Custom');
		expect(summary()).toBe('4:00 ±5s · 1 target');
	});

	it('names the encounter the Saved Encounters panel marks as loaded, by the same rule', async () => {
		const sim = await renderPicker(
			<>
				<SimEncounterPicker />
				<SavedEncounterPanel />
			</>,
		);
		await act(async () => {});
		const marked = () => ['Patchwerk', 'Council'].filter(name => chipNamed(name).hasAttribute('data-active'));
		expect([trigger().textContent, marked()]).toEqual(['Custom', []]);

		await pick('Council');
		expect([trigger().textContent, marked()]).toEqual(['Council', ['Council']]);

		// Other target names sim the same.
		act(() => sim.encounter.fromProto(Encounter.create({ ...COUNCIL, targets: COUNCIL.targets.map(target => ({ ...target, name: 'Renamed' })) })));
		expect([trigger().textContent, marked()]).toEqual(['Council', ['Council']]);

		act(() => sim.encounter.setDuration(240));
		expect([trigger().textContent, marked()]).toEqual(['Custom', []]);
	});

	it("gives a picked preset's healing model to a tank", async () => {
		const sim = await renderPicker(<SimEncounterPicker />, Spec.SpecProtectionWarrior);

		await pick('Patchwerk');

		expect(sim.encounter.getDuration()).toBe(300);
		expect(sim.raid.getPlayer(0)!.getHealingModel().hps).toBe(1337);
	});

	it('leaves a player who is not a tank on their own healing model', async () => {
		const sim = await renderPicker();
		const before = sim.raid.getPlayer(0)!.getHealingModel();

		await pick('Patchwerk');

		expect(sim.encounter.getDuration()).toBe(300);
		expect(sim.raid.getPlayer(0)!.getHealingModel()).toEqual(before);
	});

	it('lists a database preset once the database has loaded, and loads its targets and healing model', async () => {
		const config = {
			autoRotation: () => APLRotation.create(),
			epStats: [],
			presets: {
				epWeights: [],
				encounters: [
					{ name: 'Boss', presetPath: BOSS.path, encounter: Encounter.create({ duration: 493 }), healingModel: HealingModel.create({ hps: 828 }) },
				],
			},
		};
		const { sim, host } = await makeIndividualSim({ spec: Spec.SpecProtectionWarrior, config });
		const { db } = sim;
		let finishLoad = () => {};
		vi.spyOn(sim, 'waitForInit').mockReturnValue(new Promise(resolve => (finishLoad = resolve)));
		const loadedDb = vi.spyOn(sim, 'db', 'get').mockReturnValue(null as never);
		renderWithHost(
			<>
				<SimEncounterPicker />
				<SavedEncounterPanel />
			</>,
			{ ...host, getSavedEncounterStorageKey: () => STORAGE_KEY } as unknown as Record<string, unknown>,
		);
		expect(screen.queryByText('Boss')).toBeNull();

		loadedDb.mockReturnValue(db);
		await act(async () => finishLoad());
		await pick('Boss');

		expect(sim.encounter.getDuration()).toBe(493);
		expect(sim.encounter.getTargets()).toHaveLength(1);
		expect(sim.raid.getPlayer(0)!.getHealingModel().hps).toBe(828);
		expect(trigger().textContent).toBe('Boss');
		expect(chipNamed('Boss').hasAttribute('data-active')).toBe(true);
	});
});
