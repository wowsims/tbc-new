import { Raid as RaidProto } from '@generated/proto/api';
import { Encounter as EncounterProto, Spec, Stat } from '@generated/proto/common';
import { SimHostProvider } from '@sim/context/SimHostContext';
import { Stats } from '@sim/proto/stats';
import { createSimStore, patchKeyed, patchSlice, PLAYER_FIELDS, type PlayerSlice, seedKeyed, zeroVersions } from '@sim/state/sim_store';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { inputsSignature, pageInputsSignature } from '../model/run_inputs';
import type { RunOutcome, RunSettings } from '../model/run_state';
import { fakeTabHost } from '../testing/fake_tab_host';
import { RANKING_FIXTURE } from '../testing/ranking_fixture';

vi.mock('../model/run', async importOriginal => ({
	...(await importOriginal<typeof import('../model/run')>()),
	createRunContext: () => ({}),
}));

const { useRunStale } = await import('./useRunStale');
const { useUpgradesRun } = await import('./useUpgradesRun');
const { selectRunStatus, useUpgradesStore } = await import('./useUpgradesStore');

let raidName = 'worn gear A';
let epWeights = Stats.fromMap({ [Stat.StatStrength]: 2.2 });
const SETTINGS: RunSettings = { iterations: 500, excludedSources: [], selectedGearSetKeys: [], selectedGearSetItemIds: [], prune: false };
const PLAYER_KEY = 1;

const makePage = () => {
	const store = createSimStore();
	seedKeyed(store, 'players', PLAYER_KEY, { v: zeroVersions(PLAYER_FIELDS) } as PlayerSlice);
	patchSlice(store, 'raid', { composition: [[PLAYER_KEY]] });
	const sim = {
		store,
		raid: { toProto: () => RaidProto.create({ parties: [{ players: [{ name: raidName }] }] }) },
		encounter: { toProto: () => EncounterProto.create({ duration: 180 }) },
		getPhase: () => 3,
	};
	const player = {
		getGear: () => ({ getEquippedItems: () => [] }),
		getSpec: () => Spec.SpecRetributionPaladin,
		getEpWeights: () => epWeights,
	};
	const host = fakeTabHost({ sim, player });
	const wrapper = ({ children }: { children: ReactNode }) => <SimHostProvider host={host}>{children}</SimHostProvider>;
	const signatureNow = (settings: RunSettings) => inputsSignature({ liveKey: pageInputsSignature(sim, player), settings });
	const changeGear = () => {
		raidName = 'worn gear B';
		patchKeyed(store, 'players', PLAYER_KEY, {}, ['gear']);
	};
	const changeWeights = () => {
		epWeights = Stats.fromMap({ [Stat.StatStrength]: 2.2, [Stat.StatMeleeCritRating]: 1.4 });
		patchKeyed(store, 'players', PLAYER_KEY, {}, ['epWeights']);
	};
	const changeSeed = () => patchSlice(store, 'sim', { fixedRngSeed: 7 });
	return { wrapper, signatureNow, changeGear, changeWeights, changeSeed };
};

const mountRun = () => {
	const { wrapper, ...page } = makePage();
	let settle: (outcome: RunOutcome) => void = () => {};
	const runFn = () => new Promise<RunOutcome>(resolve => (settle = resolve));
	const view = renderHook(({ settings }) => ({ ...useUpgradesRun(runFn), status: useUpgradesStore(selectRunStatus), stale: useRunStale(settings) }), {
		wrapper,
		initialProps: { settings: SETTINGS },
	});
	const finishRun = async () => {
		act(() => view.result.current.start(SETTINGS, page.signatureNow(SETTINGS), []));
		await act(async () => settle({ ...RANKING_FIXTURE, durationMs: 10 }));
	};
	return { view, ...page, settle: (outcome: RunOutcome) => settle(outcome), finishRun };
};

beforeEach(() => {
	raidName = 'worn gear A';
	epWeights = Stats.fromMap({ [Stat.StatStrength]: 2.2 });
});

describe('useRunStale', () => {
	it('shows a fresh run as current, and as stale once the gear changes', async () => {
		const { view, settle, signatureNow, changeGear } = mountRun();
		act(() => view.result.current.start(SETTINGS, signatureNow(SETTINGS), []));
		expect(view.result.current.stale).toBe(false);

		await act(async () => settle({ ...RANKING_FIXTURE, durationMs: 10 }));
		expect(view.result.current.status).toBe('done');
		expect(view.result.current.stale).toBe(false);

		act(changeGear);
		expect(view.result.current.stale).toBe(true);
	});

	it('shows a finished run as stale once the EP weights change', async () => {
		const { view, settle, signatureNow, changeWeights } = mountRun();
		act(() => view.result.current.start(SETTINGS, signatureNow(SETTINGS), []));
		await act(async () => settle({ ...RANKING_FIXTURE, durationMs: 10 }));
		expect(view.result.current.stale).toBe(false);

		act(changeWeights);
		expect(view.result.current.stale).toBe(true);
	});

	it('marks a result stale when a tab setting or the iterations change', async () => {
		const { view, finishRun } = mountRun();
		await finishRun();

		view.rerender({ settings: { ...SETTINGS, excludedSources: ['Black Temple'] } });
		expect(view.result.current.stale).toBe(true);
		view.rerender({ settings: { ...SETTINGS, iterations: 2000 } });
		expect(view.result.current.stale).toBe(true);
		view.rerender({ settings: SETTINGS });
		expect(view.result.current.stale).toBe(false);
	});

	it('keeps a result current through an edit the run does not read, and a render with the same settings', async () => {
		const { view, changeSeed, finishRun } = mountRun();
		await finishRun();

		act(changeSeed);
		view.rerender({ settings: { ...SETTINGS } });
		expect(view.result.current.stale).toBe(false);
	});

	it('never renders a fresh result as stale, though the gear changed after the tab mounted', async () => {
		const { wrapper, signatureNow, changeGear } = makePage();
		const seen: boolean[] = [];
		let settle: (outcome: RunOutcome) => void = () => {};
		const view = renderHook(
			() => {
				const tab = useUpgradesRun(() => new Promise<RunOutcome>(resolve => (settle = resolve)));
				seen.push(useRunStale(SETTINGS));
				return { ...tab, status: useUpgradesStore(selectRunStatus) };
			},
			{ wrapper },
		);
		act(changeGear);
		act(() => view.result.current.start(SETTINGS, signatureNow(SETTINGS), []));
		await act(async () => settle({ ...RANKING_FIXTURE, durationMs: 10 }));
		expect(view.result.current.status).toBe('done');
		expect(seen).not.toContain(true);
	});
});
