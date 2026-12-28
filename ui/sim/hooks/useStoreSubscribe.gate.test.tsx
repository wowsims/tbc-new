// Does a React binding need state/batch.ts's gate?
//
// The gate exists for direct, non-React store subscribers: a batch() defers their listeners so a
// multi-slice write notifies once with final state. React has its own coalescing, so whether a
// React binding needs `subscribeGated` is a question to settle by measurement. This is that
// measurement, over three bindings of the same store:
//
//   gated    — useStoreSubscribe over a subscribeGated source (what every ported component uses)
//   ungated  — useStoreSubscribe over a raw store.subscribe source
//   useStore — zustand's own React binding, which has no gate at all
import { act, render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useStore } from 'zustand';

import { batch, subscribeGated } from '../state/batch';
import {
	createSimStore,
	deleteKeyed,
	patchSlice,
	PLAYER_FIELDS,
	type PlayerSlice,
	seedKeyed,
	type SimState,
	type SimStore,
	zeroVersions,
} from '../state/sim_store';
import type { StoreSubscribe } from '../state/subscriptions';
import { useStoreSubscribe } from './useStoreSubscribe';

type Counts = { gated: number; ungated: number; useStore: number };

const gatedSource = <U,>(store: SimStore, selector: (s: SimState) => U): StoreSubscribe =>
	((onChange: () => void) => subscribeGated(store.subscribe, selector, onChange)) as StoreSubscribe;

const ungatedSource = <U,>(store: SimStore, selector: (s: SimState) => U): StoreSubscribe =>
	((onChange: () => void) => store.subscribe(selector, onChange)) as StoreSubscribe;

// One value spanning three slices — the shape subscribeAll folds several field sources into.
const triple = (s: SimState) => `${s.sim.iterations}|${s.ui.showEPValues}|${s.encounter.duration}`;

const writeThree = (store: SimStore) => {
	patchSlice(store, 'sim', { iterations: 777 });
	patchSlice(store, 'ui', { showEPValues: !store.getState().ui.showEPValues });
	patchSlice(store, 'encounter', { duration: 42 });
};

describe('the gate at the store level (why it exists)', () => {
	it('collapses a three-slice batch() to one listener fire; raw subscribe fires three times', () => {
		const store = createSimStore();
		const fires = { gated: 0, ungated: 0 };
		const unsubs = [subscribeGated(store.subscribe, triple, () => fires.gated++), store.subscribe(triple, () => fires.ungated++)];

		batch(() => writeThree(store));

		expect(fires).toEqual({ gated: 1, ungated: 3 });
		unsubs.forEach(u => u());
	});

	it('cannot span an await — a batch() closes at the end of its synchronous body', async () => {
		const store = createSimStore();
		const fires = { gated: 0, ungated: 0 };
		const unsubs = [subscribeGated(store.subscribe, triple, () => fires.gated++), store.subscribe(triple, () => fires.ungated++)];

		await batch(async () => {
			patchSlice(store, 'sim', { iterations: 777 });
			await Promise.resolve();
			patchSlice(store, 'ui', { showEPValues: true });
			await Promise.resolve();
			patchSlice(store, 'encounter', { duration: 42 });
		});

		expect(fires).toEqual({ gated: 3, ungated: 3 });
		unsubs.forEach(u => u());
	});
});

// Player.dispose() defers deleteKeyed to a timeout precisely because a subscriber can outlive the
// slice it selects. subscribeWithSelector runs EVERY registered selector on EVERY setState, so the
// `?.` in `s.players[key]?.v[field]` is load-bearing regardless of binding; the question is whether
// a render can also observe the gap.
describe('a slice deleted under a mounted subscriber', () => {
	const KEY = 1;
	const seed = (store: SimStore) => seedKeyed(store, 'players', KEY, { name: 'before', v: zeroVersions(PLAYER_FIELDS) } as unknown as PlayerSlice);

	it('is seen by the selector and by exactly one render, under every binding', () => {
		const stores = { gated: createSimStore(), ungated: createSimStore(), useStore: createSimStore() };
		Object.values(stores).forEach(seed);
		const renders: Counts = { gated: 0, ungated: 0, useStore: 0 };
		const selectorMisses: Counts = { gated: 0, ungated: 0, useStore: 0 };
		const readMisses: Counts = { gated: 0, ungated: 0, useStore: 0 };

		const selectorFor = (column: keyof Counts) => (s: SimState) => {
			if (!s.players[KEY]) selectorMisses[column]++;
			return s.players[KEY]?.v.name;
		};
		const readFor = (store: SimStore, column: keyof Counts) => () => {
			const slice = store.getState().players[KEY];
			if (!slice) readMisses[column]++;
			return slice?.name ?? '(gone)';
		};

		const NameProbe = ({ source, read, column }: { source: StoreSubscribe; read: () => string; column: keyof Counts }) => {
			const value = useStoreSubscribe(source, read);
			renders[column]++;
			return <span>{value}</span>;
		};
		// Hoisted: zustand rebuilds getSnapshot every render, and a fresh selector on top of that
		// would add render passes of its own.
		const useStoreSelector = selectorFor('useStore');
		const UseStoreNameProbe = ({ store, read }: { store: SimStore; read: () => string }) => {
			useStore(store, useStoreSelector);
			renders.useStore++;
			return <span>{read()}</span>;
		};

		const mounted = [
			render(<NameProbe column="gated" source={gatedSource(stores.gated, selectorFor('gated'))} read={readFor(stores.gated, 'gated')} />),
			render(<NameProbe column="ungated" source={ungatedSource(stores.ungated, selectorFor('ungated'))} read={readFor(stores.ungated, 'ungated')} />),
			render(<UseStoreNameProbe store={stores.useStore} read={readFor(stores.useStore, 'useStore')} />),
		];
		mounted.forEach(m => expect(m.container.textContent).toBe('before'));
		const baseline = { ...renders };

		act(() => Object.values(stores).forEach(store => deleteKeyed(store, KEY)));

		mounted.forEach(m => expect(m.container.textContent).toBe('(gone)'));
		expect({
			gated: renders.gated - baseline.gated,
			ungated: renders.ungated - baseline.ungated,
			useStore: renders.useStore - baseline.useStore,
		}).toEqual({ gated: 1, ungated: 1, useStore: 1 });
		// One render each — and one read of the missing slice each. The gap is observable in the
		// render body, so a facade getter that would throw on a missing slice needs the same care
		// under every binding; `?.` is not decoration.
		expect(readMisses).toEqual({ gated: 1, ungated: 1, useStore: 1 });
		// The one place the bindings differ. subscribeWithSelector evaluates a source's selector
		// exactly once per setState; zustand's useStore rebuilds getSnapshot every render, so React
		// re-reads it several times per change (4 at react 19.2.8 / zustand 5.0.15). Cheap for a
		// counter, but a selector that allocates — the array subscribeAll folds — pays it each time.
		expect(selectorMisses.gated).toBe(1);
		expect(selectorMisses.ungated).toBe(1);
		expect(selectorMisses.useStore).toBeGreaterThan(1);
		mounted.forEach(m => m.unmount());
	});
});
