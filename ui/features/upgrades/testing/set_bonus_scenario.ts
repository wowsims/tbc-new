import { expect } from 'vitest';

import { compose } from '../model/engine/compose';
import { getItem } from '../model/engine/items';
import type { ItemSlot } from '../model/engine/pool';
import { type PartialRanking, type Ranking, rankUpgrades } from '../model/engine/rank';
import type { RankedItem } from '../model/engine/rank-types';
import { type RaidSimRequest, SimAborted, type SimObservation, type SimRunner, type SimRunOpts } from '../model/engine/seams/sim-runner';
import { MemoryStore, type Store } from '../model/engine/seams/store';
import { setPotentialIncrements } from '../model/engine/set-potential';
import type { SetScreenMode } from '../model/engine/set-screen';
import { SIM_ORDER, type SimItemSpec, type SimOrderName } from '../model/engine/slots';
import { statsOnlyItemEp, zeroHitStats } from './engine_fakes';
import feralSkeletonJson from './feral_p2.skeleton.json';
import { RecordedGearSource } from './recorded_gear_source';
import { specWeightRecord } from './spec_ep_weights';

export const SIM_VERSION = 'v0.0.101';
export const ITERATIONS = 5000;
export const BASE_DPS = 3000;

export const THUNDERHEART = {
	head: 31039,
	shoulder: 31048,
	chest: 31042,
	hands: 31034,
	legs: 31044,
	wrist: 34444,
	waist: 34556,
	feet: 34573,
} as const;
export const MALORNE = {
	head: 29098,
	shoulder: 29100,
	hands: 29097,
	legs: 29099,
	chest: 29096,
} as const;
export const MALORNE_GEMS_META_ACTIVE: Partial<Record<SimOrderName, number[]>> = {
	head: [24061, 32409],
	shoulder: [24055, 24055],
	chest: [24061, 24055, 24055],
};
export const NORDRASSIL = {
	chest: 30222,
	hands: 30223,
	head: 30228,
	legs: 30229,
	shoulder: 30230,
} as const;
export const NEUTRAL = {
	head: [10150],
	shoulder: [10153],
	hands: [10140, 10149],
	legs: [8289, 8300],
	chest: [8283, 8290],
} as const;

export const THUNDERHEART_PIECE_VALUE = 100;
export const THUNDERHEART_2PC_BONUS = 50;
export const THUNDERHEART_4PC_BONUS = 80;
export const NEUTRAL_PIECE_VALUE = 120;
export const MALORNE_2PC_BONUS = 40;
export const MALORNE_4PC_BONUS = 70;

export type SetBonusTable = Record<number, { b2: number; b3?: number; b4: number; b6?: number; b8?: number }>;

export const SET_BONUSES: SetBonusTable = {
	676: { b2: THUNDERHEART_2PC_BONUS, b4: THUNDERHEART_4PC_BONUS },
	640: { b2: MALORNE_2PC_BONUS, b4: MALORNE_4PC_BONUS },
};
export const ITEM_VALUE = new Map<number, number>([
	...Object.values(THUNDERHEART).map(id => [id, THUNDERHEART_PIECE_VALUE] as const),
	...Object.values(NEUTRAL)
		.flat()
		.map(id => [id, NEUTRAL_PIECE_VALUE] as const),
]);

export const feralSkeleton = (): RaidSimRequest => structuredClone(feralSkeletonJson) as RaidSimRequest;
export const feralWeights = specWeightRecord('feral');

export function equippedIds(req: RaidSimRequest): number[] {
	const raid = (req as { raid?: { parties?: unknown[] } }).raid;
	const party = raid?.parties?.[0] as { players?: unknown[] } | undefined;
	const player = party?.players?.[0] as { equipment?: { items?: Array<{ id?: number }> } } | undefined;
	return (player?.equipment?.items ?? []).map(i => i?.id ?? 0);
}

export const COPY_OFFSET = 1_000_000;

export const MODEL_COMPOSE_ERROR = 'the model compose failed on purpose';

export const MODEL_SIM_ERROR = 'the model sim failed on purpose';

export const setSkipLines = (ranking: ScenarioRanking) => ranking.substitutions.filter(s => /( set bonus| set)$/.test(s.field));

export const screenFailedLine = {
	field: expect.stringMatching(/ set$/),
	detail: expect.stringMatching(new RegExp(`^The .+ set was kept without the quick check that can skip it, because the check's sim failed\\.$`)),
	error: MODEL_SIM_ERROR,
};

export const wornSetFailedLine = {
	field: expect.stringMatching(/ set$/),
	detail: expect.stringMatching(new RegExp(`^The value of the .+ set on your gear was not fully measured, because its sim failed\\.$`)),
	error: expect.stringMatching(new RegExp(`^${MODEL_SIM_ERROR}(\n[\\s\\S]*)?$`)),
};

export const simFailedLine = (threshold: number, onSomeRows = false) => ({
	field: expect.stringMatching(new RegExp(` ${threshold}-piece set bonus$`)),
	detail: expect.stringMatching(
		new RegExp(
			`^The .+ ${threshold}-piece set bonus was not measured${onSomeRows ? ' on some rows, because their sim failed' : ', because its sim failed'}\\.$`,
		),
	),
	error: MODEL_SIM_ERROR,
});

export const breakSplitFailedLine = (threshold: number) => ({
	field: expect.stringMatching(new RegExp(` ${threshold}-piece set bonus$`)),
	detail: expect.stringMatching(
		new RegExp(
			`^On some rows, the cost of breaking the .+ ${threshold}-piece set bonus was not measured apart from the pieces that break it, because their sim failed\\.$`,
		),
	),
	error: MODEL_SIM_ERROR,
});

export const SET_KEPT_OFFSET = 2_000_000;

export type Interaction = { ids: readonly number[]; dps: number };

type SetIdOf = (id: number) => number | null | undefined;

const originalOf = (id: number) => (id >= SET_KEPT_OFFSET ? id - SET_KEPT_OFFSET : id >= COPY_OFFSET ? id - COPY_OFFSET : id);

function setCountsOf(ids: readonly number[], getSetId: SetIdOf): Map<number, number> {
	const setCounts = new Map<number, number>();
	for (const id of ids) {
		if (!id || (id >= COPY_OFFSET && id < SET_KEPT_OFFSET)) continue;
		const setId = getSetId(originalOf(id));
		if (setId != null) setCounts.set(setId, (setCounts.get(setId) ?? 0) + 1);
	}
	return setCounts;
}

export function modelDps(
	ids: readonly number[],
	getSetId: SetIdOf,
	itemValue: ReadonlyMap<number, number> = ITEM_VALUE,
	setBonuses: SetBonusTable = SET_BONUSES,
	interactions: readonly Interaction[] = [],
	idEffects: ReadonlyMap<number, number> = new Map(),
): number {
	let dps = BASE_DPS;
	const worn = new Set<number>();
	for (const id of ids) {
		if (!id) continue;
		const original = originalOf(id);
		worn.add(original);
		dps += itemValue.get(original) ?? 0;
		if (original === id) dps += idEffects.get(id) ?? 0;
	}
	for (const [setId, count] of setCountsOf(ids, getSetId)) {
		const bonus = setBonuses[setId];
		if (!bonus) continue;
		if (count >= 2) dps += bonus.b2;
		if (count >= 3) dps += bonus.b3 ?? 0;
		if (count >= 4) dps += bonus.b4;
		if (count >= 6) dps += bonus.b6 ?? 0;
		if (count >= 8) dps += bonus.b8 ?? 0;
	}
	for (const term of interactions) {
		if (term.ids.every(id => worn.has(id))) dps += term.dps;
	}
	return dps;
}

export function modelSetBonusNames(ids: readonly number[], getSetId: SetIdOf, setBonuses: SetBonusTable = SET_BONUSES): string[] {
	const names: string[] = [];
	for (const [setId, count] of [...setCountsOf(ids, getSetId)].sort((a, b) => a[0] - b[0])) {
		const bonus = setBonuses[setId];
		if (!bonus) continue;
		for (const [n, value] of [
			[2, bonus.b2],
			[3, bonus.b3],
			[4, bonus.b4],
			[6, bonus.b6],
			[8, bonus.b8],
		] as const) {
			if (value !== undefined && count >= n) names.push(`set ${setId} (${n}pc)`);
		}
	}
	return names;
}

export const FERAL_CHAR = { name: 'netcase' };

export type WornSpec = { id: number; slot: SimOrderName; gems?: number[] };
export type PoolSpec = { itemId: number; slot: ItemSlot };

export type ScenarioRanking = Ranking | PartialRanking;
export type ScenarioRow = RankedItem;

export type Scenario = {
	worn: WornSpec[];
	pool: PoolSpec[];
	itemValue?: ReadonlyMap<number, number>;
	setBonuses?: SetBonusTable;
	interactions?: readonly Interaction[];
	idEffects?: ReadonlyMap<number, number>;
	failWhen?: (ids: readonly number[], opts: SimRunOpts) => boolean;
	failStack?: (call: number) => string;
	setScreenMode?: SetScreenMode;
	store?: Store;
	stopDuringCall?: number;
	cancelsOnStop?: boolean;
	seeds?: number[] | 'engine-default';
	iterations?: number;
	reportsSetBonuses?: boolean;
	stopDuringSetBonusRead?: number;
	failSetBonusReadWhen?: (ids: readonly number[]) => boolean;
	databaseWithout?: readonly number[];
	databaseOmits?: (ids: readonly number[]) => readonly number[];
	composeFailsWhen?: (ids: readonly number[]) => boolean;
	concurrency?: number;
	extraDelayMs?: (ids: number[]) => number;
};

export type ScenarioRun = {
	ranking: ScenarioRanking;
	runCount: number;
	calls: number[][];
	callOpts: SimRunOpts[];
	requests: RaidSimRequest[];
	setBonusReadRuns: number[];
	inFlightAtStart: number[];
	stackAtStart: string[];
	startedAfterStop: number;
	cancelled: number[][];
};

const getSetId = (id: number): number | null | undefined => getItem(id)?.setId;

export async function runScenario(scenario: Scenario): Promise<ScenarioRun> {
	await new Promise(resolve => setImmediate(resolve));

	const playerGear = {
		items: scenario.worn.map(w => ({ id: w.id, slot: w.slot, gems: w.gems ?? [] })),
	};
	const gearSource = new RecordedGearSource({ gear: new Map([['feral', playerGear]]) });

	const pool = scenario.pool.map(p => ({
		itemId: p.itemId,
		name: `item ${p.itemId}`,
		slot: p.slot,
		phase: 1,
		source: { kind: 'badge' as const, cost: 1 },
	}));

	let runCount = 0;
	let startedAfterStop = 0;
	const cancelled: number[][] = [];
	let inFlight = 0;
	const inFlightAtStart: number[] = [];
	const stackAtStart: string[] = [];
	const calls: number[][] = [];
	const callOpts: SimRunOpts[] = [];
	const requests: RaidSimRequest[] = [];
	const setBonusReadRuns: number[] = [];
	const controller = scenario.stopDuringCall === undefined && scenario.stopDuringSetBonusRead === undefined ? undefined : new AbortController();
	const sim: SimRunner = {
		version: () => Promise.resolve(SIM_VERSION),
		computeStats: zeroHitStats,
		run: (req: RaidSimRequest, opts: SimRunOpts): Promise<SimObservation> => {
			runCount += 1;
			const startedBeforeStop = !controller?.signal.aborted;
			if (!startedBeforeStop) startedAfterStop += 1;
			if (scenario.concurrency !== undefined) {
				inFlight += 1;
				inFlightAtStart.push(inFlight);
			}
			const limit = Error.stackTraceLimit;
			Error.stackTraceLimit = 100;
			stackAtStart.push(new Error().stack ?? '');
			Error.stackTraceLimit = limit;
			const ids = equippedIds(req);
			calls.push(ids);
			callOpts.push({ ...opts });
			requests.push(structuredClone(req));
			if (runCount - 1 === scenario.stopDuringCall) controller?.abort();
			const delayMs = 2 * (5 - (runCount % 5)) + (scenario.extraDelayMs?.(ids) ?? 0);
			const answer = <T>(settle: () => T): Promise<T> =>
				scenario.concurrency === undefined
					? new Promise(resolve => resolve(settle()))
					: new Promise((resolve, reject) =>
							setTimeout(() => {
								inFlight -= 1;
								try {
									resolve(settle());
								} catch (err) {
									reject(err);
								}
							}, delayMs),
						);
			if (scenario.failWhen?.(ids, opts)) {
				const error = new Error(MODEL_SIM_ERROR + (scenario.failStack?.(runCount) ?? ''));
				return answer(() => {
					throw error;
				});
			}
			const dps = modelDps(ids, getSetId, scenario.itemValue, scenario.setBonuses, scenario.interactions, scenario.idEffects);
			const observation: SimObservation = {
				dps,
				stdev: 30,
				iterationsDone: opts.iterations,
				simVersion: SIM_VERSION,
				...(opts.saveAllValues === true ? { allValues: new Array<number>(opts.iterations).fill(dps) } : {}),
			};
			const answered = answer(() => observation);
			return scenario.cancelsOnStop && controller && startedBeforeStop
				? cancelledOnStop(answered, controller.signal, () => cancelled.push(ids))
				: answered;
		},
		...(scenario.reportsSetBonuses
			? {
					activeSetBonuses: (req: RaidSimRequest): Promise<string[]> => {
						const ids = equippedIds(req);
						setBonusReadRuns.push(runCount);
						if (setBonusReadRuns.length - 1 === scenario.stopDuringSetBonusRead) controller?.abort();
						if (scenario.failSetBonusReadWhen?.(ids)) {
							return Promise.reject(new Error('the set-bonus read failed on purpose'));
						}
						return Promise.resolve(modelSetBonusNames(ids, getSetId, scenario.setBonuses));
					},
				}
			: {}),
	};

	const input = {
		character: FERAL_CHAR,
		spec: 'feral' as const,
		maxPhase: 5 as const,
		iterations: scenario.iterations ?? ITERATIONS,
		...(scenario.seeds === 'engine-default' ? {} : { seeds: scenario.seeds ?? [11] }),
		candidateCap: 100,
	};

	const ranking = await rankUpgrades(input, {
		gear: gearSource,
		sim,
		store: scenario.store ?? new MemoryStore(),
		clock: () => new Date('2026-09-20T12:00:00.000Z'),
		raidSimSkeleton: feralSkeleton(),
		epWeights: feralWeights,
		itemEp: statsOnlyItemEp(feralWeights),
		pool,
		...(scenario.setScreenMode ? { setScreenMode: scenario.setScreenMode } : {}),
		...(controller ? { signal: controller.signal } : {}),
		...(scenario.concurrency === undefined ? {} : { concurrency: scenario.concurrency }),
		...(scenario.databaseWithout || scenario.databaseOmits || scenario.composeFailsWhen
			? {
					simDatabaseFor: (equipment: readonly SimItemSpec[]) => {
						const ids = equipment.map(spec => spec.id ?? 0);
						if (scenario.composeFailsWhen?.(ids)) {
							throw new Error(MODEL_COMPOSE_ERROR);
						}
						const left = [...(scenario.databaseWithout ?? []), ...(scenario.databaseOmits?.(ids) ?? [])];
						return {
							items: equipment.filter(spec => spec.id && !left.includes(spec.id)).map(spec => ({ id: spec.id })),
						};
					},
				}
			: {}),
	});

	return {
		ranking,
		runCount,
		calls,
		callOpts,
		requests,
		setBonusReadRuns,
		inFlightAtStart,
		stackAtStart,
		startedAfterStop,
		cancelled,
	};
}

function cancelledOnStop<T>(answered: Promise<T>, signal: AbortSignal, onCancel: () => void): Promise<T> {
	if (signal.aborted) {
		onCancel();
		return Promise.reject(new SimAborted());
	}
	return new Promise((resolve, reject) => {
		const cancel = () => {
			onCancel();
			reject(new SimAborted());
		};
		signal.addEventListener('abort', cancel, { once: true });
		answered.then(resolve, reject).finally(() => signal.removeEventListener('abort', cancel));
	});
}

const sentFrom = (stack: string, fn: string) => new RegExp(`\\b${fn}\\b`).test(stack);

export const bonusOffSimCount = (run: ScenarioRun) => run.stackAtStart.filter(s => sentFrom(s, 'measureBonusOff')).length;

export const bonusGearSimCount = (run: ScenarioRun) => run.stackAtStart.filter(s => sentFrom(s, 'measureBonusGear') && !sentFrom(s, 'measureBonusOff')).length;

export function wornGear(filled: Partial<Record<SimOrderName, number>>, gems: Partial<Record<SimOrderName, number[]>> = {}): WornSpec[] {
	return SIM_ORDER.map(slot => {
		const id = filled[slot] ?? 0;
		const slotGems = gems[slot];
		return id && slotGems ? { id, slot, gems: slotGems } : { id, slot };
	});
}

export const TH_POOL: PoolSpec[] = [
	{ itemId: THUNDERHEART.head, slot: 'head' },
	{ itemId: THUNDERHEART.shoulder, slot: 'shoulder' },
	{ itemId: THUNDERHEART.chest, slot: 'chest' },
	{ itemId: THUNDERHEART.hands, slot: 'hands' },
	{ itemId: THUNDERHEART.legs, slot: 'legs' },
];

export const near = (a: number, b: number, tol = 0.01): boolean => Math.abs(a - b) <= tol;

export function expectNear(actual: number, expected: number, tol = 0.01): void {
	expect(Math.abs(actual - expected), `expected ${actual} to be within ${tol} of ${expected}`).toBeLessThanOrEqual(tol);
}

export function thRow(ranking: ScenarioRanking, itemId: number): ScenarioRow {
	const row = ranking.items.find(i => i.itemId === itemId);
	if (!row) throw new Error(`row ${itemId} not found`);
	return row;
}

export const FLOOR = { absDps: 5 };

export function completeRanking(ranking: ScenarioRanking): Ranking {
	if (!ranking.complete) throw new Error('the scenario returned a partial ranking');
	return ranking;
}

export function bsvDps(ranking: ScenarioRanking, setId: number, threshold: number): number | undefined {
	return (ranking.brokenSetValues ?? []).find(b => b.setId === setId && b.threshold === threshold)?.dps;
}

export function bonusOf(ranking: ScenarioRanking, setId: number, threshold: number) {
	return (ranking.setBonuses ?? []).find(b => b.setId === setId && b.threshold === threshold);
}

export const brk = (b: { setId: number; threshold: number; dps?: number }) => ({
	setId: b.setId,
	threshold: b.threshold,
	dps: b.dps === undefined ? undefined : Math.round(b.dps),
});

export const fut = (f: { threshold: number; piecesNeeded: number }) => ({
	threshold: f.threshold,
	piecesNeeded: f.piecesNeeded,
});

export const futB = (f: { threshold: number; piecesNeeded: number; breaks?: ReadonlyArray<{ setId: number; threshold: number; dps?: number }> }) => ({
	...fut(f),
	breaks: (f.breaks ?? []).map(brk),
});

export const sortedIds = (ids: readonly number[] | undefined) => [...(ids ?? [])].sort((a, b) => a - b);

export const futureOf = (row: ScenarioRow, threshold: number) => (row.setContext?.futureBonuses ?? []).find(f => f.threshold === threshold);

export const idsOf = (filled: Partial<Record<SimOrderName, number>>): number[] => SIM_ORDER.map(slot => filled[slot] ?? 0);

export function withValues(pairs: ReadonlyArray<readonly [number, number]>): Map<number, number> {
	const values = new Map(ITEM_VALUE);
	for (const [id, v] of pairs) values.set(id, v);
	return values;
}

export function withSetValues(ids: readonly number[]): Map<number, number> {
	return withValues(ids.map(id => [id, THUNDERHEART_PIECE_VALUE] as const));
}

export const piece = (itemId: number, name: string) => ({ itemId, name });

export const setPool = (set: Readonly<Partial<Record<ItemSlot, number>>>): PoolSpec[] =>
	(Object.entries(set) as Array<[ItemSlot, number]>).map(([slot, itemId]) => ({ itemId, slot }));

export function composedRequest(filled: Partial<Record<SimOrderName, number>>, database?: Record<string, unknown>): RaidSimRequest {
	return compose(feralSkeleton(), {
		name: 'netcase',
		race: 'RaceTauren',
		equipment: wornGear(filled).map(w => ({ id: w.id, gems: [] })),
		...(database ? { database } : {}),
	});
}

export function expectSplitLinesAddUp(ranking: ScenarioRanking): number {
	let split = 0;
	for (const row of ranking.items) {
		for (const s of setPotentialIncrements(row.setContext, FLOOR) ?? []) {
			if (s.breaksLineDps === undefined) continue;
			split += 1;
			expect(Math.abs(s.breaksLineDps + s.piecesLineDps! - s.dps)).toBeLessThanOrEqual(1e-9);
		}
	}
	return split;
}

export const HANDS_SLOT = SIM_ORDER.indexOf('hands');
export const LEGS_SLOT = SIM_ORDER.indexOf('legs');
export const SHOULDER_SLOT = SIM_ORDER.indexOf('shoulder');
export const CHEST_SLOT = SIM_ORDER.indexOf('chest');

export const MALORNE_4 = {
	head: MALORNE.head,
	shoulder: MALORNE.shoulder,
	chest: MALORNE.chest,
	hands: MALORNE.hands,
} as const;

export const TH_HANDS_LEGS = wornGear({
	hands: THUNDERHEART.hands,
	legs: THUNDERHEART.legs,
});
export const NEUTRAL_HANDS_LEGS: PoolSpec[] = [
	{ itemId: NEUTRAL.hands[0], slot: 'hands' },
	{ itemId: NEUTRAL.legs[0], slot: 'legs' },
];

export async function runMalorneOverThunderheart2pc(setBonuses?: SetBonusTable) {
	return runScenario({
		worn: TH_HANDS_LEGS,
		pool: [...setPool(MALORNE), ...NEUTRAL_HANDS_LEGS],
		itemValue: withSetValues(Object.values(MALORNE)),
		...(setBonuses ? { setBonuses } : {}),
	});
}

export const TH_FOUR_POOL: PoolSpec[] = [
	{ itemId: THUNDERHEART.shoulder, slot: 'shoulder' },
	{ itemId: THUNDERHEART.chest, slot: 'chest' },
	{ itemId: THUNDERHEART.hands, slot: 'hands' },
	{ itemId: THUNDERHEART.legs, slot: 'legs' },
];
export const TH_FOUR = [THUNDERHEART.shoulder, THUNDERHEART.chest, THUNDERHEART.hands, THUNDERHEART.legs];

export const WASTEWALKER = {
	shoulder: 27797,
	chest: 28264,
	hands: 27531,
	legs: 27837,
} as const;
export const PRIMAL_INTENT = { chest: 29525, wrist: 29527, waist: 29526 } as const;
export const PURSUIT = { chest: 28334, hands: 28335 } as const;
export const CRYPTSTALKER = {
	head: 22438,
	shoulder: 22439,
	chest: 22436,
	wrist: 22443,
	hands: 22441,
	waist: 22442,
	legs: 22437,
	feet: 22440,
} as const;
export const JUSTICAR = {
	chest: 29071,
	shoulder: 29075,
	hands: 29072,
	legs: 29074,
} as const;
export const CRYSTALFORGE = { chest: 30129, hands: 30130, legs: 30132 } as const;

export const TH_FOUR_INTERACTION_SCENARIO: Scenario = {
	worn: wornGear({}),
	pool: TH_FOUR_POOL,
	interactions: [{ ids: TH_FOUR, dps: -40 }],
};

export const MALORNE_SHOULDER_CHEST_SCENARIO: Scenario = {
	worn: wornGear({ shoulder: MALORNE.shoulder, chest: MALORNE.chest }),
	pool: TH_FOUR_POOL,
	setBonuses: { ...SET_BONUSES, 640: { b2: 90, b4: 0 } },
	itemValue: withValues([
		[THUNDERHEART.shoulder, 8],
		[THUNDERHEART.chest, 12],
		[THUNDERHEART.hands, 6],
		[THUNDERHEART.legs, -12],
	]),
};

export const SCREEN_RUN_SCENARIO: Scenario = {
	worn: wornGear({
		hands: THUNDERHEART.hands,
		shoulder: MALORNE.shoulder,
		chest: MALORNE.chest,
	}),
	pool: [
		{ itemId: THUNDERHEART.shoulder, slot: 'shoulder' },
		{ itemId: THUNDERHEART.chest, slot: 'chest' },
		{ itemId: THUNDERHEART.legs, slot: 'legs' },
	],
	reportsSetBonuses: true,
};

export const STOP_SCENARIOS: ReadonlyArray<readonly [string, Scenario]> = [
	['the screen-run gear, screen on', { ...SCREEN_RUN_SCENARIO, setScreenMode: 'on' }],
	[
		'one worn Thunderheart piece, screen on',
		{
			worn: wornGear({ hands: THUNDERHEART.hands }),
			pool: TH_POOL.filter(p => p.slot !== 'hands'),
			setScreenMode: 'on',
			reportsSetBonuses: true,
		},
	],
	[
		'worn Malorne hands and legs',
		{
			worn: wornGear({ hands: MALORNE.hands, legs: MALORNE.legs }),
			pool: [...TH_POOL, { itemId: NEUTRAL.hands[0], slot: 'hands' }, { itemId: NEUTRAL.legs[0], slot: 'legs' }],
			reportsSetBonuses: true,
		},
	],
];

export type SweepSlot = 'head' | 'shoulder' | 'chest' | 'hands' | 'legs';

export const SWEEP_TH_ORDER: readonly SweepSlot[] = ['hands', 'legs', 'chest', 'shoulder'];

export const MALORNE_2PC_DPS = 40;
export const MALORNE_4PC_DPS = 400;
export const NORDRASSIL_4PC_DPS = 400;
export const SWEEP_BONUSES: SetBonusTable = {
	676: { b2: THUNDERHEART_2PC_BONUS, b4: THUNDERHEART_4PC_BONUS },
	640: { b2: MALORNE_2PC_DPS, b4: MALORNE_4PC_DPS },
	641: { b2: 0, b4: NORDRASSIL_4PC_DPS },
};
