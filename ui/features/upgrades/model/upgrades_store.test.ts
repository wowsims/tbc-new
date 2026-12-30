import { describe, expect, it, vi } from 'vitest';

import { RANKING_FIXTURE } from '../testing/ranking_fixture';
import type { PartialRanking } from './engine/rank';
import { appliedSettings } from './settings_state';
import { createUpgradesStore, selectHiddenSources, selectSettledSignature, selectSort } from './upgrades_store';

const [rowA] = RANKING_FIXTURE.items;
const INITIAL_SETTINGS = { iterations: 1000 };
const SCOPE = { specPhase: 'ret:3', defaultGearSetKeys: ['preset:P3'], poolSourceKeys: ['raid:hyjal'] };
const MEASURED = { inputsSignature: 'sig-at-click' };

describe('the run actions', () => {
	it('notifies nobody when a superseded run lands a row', () => {
		const store = createUpgradesStore(INITIAL_SETTINGS);
		store.getState().startRun(2, 1000);
		const listener = vi.fn();
		store.subscribe(listener);

		store.getState().landRow(1, rowA!);
		expect(listener).not.toHaveBeenCalled();

		store.getState().landRow(2, rowA!);
		expect(listener).toHaveBeenCalledOnce();
		expect(store.getState().run).toMatchObject({ status: 'running', landedRows: [rowA] });
	});

	it('keeps the sort the user chose when the next run starts and lands', () => {
		const store = createUpgradesStore(INITIAL_SETTINGS);
		store.getState().startRun(1, 1000);
		store.getState().settleRun(1, RANKING_FIXTURE);
		store.getState().setSort([{ id: 'item', desc: false }]);

		store.getState().startRun(2, 2000);
		expect(selectSort(store.getState())).toEqual([{ id: 'item', desc: false }]);

		store.getState().landRow(2, rowA!);
		store.getState().settleRun(2, RANKING_FIXTURE);
		expect(selectSort(store.getState())).toEqual([{ id: 'item', desc: false }]);
	});

	it('keeps the hidden sources the user chose when the next run starts and lands', () => {
		const store = createUpgradesStore(INITIAL_SETTINGS);
		store.getState().startRun(1, 1000);
		store.getState().settleRun(1, RANKING_FIXTURE);
		store.getState().setHiddenSources(['Black Temple', 'PvP vendor']);

		store.getState().startRun(2, 2000);
		expect(selectHiddenSources(store.getState())).toEqual(['Black Temple', 'PvP vendor']);

		store.getState().landRow(2, rowA!);
		store.getState().settleRun(2, RANKING_FIXTURE);
		expect(selectHiddenSources(store.getState())).toEqual(['Black Temple', 'PvP vendor']);
	});

	it('starts a new run from a finished one, keeping none of its rows or what it was measured on', () => {
		const store = createUpgradesStore(INITIAL_SETTINGS);
		store.getState().startRun(1, 1000, MEASURED);
		store.getState().landRow(1, rowA!);
		store.getState().settleRun(1, RANKING_FIXTURE);

		store.getState().startRun(2, 5000);
		expect(store.getState().run).toEqual({ status: 'running', runId: 2, startedAt: 5000, landedRows: [], stopping: false });
	});
});

describe('appliedSettings', () => {
	it('returns the stored object once a write has stored the defaults', () => {
		const store = createUpgradesStore(INITIAL_SETTINGS);
		store.getState().setPrune(true, SCOPE);
		const stored = store.getState().settings;
		expect(appliedSettings(stored, SCOPE)).toBe(stored);
	});

	it('applies nothing for a page whose spec the tab does not rank', () => {
		const raw = createUpgradesStore(INITIAL_SETTINGS).getState().settings;
		expect(appliedSettings(raw, undefined)).toBe(raw);
	});
});

describe('the user’s settings actions', () => {
	it('applies the defaults and then the toggle in one notification', () => {
		const store = createUpgradesStore(INITIAL_SETTINGS);
		const listener = vi.fn();
		store.subscribe(listener);

		store.getState().toggleGearSet('saved:Tier 5', SCOPE);
		expect(listener).toHaveBeenCalledOnce();
		expect(store.getState().settings).toMatchObject({ selectedSetKeys: ['preset:P3', 'saved:Tier 5'], defaultsFor: 'ret:3' });
	});

	it('keeps a set the user deselected deselected on the next write in the same scope', () => {
		const store = createUpgradesStore(INITIAL_SETTINGS);
		store.getState().toggleGearSet('preset:P3', SCOPE);
		store.getState().setIterations(2000, SCOPE);
		expect(store.getState().settings).toMatchObject({ selectedSetKeys: [], iterations: 2000 });
	});

	it('stores the scope’s defaults on the first write even when the value already holds', () => {
		const store = createUpgradesStore(INITIAL_SETTINGS);
		const listener = vi.fn();
		store.subscribe(listener);

		store.getState().setPrune(false, SCOPE);
		expect(listener).toHaveBeenCalledOnce();
		expect(store.getState().settings).toMatchObject({ selectedSetKeys: ['preset:P3'], prune: false, defaultsFor: 'ret:3' });
	});

	it('notifies nobody when a setting is set to the value it already holds', () => {
		const store = createUpgradesStore(INITIAL_SETTINGS);
		store.getState().setPrune(false, SCOPE);
		const listener = vi.fn();
		store.subscribe(listener);

		store.getState().setPrune(false, SCOPE);
		store.getState().setIterations(1000, SCOPE);
		expect(listener).not.toHaveBeenCalled();
	});

	it('notifies nobody on a second phase change, which has nothing left to forget', () => {
		const store = createUpgradesStore(INITIAL_SETTINGS);
		store.getState().setPrune(true, SCOPE);
		store.getState().resetForNewPhase(['raid:hyjal']);
		const listener = vi.fn();
		store.subscribe(listener);

		store.getState().resetForNewPhase(['raid:hyjal']);
		expect(listener).not.toHaveBeenCalled();
	});
});

describe('run selectors', () => {
	it('gives no settled signature while a run is in flight, and the signature once it is done or stopped', () => {
		const store = createUpgradesStore(INITIAL_SETTINGS);
		store.getState().startRun(1, 1000, MEASURED);
		expect(selectSettledSignature(store.getState())).toBeUndefined();

		store.getState().settleRun(1, RANKING_FIXTURE);
		expect(selectSettledSignature(store.getState())).toBe('sig-at-click');

		store.getState().startRun(2, 2000, MEASURED);
		const partial: PartialRanking & { durationMs: number } = { ...RANKING_FIXTURE, items: [rowA!], complete: false, durationMs: 9 };
		store.getState().settleRun(2, partial);
		expect(selectSettledSignature(store.getState())).toBe('sig-at-click');
	});
});

describe('setSort', () => {
	it('notifies nobody when given the sort it already holds', () => {
		const store = createUpgradesStore(INITIAL_SETTINGS);
		const listener = vi.fn();
		store.subscribe(listener);
		store.getState().setSort(selectSort(store.getState()));
		expect(listener).not.toHaveBeenCalled();
	});
});

describe('the source filter actions', () => {
	it('start with every source shown, or the hidden sources restored', () => {
		expect(selectHiddenSources(createUpgradesStore(INITIAL_SETTINGS).getState())).toEqual([]);
		expect(selectHiddenSources(createUpgradesStore(INITIAL_SETTINGS, { hiddenSources: ['Karazhan'] }).getState())).toEqual(['Karazhan']);
	});

	it('hide and show one source at a time, and set the whole list at once', () => {
		const store = createUpgradesStore(INITIAL_SETTINGS);
		store.getState().toggleHiddenSource('Black Temple');
		store.getState().toggleHiddenSource('Karazhan');
		store.getState().toggleHiddenSource('Black Temple');
		expect(selectHiddenSources(store.getState())).toEqual(['Karazhan']);

		store.getState().setHiddenSources(['Crafted', 'PvP vendor']);
		expect(selectHiddenSources(store.getState())).toEqual(['Crafted', 'PvP vendor']);
		store.getState().setHiddenSources([]);
		expect(selectHiddenSources(store.getState())).toEqual([]);
	});

	it('notify nobody when the list is set to the sources it already hides', () => {
		const store = createUpgradesStore(INITIAL_SETTINGS, { hiddenSources: ['Karazhan'] });
		const listener = vi.fn();
		store.subscribe(listener);
		store.getState().setHiddenSources(['Karazhan']);
		expect(listener).not.toHaveBeenCalled();
	});

	it('leave the run alone, so hiding a source never marks a result stale', () => {
		const store = createUpgradesStore(INITIAL_SETTINGS);
		store.getState().startRun(1, 1000, MEASURED);
		store.getState().settleRun(1, RANKING_FIXTURE);
		const run = store.getState().run;
		store.getState().toggleHiddenSource('Black Temple');
		expect(store.getState().run).toBe(run);
		expect(selectSettledSignature(store.getState())).toBe('sig-at-click');
	});
});
