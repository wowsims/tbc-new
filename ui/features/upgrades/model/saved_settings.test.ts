import type { Env } from '@sim/state/env';
import { describe, expect, it, vi } from 'vitest';

import { memoryStorage } from '../testing/fake_tab_host';
import { RANKING_FIXTURE } from '../testing/ranking_fixture';
import { SAVED_VERSION } from './saved_entry';
import { openSavedUpgradesStore } from './saved_settings';
import { effectiveExcludedSources, zonelessSourceKey } from './settings_pool';

const KEY = '__tbc_new_feral_druid__upgradesSettings__';
const INITIAL_SETTINGS = { iterations: 1000 };

describe('openSavedUpgradesStore', () => {
	it('restores the settings and the sort a user chose in a fresh store', () => {
		const storage = memoryStorage();
		const first = openSavedUpgradesStore(INITIAL_SETTINGS, storage, KEY);
		first.getState().setIterations(5000, undefined);
		first.getState().toggleExcludedSource('raid:hyjal', undefined);
		first.getState().setPrune(true, { specPhase: 'feral:3', defaultGearSetKeys: ['preset:P3'], poolSourceKeys: ['raid:hyjal'] });
		first.getState().setSort([{ id: 'slot', desc: false }]);

		const reloaded = openSavedUpgradesStore(INITIAL_SETTINGS, storage, KEY);

		expect(reloaded.getState().settings).toEqual({
			excludedSources: ['raid:hyjal'],
			selectedSetKeys: ['preset:P3'],
			prune: true,
			iterations: 5000,
			defaultsFor: 'feral:3',
		});
		expect(reloaded.getState().sort).toEqual([{ id: 'slot', desc: false }]);
	});

	it('restores the view toggles a user set in a fresh store', () => {
		const storage = memoryStorage();
		const first = openSavedUpgradesStore(INITIAL_SETTINGS, storage, KEY);
		first.getState().setViewToggle('withSetPotential', true);
		first.getState().setViewToggle('onlyBis', true);
		first.getState().setViewToggle('withSetPotential', false);

		expect(openSavedUpgradesStore(INITIAL_SETTINGS, storage, KEY).getState().view).toEqual({ withSetPotential: false, onlyBis: true });
	});

	it('restores the sources "Filter by source" hides in a fresh store', () => {
		const storage = memoryStorage();
		const first = openSavedUpgradesStore(INITIAL_SETTINGS, storage, KEY);
		first.getState().toggleHiddenSource('Black Temple');
		first.getState().toggleHiddenSource('Crafted');

		expect(openSavedUpgradesStore(INITIAL_SETTINGS, storage, KEY).getState().hiddenSources).toEqual(['Black Temple', 'Crafted']);
	});

	it('restores an entry with no source filter, with every source shown', () => {
		const raw = JSON.stringify({ version: SAVED_VERSION, settings: { iterations: 5000 }, view: { onlyBis: true }, exportFlavour: 'gear' });
		const state = openSavedUpgradesStore(INITIAL_SETTINGS, memoryStorage({ [KEY]: raw }), KEY).getState();
		expect(state.hiddenSources).toEqual([]);
		expect(state.view.onlyBis).toBe(true);
	});

	it('reads a version-1 entry that unticked "Heroic dungeon" as nothing saved, so the run still excludes it', () => {
		const heroic = zonelessSourceKey('heroic');
		const raw = JSON.stringify({ version: 1, settings: { excludedSources: [heroic] } });
		const { excludedSources } = openSavedUpgradesStore(INITIAL_SETTINGS, memoryStorage({ [KEY]: raw }), KEY).getState().settings;
		expect(effectiveExcludedSources(excludedSources, ['Black Temple', heroic])).toContain(heroic);
	});

	it('restores the export panel’s token or gear choice in a fresh store', () => {
		const storage = memoryStorage();
		openSavedUpgradesStore(INITIAL_SETTINGS, storage, KEY).getState().setExportFlavor('gear');
		expect(openSavedUpgradesStore(INITIAL_SETTINGS, storage, KEY).getState().exportFlavour).toBe('gear');
	});

	it('restores token for an entry with no export choice', () => {
		const raw = JSON.stringify({ version: SAVED_VERSION, settings: { iterations: 5000 }, view: { onlyBis: true } });
		const state = openSavedUpgradesStore(INITIAL_SETTINGS, memoryStorage({ [KEY]: raw }), KEY).getState();
		expect(state.exportFlavour).toBe('token');
		expect(state.view.onlyBis).toBe(true);
	});

	it('restores an entry with no view toggles, with the toggles off', () => {
		const raw = JSON.stringify({ version: SAVED_VERSION, settings: { iterations: 5000 }, sort: [{ id: 'slot', desc: true }] });
		const state = openSavedUpgradesStore(INITIAL_SETTINGS, memoryStorage({ [KEY]: raw }), KEY).getState();
		expect(state.settings.iterations).toBe(5000);
		expect(state.sort).toEqual([{ id: 'slot', desc: true }]);
		expect(state.view).toEqual({ withSetPotential: false, onlyBis: false });
	});

	it('stores nothing from a run', () => {
		const storage = memoryStorage();
		const store = openSavedUpgradesStore(INITIAL_SETTINGS, storage, KEY);
		store.getState().startRun(1, 1000, { inputsSignature: 'sig' });
		store.getState().landRow(1, RANKING_FIXTURE.items[0]!);
		expect(storage.entries.has(KEY)).toBe(false);

		store.getState().setIterations(2000, undefined);
		const stored = JSON.parse(storage.entries.get(KEY)!);
		expect(Object.keys(stored).sort()).toEqual(['exportFlavour', 'hiddenSources', 'settings', 'sort', 'version', 'view']);
		expect(JSON.stringify(stored)).not.toContain('sig');
	});

	it('rewrites nothing when a setting is set to the value it already holds', () => {
		const storage = memoryStorage();
		const store = openSavedUpgradesStore(INITIAL_SETTINGS, storage, KEY);
		store.getState().setPrune(true, undefined);
		const setItem = vi.spyOn(storage, 'setItem');

		store.getState().setPrune(true, undefined);
		store.getState().setIterations(1000, undefined);
		expect(setItem).not.toHaveBeenCalled();

		store.getState().setIterations(2000, undefined);
		expect(setItem).toHaveBeenCalledOnce();
	});

	describe('falls back to the defaults without throwing', () => {
		const DEFAULT_STATE = {
			settings: { excludedSources: [], selectedSetKeys: [], prune: false, iterations: 1000 },
			sort: [],
			view: { withSetPotential: false, onlyBis: false },
			exportFlavour: 'token',
			hiddenSources: [],
		};
		const restoredFrom = (raw: string | undefined) => {
			const store = openSavedUpgradesStore(INITIAL_SETTINGS, memoryStorage(raw === undefined ? {} : { [KEY]: raw }), KEY);
			const { settings, sort, view, exportFlavour, hiddenSources } = store.getState();
			return { settings, sort, view, exportFlavour, hiddenSources };
		};
		const saved = (body: object) => JSON.stringify({ version: SAVED_VERSION, ...body });

		it.each([
			['nothing stored', undefined],
			['text that is not JSON', '{oops'],
			['JSON null', 'null'],
			['a bare number', '42'],
			['an array', '[]'],
			['another version', JSON.stringify({ version: SAVED_VERSION + 1, settings: { iterations: 5000 }, sort: [{ id: 'slot', desc: true }] })],
			['no version', JSON.stringify({ settings: { iterations: 5000 }, sort: [{ id: 'slot', desc: true }] })],
			['settings that are not an object', saved({ settings: 'x', sort: 'y' })],
		])('for %s', (_case, raw) => {
			expect(restoredFrom(raw)).toEqual(DEFAULT_STATE);
		});

		it('per field, keeping every field that reads back valid', () => {
			const raw = saved({
				settings: {
					iterations: '5000',
					prune: 'yes',
					excludedSources: ['raid:hyjal', 7],
					selectedSetKeys: ['preset:P3'],
					defaultsFor: 'feral:3',
				},
				sort: [{ id: 'slot', desc: true }],
				view: { withSetPotential: 'yes', onlyBis: true },
				exportFlavour: 'pdf',
				hiddenSources: ['Karazhan', 3],
			});
			expect(restoredFrom(raw)).toEqual({
				settings: { ...DEFAULT_STATE.settings, selectedSetKeys: ['preset:P3'], defaultsFor: 'feral:3' },
				sort: [{ id: 'slot', desc: true }],
				view: { withSetPotential: false, onlyBis: true },
				exportFlavour: 'token',
				hiddenSources: [],
			});
		});

		it.each([
			['a column the table does not have', [{ id: 'gone', desc: true }]],
			[
				'two columns, when the table sorts on one',
				[
					{ id: 'slot', desc: true },
					{ id: 'item', desc: false },
				],
			],
			['a direction that is not a boolean', [{ id: 'slot', desc: 'yes' }]],
		])('for a sort naming %s', (_case, sort) => {
			expect(restoredFrom(saved({ sort })).sort).toEqual([]);
		});

		it('when the storage itself throws', () => {
			const blocked: Env['storage'] = {
				getItem: () => {
					throw new Error('blocked');
				},
				setItem: () => {
					throw new Error('blocked');
				},
				removeItem: () => {},
			};
			const store = openSavedUpgradesStore(INITIAL_SETTINGS, blocked, KEY);
			expect(() => store.getState().setIterations(2000, undefined)).not.toThrow();
			expect(store.getState().settings.iterations).toBe(2000);
		});
	});
});
