import { Raid as RaidProto } from '@generated/proto/api';
import { ConsumesSpec, Encounter as EncounterProto, EquipmentSpec, HandType, ItemSpec, WeaponType } from '@generated/proto/common';
import { Consumable } from '@generated/proto/db';
import { UIItem } from '@generated/proto/ui';
import { SimRuns } from '@sim/sim_runs';
import { createSimStore, patchKeyed, patchSlice, PLAYER_FIELDS, seedKeyed, SimRunKind, type SimStore, zeroVersions } from '@sim/state/sim_store';
import { renderWithHost } from '@testing/react';
import { act } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import { SimResultsManager } from '../model/results_manager';
import { useResultFreshness } from './useResultFreshness';

const PLAYER = 1;
// Adamantite Weightstone 28421: a blunt weapon only. Brilliant Wizard Oil 20749: any weapon.
const WEIGHTSTONE = Consumable.create({ id: 28421, weaponSubclassMask: 9264 });
const OIL = Consumable.create({ id: 20749 });
const sword = UIItem.create({ weaponType: WeaponType.WeaponTypeSword, handType: HandType.HandTypeOneHand });

let store: SimStore;
let runs: SimRuns;
let results: SimResultsManager;
let sim: { store: SimStore };

const Probe = () => <span>{String(useResultFreshness())}</span>;

const mount = () => renderWithHost(<Probe />, { sim });

// A run lands its result from inside the run, as the sim's result event does.
const simulate = (duringRun: () => void = () => {}) =>
	act(() =>
		runs.start(SimRunKind.IndividualSim, async () => {
			duringRun();
			results.setSimResult({ request: {} } as never);
		}),
	);

// Gear compares by the batch sim's gear identity key, and the weapon in each hand decides which imbues count.
const gearWith = (itemId: number) =>
	({ asSpec: () => EquipmentSpec.create({ items: [ItemSpec.create({ id: itemId })] }), getEquippedItem: () => ({ item: sword }) }) as never;
const equip = (itemId: number) => patchKeyed(store, 'players', PLAYER, { gear: gearWith(itemId) }, ['gear']);
const consume = (consumables: Partial<ConsumesSpec>) =>
	patchKeyed(store, 'players', PLAYER, { consumables: ConsumesSpec.create(consumables) }, ['consumables']);
const changePlayer = (field: 'gear' | 'talentsString') => (field === 'gear' ? equip(2) : patchKeyed(store, 'players', PLAYER, {}, [field]));

beforeEach(() => {
	store = createSimStore();
	seedKeyed(store, 'players', PLAYER, {
		gear: gearWith(1),
		itemSwapGear: gearWith(1),
		consumables: ConsumesSpec.create(),
		v: zeroVersions(PLAYER_FIELDS),
	} as never);
	runs = new SimRuns(store, { abortType: async () => {} });
	sim = {
		store,
		db: { getConsumable: (id: number) => [WEIGHTSTONE, OIL].find(consumable => consumable.id === id) },
		raid: { toProto: () => RaidProto.create() },
		encounter: { toProto: () => EncounterProto.create() },
	} as never;
	results = new SimResultsManager(sim as never);
});

describe('useResultFreshness', () => {
	it('is null before a result exists', () => {
		expect(mount().container.textContent).toBe('null');
	});

	it('takes a settings change before the database has loaded', () => {
		(sim as { db?: unknown }).db = undefined;
		const { container } = mount();
		act(() => consume({ mhImbueId: OIL.id }));
		expect(container.textContent).toBe('null');
	});

	it('is fresh right after a run', async () => {
		const { container } = mount();
		await simulate();
		expect(container.textContent).toBe('fresh');
	});

	it('turns stale after a gear change', async () => {
		const { container } = mount();
		await simulate();
		act(() => changePlayer('gear'));
		expect(container.textContent).toBe('stale');
	});

	it('reads fresh again once a gear change is undone', async () => {
		const { container } = mount();
		await simulate();
		act(() => equip(2));
		expect(container.textContent).toBe('stale');

		act(() => equip(1));
		expect(container.textContent).toBe('fresh');
	});

	it('turns stale after a consumable change, and reads fresh again once it is undone', async () => {
		consume({ mhImbueId: OIL.id });
		const { container } = mount();
		await simulate();
		act(() => consume({}));
		expect(container.textContent).toBe('stale');

		act(() => consume({ mhImbueId: OIL.id }));
		expect(container.textContent).toBe('fresh');
	});

	it('stays fresh when an imbue the weapon does not take is cleared, as its hidden picker does', async () => {
		consume({ mhImbueId: OIL.id, ohImbueId: WEIGHTSTONE.id, swapOhImbueId: WEIGHTSTONE.id });
		const { container } = mount();
		await simulate();
		act(() => consume({ mhImbueId: OIL.id }));
		expect(container.textContent).toBe('fresh');
	});

	it('stays fresh when the potion and conjured lists saved in the settings are dropped', async () => {
		consume({ mhImbueId: OIL.id, potions: [2], conjuredItems: [3] });
		const { container } = mount();
		await simulate();
		act(() => consume({ mhImbueId: OIL.id }));
		expect(container.textContent).toBe('fresh');
	});

	it('turns stale after a talent change', async () => {
		const { container } = mount();
		await simulate();
		act(() => changePlayer('talentsString'));
		expect(container.textContent).toBe('stale');
	});

	it('lands stale when an input changed while the run was going', async () => {
		const { container } = mount();
		await simulate(() => changePlayer('gear'));
		expect(container.textContent).toBe('stale');
	});

	it('stays fresh after a UI setting and an iterations change', async () => {
		const { container } = mount();
		await simulate();
		act(() => patchSlice(store, 'ui', { showEPValues: true }));
		act(() => patchSlice(store, 'sim', { iterations: 1000 }));
		expect(container.textContent).toBe('fresh');
	});

	it('is fresh again after the next run', async () => {
		const { container } = mount();
		await simulate();
		act(() => changePlayer('gear'));
		await simulate();
		expect(container.textContent).toBe('fresh');
	});
});
