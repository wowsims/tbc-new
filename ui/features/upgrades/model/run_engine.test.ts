import { Spec, Stat } from '@generated/proto/common';
import { SimDatabase } from '@generated/proto/db';
import { Stats } from '@sim/proto/stats';
import type { IndividualSimHost } from '@sim/sim_host';
import { describe, expect, it, vi } from 'vitest';

import { zeroHitStats } from '../testing/engine_fakes';
import {
	bonusOf,
	bsvDps,
	equippedIds,
	JUSTICAR,
	MALORNE,
	modelDps,
	modelSetBonusNames,
	SET_BONUSES,
	SIM_VERSION,
	THUNDERHEART,
	withValues,
} from '../testing/set_bonus_scenario';
import { specEpWeights } from '../testing/spec_ep_weights';
import type { IterationListener, WorkerPoolSimRunner } from './adapters/worker_pool_sim_runner';
import { getItem } from './engine/items';
import type { ItemSlot } from './engine/pool';
import type { RaidSimRequest, SimRunner, SimRunOpts } from './engine/seams/sim-runner';
import { MemoryStore } from './engine/seams/store';
import { SIM_ORDER, type SimOrderName } from './engine/slots';
import { rankForPlayer } from './run';
import type { RunSettings } from './run_state';

vi.mock('@sim/proto/database', importOriginal => import('../testing/database_mock').then(m => m.withTestDatabase(importOriginal)));

type RequestPlayer = {
	database?: { items?: Array<{ id?: number }>; consumables?: Array<{ id?: number }> };
	equipment?: { items?: Array<{ id?: number; gems?: number[] } | undefined> };
};
const firstPlayerOf = (req: RaidSimRequest) => (req as { raid: { parties: Array<{ players: RequestPlayer[] }> } }).raid.parties[0]!.players[0]!;

const PAGE_CONSUMABLE_ID = 22831;
vi.mock('./adapters/skeleton', async () => {
	const { feralSkeleton } = await import('../testing/set_bonus_scenario');
	return {
		currentPageSkeleton: () => {
			const skeleton = feralSkeleton();
			firstPlayerOf(skeleton).database = { consumables: [{ id: PAGE_CONSUMABLE_ID }] };
			return skeleton;
		},
	};
});

const STAFF_OF_INFINITE_MYSTERIES = 28633;
const piece = (itemId: number, slot: ItemSlot, ...zones: string[]) => {
	const sources = zones.map(zone => ({ kind: 'raid' as const, zone }));
	return { itemId, name: `item ${itemId}`, slot, phase: 1, source: sources[0]!, sources };
};
const POOL = [
	piece(THUNDERHEART.shoulder, 'shoulder', 'Black Temple'),
	piece(THUNDERHEART.chest, 'chest', 'Black Temple', 'Hyjal Summit'),
	piece(THUNDERHEART.legs, 'legs', 'Hyjal Summit'),
	piece(JUSTICAR.chest, 'chest', 'Karazhan'),
	piece(JUSTICAR.shoulder, 'shoulder', 'Karazhan'),
	piece(JUSTICAR.hands, 'hands', 'Karazhan'),
	piece(JUSTICAR.legs, 'legs', 'Karazhan'),
	piece(STAFF_OF_INFINITE_MYSTERIES, 'weapon', 'Karazhan'),
];
const THUNDERHEART_IDS: ReadonlySet<number> = new Set(Object.values(THUNDERHEART));
const SMOOTH_DAWNSTONE = 24048;
const BOLD_LIVING_RUBY = 24027;
vi.mock('./data/data', async importOriginal => ({
	...(await importOriginal<typeof import('./data/data')>()),
	poolFor: (_host: unknown, _presets: unknown, phase: number) =>
		POOL.map(e => (THUNDERHEART_IDS.has(e.itemId) ? { ...e, bisTags: ['BiS'], bisSets: [`P${phase} BiS`] } : e)),
}));

const ITEM_VALUE = withValues(Object.values(JUSTICAR).map(id => [id, -30] as const));
const SET_TABLE = { ...SET_BONUSES, 626: { b2: 0, b4: 0 } };
const setIdOf = (id: number) => getItem(id)?.setId;

const feralPage = (phase = 5, epWeights = specEpWeights('feral')) => {
	const worn: Partial<Record<SimOrderName, number>> = { hands: THUNDERHEART.hands, shoulder: MALORNE.shoulder, chest: MALORNE.chest };
	const equipped = SIM_ORDER.map(slot => (worn[slot] ? { id: worn[slot], gems: [] } : null));
	return {
		sim: { waitForInit: () => Promise.resolve(), getPhase: () => phase },
		player: {
			getSpec: () => Spec.SpecFeralCatDruid,
			getName: () => 'Tester',
			getEpWeights: () => epWeights,
			getGear: () => ({ getEquippedItems: () => equipped }),
			itemSwapSettings: { getGear: () => ({ toDatabase: () => SimDatabase.create() }) },
		},
		individualConfig: { presets: { gear: [] } },
	} as unknown as IndividualSimHost<Spec>;
};

const modelRunner = (concurrency = 2) => {
	const opts: SimRunOpts[] = [];
	const requests: RaidSimRequest[] = [];
	const counts = { inFlight: 0, peakInFlight: 0 };
	const runner: SimRunner & Pick<WorkerPoolSimRunner, 'concurrency' | 'onIterations'> = {
		concurrency,
		onIterations: (_listener: IterationListener) => () => {},
		version: () => Promise.resolve(SIM_VERSION),
		computeStats: zeroHitStats,
		run: async (req: RaidSimRequest, runOpts: SimRunOpts) => {
			opts.push({ ...runOpts });
			requests.push(req);
			counts.peakInFlight = Math.max(counts.peakInFlight, ++counts.inFlight);
			await new Promise(resolve => setTimeout(resolve, 0));
			counts.inFlight--;
			const dps = modelDps(equippedIds(req), setIdOf, ITEM_VALUE, SET_TABLE);
			return {
				dps,
				stdev: 30,
				iterationsDone: runOpts.iterations,
				simVersion: SIM_VERSION,
				...(runOpts.saveAllValues === true ? { allValues: new Array<number>(runOpts.iterations).fill(dps) } : {}),
			};
		},
		activeSetBonuses: async (req: RaidSimRequest) => modelSetBonusNames(equippedIds(req), setIdOf, SET_TABLE),
	};
	return { runner: runner as unknown as WorkerPoolSimRunner, opts, requests, counts };
};

class CountingStore extends MemoryStore {
	puts = 0;
	override async put<T>(key: string, value: T): Promise<void> {
		this.puts++;
		return super.put(key, value);
	}
}

const rank = (settings: RunSettings, { page = feralPage(), runner = modelRunner().runner, store = new MemoryStore() } = {}) =>
	rankForPlayer(page, settings, { signal: new AbortController().signal, onLanded: () => {}, getRunContext: () => ({ simRunner: runner, store }) });

const rankedIds = (result: { items: ReadonlyArray<{ itemId: number }> }) => new Set(result.items.map(row => row.itemId));

const gemsSentIn = (requests: readonly RaidSimRequest[], itemId: number) =>
	new Set(
		requests.flatMap(req => (firstPlayerOf(req).equipment?.items ?? []).filter(item => item?.id === itemId).map(item => JSON.stringify(item?.gems ?? []))),
	);

describe('rankForPlayer over the engine', () => {
	it('sims at its iterations on the runner and store it was given, measures the worn and reachable set bonuses, and runs the set screen', async () => {
		const { runner, opts } = modelRunner();
		const store = new CountingStore();
		const result = await rank({ iterations: 500 }, { runner, store });

		expect(result).toMatchObject({ complete: true, runner: 'WorkerPoolSimRunner' });
		expect(new Set(opts.filter(o => o.saveAllValues !== true).map(o => o.iterations))).toEqual(new Set([500]));
		expect(store.puts).toBeGreaterThan(0);
		expect(bsvDps(result, 640, 2)).toBeCloseTo(40, 6);
		const fourPiece = bonusOf(result, 676, 4);
		expect(fourPiece?.sameGearDps).toBeCloseTo(80, 6);
		expect(result.setScreen?.mode).toBe('on');
		expect(result.setScreen?.sets.map(s => [s.setId, s.kept, s.reason])).toEqual([
			[626, false, 'exact-zero'],
			[676, true, 'top-k'],
		]);
		expect(bonusOf(result, 626, 2)).toBeUndefined();
	});

	it('ranks at the page’s phase, with the BiS lists of the pool built for that phase', async () => {
		const result = await rank({ iterations: 500 }, { page: feralPage(3) });

		expect(result.assumptions.maxPhase).toBe(3);
		const thunderheartRows = result.items.filter(row => THUNDERHEART_IDS.has(row.itemId));
		expect(thunderheartRows).toHaveLength(3);
		expect(thunderheartRows.map(row => row.bisSets)).toEqual([['P3 BiS'], ['P3 BiS'], ['P3 BiS']]);
	});

	it('with prune on, ranks only the pool items in the selected gear sets', async () => {
		const selected = [THUNDERHEART.shoulder, THUNDERHEART.chest, THUNDERHEART.legs];
		const result = await rank({ iterations: 500, prune: true, selectedGearSetItemIds: selected });

		expect(rankedIds(result)).toEqual(new Set(selected));
	});

	it('with a raid excluded, ranks none of the pool items that drop only there', async () => {
		const result = await rank({ iterations: 500, excludedSources: ['Black Temple'] });

		expect(rankedIds(result)).toEqual(new Set(POOL.map(e => e.itemId).filter(id => id !== THUNDERHEART.shoulder)));
	});

	it.each([
		['strength', Stat.StatStrength, BOLD_LIVING_RUBY],
		['crit rating', Stat.StatMeleeCritRating, SMOOTH_DAWNSTONE],
	])('fills candidates’ sockets by the page’s EP weights, when they value only %s', async (_stat, stat, gem) => {
		const { runner, requests } = modelRunner();
		await rank({ iterations: 500 }, { page: feralPage(5, Stats.fromMap({ [stat]: 1 })), runner });

		expect(gemsSentIn(requests, THUNDERHEART.legs)).toEqual(new Set([JSON.stringify([gem])]));
	});

	it('sends each sim with the page’s item database, running as many sims at once as the runner allows', async () => {
		const { runner, requests, counts } = modelRunner(3);
		await rank({ iterations: 500 }, { runner });

		expect(requests.length).toBeGreaterThan(0);
		for (const req of requests) {
			const database = firstPlayerOf(req).database;
			expect(database?.consumables?.map(row => row.id)).toEqual([PAGE_CONSUMABLE_ID]);
			const rowIds = new Set(database?.items?.map(row => row.id));
			expect(equippedIds(req).filter(id => id > 0 && !rowIds.has(id))).toEqual([]);
		}
		expect(counts.peakInFlight).toBe(3);
	});
});
