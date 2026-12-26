import { readSavedSettings } from '@features/settings/model/saved_settings';
import { groupOf, savedGroupStorageKey, type SettingsGroup } from '@features/settings/model/settings_groups';
import { APLRotation } from '@generated/proto/apl';
import { ConsumesSpec, Debuffs, Encounter, HealingModel, ItemSlot, Race, RaidBuffs, Spec, Stat } from '@generated/proto/common';
import { SavedEncounter, SavedSettings } from '@generated/proto/ui';
import { DpsWarrior, DpsWarrior_Options } from '@generated/proto/warrior';
import { SimHostProvider } from '@sim/context/SimHostContext';
import type { PresetEncounter, PresetItemSwap, PresetSettings } from '@sim/presets/types';
import { Stats } from '@sim/proto/stats';
import { makeIndividualSim, serveDatabase } from '@testing/sim/individual_sim';
import { swapSet, SWORD, weaponsDatabase } from '@testing/sim/weapons';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { groupPresets, loadGroup } from '../components/SavedSettings/utils';
import type { SettingsCardId } from '../model/card_summaries';
import { useSettingsCards } from './useSettingsCards';

vi.mock('@sim/workers/worker_pool', async () => (await import('@testing/sim/worker_pool')).idleWorkerPool());

beforeAll(() => serveDatabase(weaponsDatabase()));

const ENCOUNTER_KEY = 'saved-encounters';
const INTELLECT = RaidBuffs.create({ arcaneBrilliance: true });
const saved = (parts: Partial<SavedSettings>) => SavedSettings.toJson(SavedSettings.create(parts));
// A whole buffs entry, as the panel saves one: it writes every message of the group.
const buffs = (raidBuffs: RaidBuffs) => saved({ raidBuffs, partyBuffs: {}, playerBuffs: {}, debuffs: Debuffs.create() } as Partial<SavedSettings>);

const setup = async ({
	planner = false,
	spec = Spec.SpecDpsWarrior,
	settings = [],
	itemSwaps = [],
	encounters = [],
}: { planner?: boolean; spec?: Spec; settings?: Array<PresetSettings>; itemSwaps?: Array<PresetItemSwap>; encounters?: Array<PresetEncounter> } = {}) => {
	window.localStorage.clear();
	const config = {
		autoRotation: () => APLRotation.create(),
		epStats: [],
		displayStats: [],
		includeBuffDebuffInputs: [],
		excludeBuffDebuffInputs: [],
		playerIconInputs: [],
		presets: { epWeights: [], settings, itemSwaps, encounters },
	};
	const sim = await makeIndividualSim({ config, spec });
	// A key of its own per test: the storage hook caches a key's text across a file.
	const prefix = `cards-${Math.random()}`;
	const host = {
		...sim.host,
		simDisabled: planner,
		getStorageKey: (keyPart: string) => prefix + keyPart,
		getSavedEncounterStorageKey: () => prefix + ENCOUNTER_KEY,
	};
	return { ...sim, host };
};

type Setup = Awaited<ReturnType<typeof setup>>;

const renderCards = async ({ host }: Setup, lastUsed: Partial<Record<SettingsCardId, string>> = {}) => {
	const { result } = renderHook(() => useSettingsCards(lastUsed), {
		wrapper: ({ children }: { children: ReactNode }) => <SimHostProvider host={host}>{children}</SimHostProvider>,
	});
	await act(async () => {});
	return (id: SettingsCardId) => result.current.find(card => card.id === id);
};

const storeGroup = ({ host }: Setup, group: SettingsGroup, entries: Record<string, unknown>) =>
	window.localStorage.setItem(savedGroupStorageKey(host, group), JSON.stringify(entries));
const storeEncounters = ({ host }: Setup, entries: Record<string, SavedEncounter>) =>
	window.localStorage.setItem(
		host.getSavedEncounterStorageKey(),
		JSON.stringify(Object.fromEntries(Object.entries(entries).map(([name, entry]) => [name, SavedEncounter.toJson(entry)]))),
	);

describe('useSettingsCards', () => {
	it('follows the settings and leaves the Encounter card out on a gear planner', async () => {
		const sim = await setup();
		const card = await renderCards(sim);
		expect(card('buffs')).toMatchObject({ empty: true, icons: [] });

		await act(async () => sim.sim.raid.setBuffs(INTELLECT));
		expect(card('buffs')).toMatchObject({ empty: false, icons: [expect.anything()] });
		expect(card('encounter')).toBeDefined();

		const planner = await renderCards(await setup({ planner: true }));
		expect(planner('character')).toBeDefined();
		expect(planner('encounter')).toBeUndefined();
	});

	describe('a group tag', () => {
		it('names the last equal entry of the user before a preset, and goes with a change', async () => {
			const settings = [{ name: 'Preset', raidBuffs: INTELLECT, partyBuffs: {}, buffs: {}, debuffs: Debuffs.create() } as PresetSettings];
			const presetAlone = await setup({ settings });
			presetAlone.sim.raid.setBuffs(INTELLECT);
			expect((await renderCards(presetAlone))('buffs')?.tag).toBe('Preset');

			const sim = await setup({ settings });
			sim.sim.raid.setBuffs(INTELLECT);
			storeGroup(sim, 'buffs', { First: buffs(INTELLECT), Second: buffs(INTELLECT), Other: buffs(RaidBuffs.create()) });
			const card = await renderCards(sim);
			expect(card('buffs')?.tag).toBe('Second');

			await act(async () => sim.sim.raid.setBuffs(RaidBuffs.create({ bloodlust: true })));
			expect(card('buffs')?.tag).toBeUndefined();
		});

		it('prefers the entry last used while it is still equal', async () => {
			const sim = await setup();
			sim.sim.raid.setBuffs(INTELLECT);
			storeGroup(sim, 'buffs', { First: buffs(INTELLECT), Second: buffs(INTELLECT), Other: buffs(RaidBuffs.create()) });

			expect((await renderCards(sim, { buffs: 'First' }))('buffs')?.tag).toBe('First');
			expect((await renderCards(sim, { buffs: 'Other' }))('buffs')?.tag).toBe('Second');
		});

		it('compares a Character entry without spec options on the rest', async () => {
			const sim = await setup();
			sim.player.setRace(Race.RaceTroll);
			sim.player.setSpecOptions(DpsWarrior_Options.create({ classOptions: { startingRage: 50 } }));
			const live = groupOf(readSavedSettings(sim.host), 'character');
			const spec = { oneofKind: 'dpsWarrior' as const, dpsWarrior: DpsWarrior.create({ options: {} }) };
			storeGroup(sim, 'character', { Plain: saved({ ...live, spec: { oneofKind: undefined } }), 'No Rage': saved({ ...live, spec }) });

			expect((await renderCards(sim))('character')?.tag).toBe('Plain');
		});

		it('names the first of the presets that are equal', async () => {
			const parts = { raidBuffs: INTELLECT, partyBuffs: {}, buffs: {}, debuffs: Debuffs.create() } as Omit<PresetSettings, 'name'>;
			const sim = await setup({
				settings: [
					{ name: 'First', ...parts },
					{ name: 'Second', ...parts },
				],
			});
			sim.sim.raid.setBuffs(INTELLECT);

			expect((await renderCards(sim))('buffs')?.tag).toBe('First');
			expect((await renderCards(sim, { buffs: 'Second' }))('buffs')?.tag).toBe('Second');
		});

		it.each([
			['no item swap', undefined],
			['a swap weapon without bonus stats', { enableItemSwap: true, itemSwap: swapSet({ mainHand: SWORD }) }],
		])('names a loaded Character preset that states %s', async (_, playerOptions) => {
			const sim = await setup({ settings: [{ name: 'Preset', race: Race.RaceTroll, playerOptions }] });
			loadGroup('character')(groupPresets('character')(sim.host.individualConfig.presets, sim.host)[0], sim.host);
			const card = await renderCards(sim);
			expect(card('character')?.tag).toBe('Preset');

			await act(async () => sim.player.itemSwapSettings.setBonusStats(new Stats().withStat(Stat.StatStamina, 1)));
			expect(card('character')?.tag).toBeUndefined();
		});

		it('names a loaded item swap preset whatever else of the character changes', async () => {
			const sim = await setup({ itemSwaps: [{ name: 'Swap', itemSwap: swapSet({ mainHand: SWORD }) }] });
			const card = await renderCards(sim);
			await act(async () => sim.player.setRace(Race.RaceTroll));
			expect(card('character')?.tag).toBeUndefined();

			await act(async () => loadGroup('character')(groupPresets('character')(sim.host.individualConfig.presets, sim.host)[0], sim.host));
			expect(card('character')?.tag).toBe('Swap');

			await act(async () => sim.player.setReactionTime(222));
			expect(card('character')?.tag).toBe('Swap');
		});

		it('names a saved Character entry that holds a swap weapon, and goes with it', async () => {
			const sim = await setup();
			sim.player.itemSwapSettings.setItemSwapSettings(
				true,
				sim.sim.db.lookupItemSwap(swapSet({ mainHand: SWORD })),
				new Stats().withStat(Stat.StatStamina, 5),
			);
			storeGroup(sim, 'character', { Mine: saved(groupOf(readSavedSettings(sim.host), 'character')) });
			const card = await renderCards(sim);
			expect(card('character')?.tag).toBe('Mine');

			await act(async () => sim.player.itemSwapSettings.equipItem(ItemSlot.ItemSlotMainHand, null));
			expect(card('character')?.tag).toBeUndefined();
		});
	});

	it('drops the Character tag and keeps the Consumables one when a swap imbue changes', async () => {
		const sim = await setup();
		sim.player.setConsumes(ConsumesSpec.create({ flaskId: 1, swapMhImbueId: 2 }));
		const live = readSavedSettings(sim.host);
		for (const group of ['character', 'consumables'] as const) storeGroup(sim, group, { Mine: saved(groupOf(live, group)) });
		const card = await renderCards(sim);
		expect([card('character')?.tag, card('consumables')?.tag]).toEqual(['Mine', 'Mine']);

		await act(async () => sim.player.setConsumes(ConsumesSpec.create({ flaskId: 1, swapMhImbueId: 3 })));
		expect([card('character')?.tag, card('consumables')?.tag]).toEqual([undefined, 'Mine']);
	});

	describe('the Encounter tag', () => {
		it("counts a tank's healing model, as the Saved Encounters panel does", async () => {
			const sim = await setup({ spec: Spec.SpecProtectionWarrior });
			const encounter = Encounter.clone(sim.sim.encounter.toProto());
			sim.player.setHealingModel(HealingModel.create({ hps: 500 }));
			storeEncounters(sim, {
				Mine: SavedEncounter.create({ encounter, healingModel: sim.player.getHealingModel() }),
				'Other healing': SavedEncounter.create({ encounter, healingModel: HealingModel.create({ hps: 900 }) }),
			});
			const card = await renderCards(sim);
			expect(card('encounter')?.tag).toBe('Mine');

			await act(async () => sim.player.setHealingModel(HealingModel.create({ hps: 1 })));
			expect(card('encounter')?.tag).toBeUndefined();
		});

		it('names an equal preset without an equal entry of the user', async () => {
			const sim = await setup();
			const encounter = Encounter.clone(sim.sim.encounter.toProto());
			sim.host.individualConfig.presets.encounters = [{ name: 'Hyjal, 3 min', encounter }];

			expect((await renderCards(sim))('encounter')?.tag).toBe('Hyjal, 3 min');
		});
	});
});
