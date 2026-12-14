import { SAVED_VERSION } from '@features/upgrades/model/saved_entry';
import { flushPromises, memoryStorage } from '@features/upgrades/testing/fake_tab_host';
import { Spec } from '@generated/proto/common';
import { act, render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const loaded = { data: false };

beforeEach(() => {
	vi.resetModules();
	loaded.data = false;
	vi.doMock('@features/upgrades/model/data/data', async importOriginal => {
		loaded.data = true;
		return importOriginal();
	});
});

const pageModules = async () => {
	const [{ UpgradesTabBody }, { SimHostProvider }, { createSimStore, patchSlice }, { fakeTabHost }] = await Promise.all([
		import('./UpgradesTabBody'),
		import('@sim/context/SimHostContext'),
		import('@sim/state/sim_store'),
		import('@features/upgrades/testing/fake_tab_host'),
	]);
	return { UpgradesTabBody, SimHostProvider, createSimStore, patchSlice, fakeTabHost };
};

const KEY = '__upgrades_test__upgradesSettings__';
const savedEntry = (settings: object) =>
	JSON.stringify({ version: SAVED_VERSION, settings, sort: [{ id: 'source', desc: true }], view: {}, exportFlavour: 'gear' });

const closedPage = async (
	storage: ReturnType<typeof memoryStorage>,
	{ load, startPhase = 3 }: { load?: (setPhase: (phase: number) => void) => void; startPhase?: number } = {},
) => {
	const { UpgradesTabBody, SimHostProvider, createSimStore, patchSlice, fakeTabHost } = await pageModules();
	const store = createSimStore();
	const setPhase = (phase: number) => patchSlice(store, 'sim', { phase });
	setPhase(startPhase);
	let finish!: () => void;
	const init = new Promise<void>(resolve => (finish = resolve));
	if (load) void init.then(() => load(setPhase));
	const host = fakeTabHost({
		sim: { store, env: { storage }, waitForInit: () => init, getPhase: () => store.getState().sim.phase },
		player: { getSpec: () => Spec.SpecRetributionPaladin },
	});
	render(
		<SimHostProvider host={host}>
			<div role="tabpanel" hidden>
				<UpgradesTabBody />
			</div>
		</SimHostProvider>,
	);
	return {
		setPhase,
		finishInit: async () => {
			finish();
			await act(flushPromises);
		},
	};
};

describe('UpgradesTabBody while its tab has not been opened', () => {
	it('downloads none of the tab’s data on a phase change', async () => {
		const page = await closedPage(memoryStorage({ [KEY]: savedEntry({ selectedSetKeys: [], defaultsFor: 'ret:3' }) }));
		await page.finishInit();

		act(() => page.setPhase(4));
		await act(flushPromises);
		await vi.dynamicImportSettled();

		expect(loaded.data).toBe(false);
	});

	it('saves a phase change as the saved sets’ reset, and keeps every other saved choice', async () => {
		const storage = memoryStorage({
			[KEY]: savedEntry({ selectedSetKeys: [], excludedSources: ['Hyjal Summit'], iterations: 4321, defaultsFor: 'ret:3' }),
		});
		const page = await closedPage(storage);
		await page.finishInit();

		act(() => page.setPhase(4));

		expect(JSON.parse(storage.entries.get(KEY)!)).toEqual({
			version: SAVED_VERSION,
			settings: { selectedSetKeys: [], excludedSources: ['Hyjal Summit'], iterations: 4321 },
			sort: [{ id: 'source', desc: true }],
			view: {},
			exportFlavour: 'gear',
		});
	});

	it('keeps, through a phase round trip, an exclusion the middle phase does not offer', async () => {
		await import('@features/upgrades/model/data/data');
		expect(loaded.data).toBe(true);
		const onlyAt4 = "Zul'Aman";
		const storage = memoryStorage({ [KEY]: savedEntry({ selectedSetKeys: ['preset:4:P4'], excludedSources: [onlyAt4], defaultsFor: 'ret:4' }) });
		const page = await closedPage(storage, { startPhase: 4 });
		await page.finishInit();

		act(() => page.setPhase(3));
		act(() => page.setPhase(4));

		expect(JSON.parse(storage.entries.get(KEY)!).settings).toEqual({ selectedSetKeys: [], excludedSources: [onlyAt4] });
	});

	it('writes nothing on a phase change when the page has saved no settings', async () => {
		const storage = memoryStorage();
		const page = await closedPage(storage);
		await page.finishInit();

		act(() => page.setPhase(4));
		await act(flushPromises);
		await vi.dynamicImportSettled();

		expect(storage.entries.size).toBe(0);
	});

	it('keeps the saved sets through the page’s own start-up phase write', async () => {
		const saved = savedEntry({ selectedSetKeys: ['preset:4:P4'], defaultsFor: 'ret:4' });
		const storage = memoryStorage({ [KEY]: saved });
		const page = await closedPage(storage, { load: setPhase => setPhase(4) });

		await page.finishInit();

		expect(storage.entries.get(KEY)).toBe(saved);
	});
});
