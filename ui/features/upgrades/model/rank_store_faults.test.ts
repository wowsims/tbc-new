import { describe, expect, it, vi } from 'vitest';

import { MALORNE, NEUTRAL_HANDS_LEGS, runScenario, type Scenario, TH_POOL, wornGear } from '../testing/set_bonus_scenario';
import { type PartialRanking, RankError, type Ranking } from './engine/rank-types';
import { MemoryStore, type Store } from './engine/seams/store';

vi.mock('@sim/proto/database', importOriginal => import('../testing/database_mock').then(m => m.withTestDatabase(importOriginal)));

type StoreCall = {
	method: 'get' | 'put';
	key?: string;
	caller?: string;
};

const STORE_WRAPPER_FRAME = /^\s*at (async )?(readCachedSim|cacheSimResult|simOrFailure) /;

const engineCallerOf = (stack: string): string | undefined => {
	const frames = stack.split('\n');
	const callerFrame = frames.find((frame, index) => STORE_WRAPPER_FRAME.test(frames[index - 1] ?? '') && !STORE_WRAPPER_FRAME.test(frame));
	return callerFrame?.match(/model\/engine\/([\w-]+\.ts:\d+)/)?.[1];
};

class FaultingStore implements Store {
	readonly calls: StoreCall[] = [];
	private readonly inner = new MemoryStore();
	constructor(private readonly faultAt: number | undefined) {}

	private enter(method: StoreCall['method'], key?: string): void {
		const caller = engineCallerOf(new Error().stack ?? '');
		this.calls.push({ method, ...(key !== undefined ? { key } : {}), ...(caller !== undefined ? { caller } : {}) });
		if (this.calls.length === this.faultAt) throw new Error(`store fault at call ${this.faultAt}`);
	}

	async get<T>(key: string): Promise<T | undefined> {
		this.enter('get', key);
		return this.inner.get<T>(key);
	}
	async put<T>(key: string, value: T): Promise<void> {
		this.enter('put', key);
		return this.inner.put(key, value);
	}
}

const SCREENED_MALORNE_RUN: Scenario = {
	worn: wornGear({ hands: MALORNE.hands, legs: MALORNE.legs }),
	pool: [...TH_POOL, ...NEUTRAL_HANDS_LEGS],
	setScreenMode: 'on',
	seeds: 'engine-default',
};

async function runWithFault(faultAt?: number, stopDuringCall?: number, store = new FaultingStore(faultAt)) {
	const outcome = await runScenario({
		...SCREENED_MALORNE_RUN,
		store,
		...(stopDuringCall === undefined ? {} : { stopDuringCall }),
	}).then(
		({ ranking }) => ({ ranking }),
		(error: unknown) => ({ error }),
	);
	return { calls: store.calls, outcome };
}

async function endingWithFaultAt(n: number): Promise<string> {
	const { outcome } = await runWithFault(n);
	if ('ranking' in outcome) {
		return `ranked; notes: ${outcome.ranking.substitutions.map(s => `${s.field}: ${s.detail.split('\n')[0]}`).join(' | ')}`;
	}
	if (outcome.error instanceof RankError) {
		return `RankError(${outcome.error.kind}): ${outcome.error.message}`;
	}
	return `${(outcome.error as Error)?.name ?? typeof outcome.error}: ${(outcome.error as Error)?.message ?? String(outcome.error)}`;
}

const cleanRun = await runWithFault();
const firstCallPerCaller = new Map<string, [number, string, string]>();
cleanRun.calls.forEach(({ method, caller }, index) => {
	if (caller === undefined) throw new Error(`store call ${index + 1} has no engine caller`);
	const read = method === 'get' ? 'read' : 'write';
	if (!firstCallPerCaller.has(`${read} ${caller}`)) firstCallPerCaller.set(`${read} ${caller}`, [index + 1, read, caller]);
});
const faultedCalls = [...firstCallPerCaller.values()];

describe('rankUpgrades: a store read or write that fails', () => {
	it('is tried in a run that, with no fault, ranks and measures the set bonuses and the worn set ladder', () => {
		if (!('ranking' in cleanRun.outcome)) throw new Error('the run with no fault failed');
		expect(cleanRun.outcome.ranking.setBonuses?.length).toBeGreaterThan(0);
		expect(cleanRun.outcome.ranking.wornSetLadder?.length).toBeGreaterThan(0);
	});

	it.each(faultedCalls)('at store call %i, the first %s from %s, stops the run with an internal RankError', async n => {
		expect(await endingWithFaultAt(n)).toBe(`RankError(internal): store fault at call ${n}`);
	});
});

const withoutScreenSimCounts = (ranking: Ranking | PartialRanking) => {
	if (!ranking.setScreen) return ranking;
	const { simmed: _simmed, fromStore: _fromStore, ...screen } = ranking.setScreen;
	return { ...ranking, setScreen: screen };
};

describe('rankUpgrades: a run after a Stop cut the last one short', () => {
	it('ranks as a run on an empty store does', async () => {
		const store = new FaultingStore(undefined);
		const stopped = await runWithFault(undefined, 2, store);
		if (!('ranking' in stopped.outcome)) throw new Error('the stopped run with no fault failed');
		expect(stopped.outcome.ranking.complete).toBe(false);
		const after = await runWithFault(undefined, undefined, store);
		if (!('ranking' in after.outcome) || !('ranking' in cleanRun.outcome)) throw new Error('a run with no fault failed');
		expect(withoutScreenSimCounts(after.outcome.ranking)).toEqual(withoutScreenSimCounts(cleanRun.outcome.ranking));
	});

	it('and the worn gear changed, ranks as a run on an empty store does, reusing the sims both runs share', async () => {
		const store = new FaultingStore(undefined);
		const stopped = await runWithFault(undefined, 20, store);
		if (!('ranking' in stopped.outcome)) throw new Error('the stopped run with no fault failed');
		expect(stopped.outcome.ranking.complete).toBe(false);
		const changedGear: Scenario = { ...SCREENED_MALORNE_RUN, worn: wornGear({ hands: MALORNE.hands }) };
		const onUsedStore = await runScenario({ ...changedGear, store });
		const onEmptyStore = await runScenario({ ...changedGear, store: new MemoryStore() });
		expect(withoutScreenSimCounts(onUsedStore.ranking)).toEqual(withoutScreenSimCounts(onEmptyStore.ranking));
		expect(onUsedStore.runCount).toBeLessThan(onEmptyStore.runCount);
	});
});

describe('rankUpgrades: a second run with nothing changed', () => {
	it('reads every sim back from the store, runs none, writes nothing, and ranks as the first run did', async () => {
		const store = new FaultingStore(undefined);
		const first = await runScenario({ ...SCREENED_MALORNE_RUN, store });
		const firstCalls = store.calls.length;
		const second = await runScenario({ ...SCREENED_MALORNE_RUN, store });
		const secondCalls = store.calls.slice(firstCalls);

		expect(second.runCount).toBe(0);
		expect(secondCalls.length).toBeGreaterThan(0);
		expect(secondCalls.filter(call => call.method !== 'get' || !call.key?.startsWith('sim:'))).toEqual([]);
		expect(withoutScreenSimCounts(second.ranking)).toEqual(withoutScreenSimCounts(first.ranking));
		expect(second.ranking.setScreen?.simmed).toBe(0);
	});
});
