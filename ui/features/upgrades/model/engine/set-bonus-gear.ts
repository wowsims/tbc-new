import type { GemContext } from './candidate-gems';
import type { Cutoff } from './cutoff';
import type { RunNote } from './disclosure';
import { type ChainBuild, chainOrRepairError, chainSwapsWithRepairs } from './gear-swap';
import { isRepairFailure, type RequestsPerCopyLayout } from './hit-budget';
import { getItem } from './items';
import { MetaRepairError } from './meta-repair';
import { closeCalls, type PartnerChoice, type PartnerPiece, partnerPool, type PartnerQuery, pickClosest } from './partner-choice';
import { promisePool } from './promise-pool';
import type { Deps, RankedItem, SetBonusValue, SetContext } from './rank-types';
import { SET_BONUS_SKIP_REASONS, setBonusSkipNote, type SkipReason } from './run-notes';
import { type RaidSimRequest, simCacheKey, type SimRunOpts } from './seams/sim-runner';
import { measureBonusOff } from './set-bonus-off';
import { clearsSameGearNoise, isBuildFailure, isSimFailure, type SimFailure } from './set-less-copies';
import {
	type BrokenSetBonus,
	brokenSetBonuses,
	type CountsAsBreak,
	type DpsSample,
	type OwnDelta,
	type PlacedItem,
	setPieceSlots,
	type SetThreshold,
} from './set-value';
import { brokenBonusWithDps } from './set-worn-ladder';
import { type DeltaSample, simDelta, simEachOnce } from './sim-calls';
import type { SimItemSpec } from './slots';

export type FutureBonus = NonNullable<SetContext['futureBonuses']>[number];

export type BonusGearArgs = {
	deps: Deps;
	ranked: RankedItem[];
	setBonuses: readonly SetBonusValue[];
	equipment: readonly SimItemSpec[];
	gems: GemContext;
	composeFor: (equipment: readonly SimItemSpec[]) => RaidSimRequest;
	ownDeltasByItemId: ReadonlyMap<number, OwnDelta>;
	brokenBonusDpsByKey: ReadonlyMap<string, number | undefined>;
	firstSlotIndexByItemId: ReadonlyMap<number, number>;
	countsAsBreak: CountsAsBreak;
	baseline: DpsSample;
	simVersion: string;
	runOpts: SimRunOpts;
	cutoff: Cutoff;
	requestsPerLayout: RequestsPerCopyLayout;
	bonusNotes: RunNote[];
};

export type BonusGearBuilders = {
	chain: (swaps: readonly PlacedItem[]) => ChainBuild | MetaRepairError;
	build: (swaps: readonly PlacedItem[]) => ChainBuild | undefined;
	rebuild: (swaps: readonly PlacedItem[]) => (g: GemContext) => ChainBuild;
};

type PartnerGears = {
	requests: Map<string, RaidSimRequest>;
	pending: Array<{ future: FutureBonus; key: string; setName: string }>;
	rowSwapOf: Map<RankedItem, PlacedItem>;
	partnersOf: Map<FutureBonus, PlacedItem[]>;
};

type PartnerChoiceRun = {
	args: BonusGearArgs;
	builders: BonusGearBuilders;
	nameOf: ReadonlyMap<number, string>;
	simsByKey: Map<string, Promise<DeltaSample | SimFailure>>;
};

type BonusChoice = {
	row: PartnerRow;
	f: FutureBonus;
	calls: ReturnType<typeof closeCalls>;
};

type ChosenGear = undefined | ({ f: FutureBonus; partners: PlacedItem[]; setName: string } & ({ skip: SkipReason } | { key: string; request: RaidSimRequest }));

type PartnerRow = {
	item: RankedItem;
	setContext: SetContext;
	ownDelta: OwnDelta;
	eligible: FutureBonus[];
	pool: PartnerPiece[];
	rowSwap: PlacedItem;
	brokenBy: (swaps: readonly PlacedItem[]) => BrokenSetBonus[];
};

const BONUS_GEAR_FAILURE = '[upgrades] set bonus gear not measured: the sim failed';

export async function measureBonusGear(args: BonusGearArgs): Promise<void> {
	const builders = bonusGearBuilders(args.equipment, args.gems);
	const gears = await choosePartnerGears(args, builders);

	const { deltas, errors: bonusGearErrors } = await simEachOnce(args, gears.requests, BONUS_GEAR_FAILURE);
	for (const { future, key, setName } of gears.pending) {
		const simError = bonusGearErrors.get(key);
		if (simError !== undefined) {
			skipOnSomeRows(args.bonusNotes, setName, future.threshold, SET_BONUS_SKIP_REASONS.rowSimsFailed(simError));
		}
		const delta = deltas.get(key);
		if (!delta) continue;
		future.bonusGearDps = delta.deltaDps;
		future.bonusGearSe = delta.se;
	}

	await measureBonusOff(args, {
		builders,
		rowSwapOf: gears.rowSwapOf,
		partnersOf: gears.partnersOf,
	});
}

function skipOnSomeRows(bonusNotes: RunNote[], setName: string, threshold: SetThreshold, reason: SkipReason): void {
	bonusNotes.push(setBonusSkipNote({ setName, threshold, reason, onSomeRows: true }));
}

function bonusGearBuilders(equipment: readonly SimItemSpec[], gems: GemContext): BonusGearBuilders {
	const inSlotOrder = (swaps: readonly PlacedItem[]) => [...swaps].sort((a, b) => a.slotIndex - b.slotIndex);
	const chain = (swaps: readonly PlacedItem[]) => chainOrRepairError(equipment, inSlotOrder(swaps), gems);
	return {
		chain,
		build: swaps => {
			const built = chain(swaps);
			return built instanceof MetaRepairError ? undefined : built;
		},
		rebuild: swaps => g => chainSwapsWithRepairs(equipment, inSlotOrder(swaps), g),
	};
}

async function bonusGearRequest(args: BonusGearArgs, builders: BonusGearBuilders, swaps: readonly PlacedItem[]): Promise<RaidSimRequest | SkipReason> {
	const build = builders.chain(swaps);
	if (build instanceof MetaRepairError) {
		return SET_BONUS_SKIP_REASONS.metaOff(build.message);
	}
	const entry = (await args.requestsPerLayout(builders.rebuild(swaps), build, [{}]))[0]!;
	if (isRepairFailure(entry)) {
		return SET_BONUS_SKIP_REASONS.metaOff(entry.repairError.message);
	}
	return isBuildFailure(entry) ? SET_BONUS_SKIP_REASONS.rowsNotBuilt(entry.buildError) : entry.request;
}

const isSkipReason = (value: RaidSimRequest | SkipReason): value is SkipReason => 'because' in value;

async function choosePartnerGears(args: BonusGearArgs, builders: BonusGearBuilders): Promise<PartnerGears> {
	const gears: PartnerGears = {
		requests: new Map(),
		pending: [],
		rowSwapOf: new Map(),
		partnersOf: new Map(),
	};
	const run: PartnerChoiceRun = {
		args,
		builders,
		nameOf: new Map(args.ranked.map(r => [r.itemId, r.name])),
		simsByKey: new Map(),
	};
	const choices: BonusChoice[] = [];
	for (const item of args.ranked) {
		recordSingleDeltaDps(args, item);
		const row = partnerRowOf(args, item);
		if (!row) continue;
		gears.rowSwapOf.set(item, row.rowSwap);
		for (const f of row.eligible) {
			choices.push({ row, f, calls: closeCalls(partnerQuery(args, row, f)) });
		}
	}

	// promisePool starts tasks in order, so a choice's close-call sims have all
	// started, and filled simsOf[k], before its own task reads it.
	const simsOf = choices.map((): Array<Promise<DeltaSample | undefined>> => []);
	const tasks: Array<() => Promise<ChosenGear>> = [];
	for (const [k, choice] of choices.entries()) {
		for (const c of 'close' in choice.calls ? choice.calls.close : []) {
			tasks.push(async () => {
				const sim = simCloseCall(run, choice.row, c.combination);
				simsOf[k]!.push(sim);
				await sim;
				return undefined;
			});
		}
		tasks.push(async () => finishChoice(run, choice, await Promise.all(simsOf[k]!)));
	}
	for (const chosen of await promisePool(tasks, args.deps.concurrency ?? 1)) {
		if (!chosen) continue;
		gears.partnersOf.set(chosen.f, chosen.partners);
		if ('skip' in chosen) {
			skipOnSomeRows(args.bonusNotes, chosen.setName, chosen.f.threshold, chosen.skip);
			continue;
		}
		gears.requests.set(chosen.key, chosen.request);
		gears.pending.push({ future: chosen.f, key: chosen.key, setName: chosen.setName });
	}
	return gears;
}

function recordSingleDeltaDps(args: BonusGearArgs, item: RankedItem): void {
	const ownDelta = args.ownDeltasByItemId.get(item.itemId);
	if (item.setContext && ownDelta) item.setContext.singleDeltaDps = ownDelta.deltaDps;
}

function partnerRowOf(args: BonusGearArgs, item: RankedItem): PartnerRow | undefined {
	const { equipment, countsAsBreak } = args;
	const setContext = item.setContext;
	if (!setContext) return undefined;
	const ownDelta = args.ownDeltasByItemId.get(item.itemId);
	if (!ownDelta) return undefined;
	const eligible = (setContext.futureBonuses ?? []).filter(
		f => !f.belowNoise && f.sameGearDps !== undefined && clearsSameGearNoise(f.sameGearDps, f.sameGearSe ?? 0, args.cutoff),
	);
	if (eligible.length === 0) return undefined;

	const setId = setContext.setId;
	const wornSetSlots = new Set(setPieceSlots(equipment, setId));
	const pieces: PartnerPiece[] = [];
	for (const [itemId, slotIndex] of args.firstSlotIndexByItemId) {
		if (itemId === item.itemId || getItem(itemId)?.setId !== setId) continue;
		const delta = args.ownDeltasByItemId.get(itemId);
		if (!delta) continue;
		pieces.push({ itemId, slotIndex, ownDeltaDps: delta.deltaDps });
	}
	const pool = partnerPool({
		pieces,
		wornSetSlots,
		rowSlotIndex: ownDelta.slotIndex,
	});
	const rowSwap: PlacedItem = {
		itemId: item.itemId,
		slotIndex: ownDelta.slotIndex,
	};
	const brokenBy = (swaps: readonly PlacedItem[]) => brokenSetBonuses(equipment, swaps, setId, countsAsBreak);
	return { item, setContext, ownDelta, eligible, pool, rowSwap, brokenBy };
}

function partnerQuery(args: BonusGearArgs, row: PartnerRow, f: FutureBonus): PartnerQuery {
	const { ownDelta, setContext, pool, brokenBy } = row;
	return {
		row: {
			itemId: row.item.itemId,
			slotIndex: ownDelta.slotIndex,
			ownDeltaDps: ownDelta.deltaDps,
		},
		setId: setContext.setId,
		threshold: f.threshold,
		needed: f.threshold - setContext.piecesAfterSwap,
		pool,
		brokenBy,
		breakDps: (s, c) => args.brokenBonusDpsByKey.get(`${s}:${c}`),
	};
}

async function simCloseCall(run: PartnerChoiceRun, row: PartnerRow, partners: readonly PlacedItem[]): Promise<DeltaSample | undefined> {
	const { args } = run;
	const request = await bonusGearRequest(args, run.builders, [row.rowSwap, ...partners]);
	if (isSkipReason(request)) return undefined;
	const key = simCacheKey(request, args.simVersion, args.runOpts);
	const earlier = run.simsByKey.get(key);
	if (earlier) {
		const delta = await earlier;
		if (!isSimFailure(delta)) return delta;
	}
	const sim = simDelta(args, request, BONUS_GEAR_FAILURE);
	run.simsByKey.set(key, sim);
	const delta = await sim;
	return isSimFailure(delta) ? undefined : delta;
}

async function finishChoice(run: PartnerChoiceRun, { row, f, calls }: BonusChoice, sims: readonly (DeltaSample | undefined)[]): Promise<ChosenGear> {
	const { args } = run;
	const { setContext, pool, rowSwap, brokenBy } = row;
	const choice: PartnerChoice | undefined = 'close' in calls ? pickClosest(calls.close, sims) : calls.choice;
	if (choice === undefined) return undefined;
	if ('unmeasured' in choice) {
		f.partnerUnmeasured = choice.unmeasured;
		return undefined;
	}
	const slotOf = new Map<number, number>();
	for (const p of pool) {
		slotOf.set(p.itemId, p.slotIndex);
	}
	const partners: PlacedItem[] = choice.itemIds.map(itemId => ({ itemId, slotIndex: slotOf.get(itemId)! })).sort((a, b) => a.slotIndex - b.slotIndex);
	f.pieces = partners.map(p => ({
		itemId: p.itemId,
		name: run.nameOf.get(p.itemId) ?? String(p.itemId),
	}));
	const broken = brokenBy([rowSwap, ...partners]);
	if (broken.length > 0) {
		f.breaks = broken.map(brk => brokenBonusWithDps(brk, args.brokenBonusDpsByKey));
	}
	const setName = setContext.setName;
	const request = await bonusGearRequest(args, run.builders, [rowSwap, ...partners]);
	if (isSkipReason(request)) return { f, partners, setName, skip: request };
	return { f, partners, setName, key: simCacheKey(request, args.simVersion, args.runOpts), request };
}
