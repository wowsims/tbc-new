import type { GemContext } from './candidate-gems';
import { type Cutoff, meetsCutoff } from './cutoff';
import { candidateSwapWithRepairs } from './gear-swap';
import { type BaselineHitBudget, CandidateHitReadFailed, candidateRepairGems } from './hit-budget';
import { type GemRecolor, MetaRepairError } from './meta-repair';
import { type PoolEntry, type SimSlotName, simSlotsForPoolSlot } from './pool';
import { promisePool } from './promise-pool';
import type { SimCounts } from './rank-replication';
import type { EligibleCandidates, RunContext } from './rank-setup';
import type { Deps, RankedItem } from './rank-types';
import type { CandidateSkip } from './run-notes';
import { PAIRED_REPLICATE_TOP_N, usesPairedReplication } from './se';
import type { RaidSimRequest } from './seams/sim-runner';
import { type OwnDelta, sampleOf } from './set-value';
import { SimCancelled, simOrFailure } from './sim-calls';
import { SIM_ORDER, type SimItemSpec } from './slots';

type BestSwap = {
	deltaDps: number;
	se: number;
	request: RaidSimRequest;
	slotChoice?: SimSlotName;
	slotIndex: number;
	repairRecolors: readonly GemRecolor[];
	removed: readonly { slotIndex: number; itemId: number }[];
};

export type CandidateResults = {
	ranked: RankedItem[];
	winningRequests: Map<number, RaidSimRequest>;
	candidateSkips: CandidateSkip[];
	ownDeltasByItemId: Map<number, OwnDelta>;
	simCandidates: PoolEntry[];
	aborted: boolean;
};

type CandidateLoop = {
	ctx: RunContext;
	pool: EligibleCandidates;
	baselineHitBudget: BaselineHitBudget;
	baselineDps: number;
	candidateSkips: CandidateSkip[];
	candidateSims: { count: number };
};

export async function runCandidates(
	ctx: RunContext,
	pool: EligibleCandidates,
	baselineHitBudget: BaselineHitBudget,
	baselineDps: number,
	simCounts: SimCounts,
): Promise<CandidateResults> {
	const { input, deps, onProgress, cutoff, seeds } = ctx;
	const { equippedIds, ordered } = pool;
	const ranked: RankedItem[] = [];
	const winningRequests = new Map<number, RaidSimRequest>();
	const candidateSkips: CandidateSkip[] = [];
	const ownDeltasByItemId = new Map<number, OwnDelta>();

	const loop: CandidateLoop = { ctx, pool, baselineHitBudget, baselineDps, candidateSkips, candidateSims: { count: 0 } };

	async function runCandidate(entry: PoolEntry): Promise<void> {
		const worn = equippedIds.has(entry.itemId);
		const best = await bestSwapFor(loop, entry);
		if (best === 'stopped') return;

		simCounts.done += 1;
		onProgress?.({ stage: 'simming', done: simCounts.done, total: totalSims, candidateSims: loop.candidateSims.count });

		if (!best) return;

		ownDeltasByItemId.set(entry.itemId, {
			itemId: entry.itemId,
			slotIndex: best.slotIndex,
			deltaDps: best.deltaDps,
			se: best.se,
		});

		const item = rankedRow(entry, best, worn, baselineDps, cutoff);
		ranked.push(item);
		winningRequests.set(entry.itemId, best.request);
		onProgress?.({ kind: 'row', row: item });
	}

	const candidateCap = input.candidateCap ?? ordered.length;
	const keptNotWorn = new Set(ordered.filter(e => !equippedIds.has(e.itemId)).slice(0, candidateCap));
	const simCandidates = ordered.filter(e => keptNotWorn.has(e) || equippedIds.has(e.itemId));

	const replicaSims = usesPairedReplication(seeds) ? (seeds.length - 1) * (1 + Math.min(PAIRED_REPLICATE_TOP_N, simCandidates.length)) : 0;
	const totalSims = 1 + simCandidates.length + replicaSims;
	simCounts.total = totalSims;
	loop.candidateSims.count = simCandidates.reduce((n, entry) => n + legalSlotNames(loop, entry).length, 0);
	onProgress?.({ stage: 'simming', done: simCounts.done, total: totalSims, candidateSims: loop.candidateSims.count });

	const signal = deps.signal;
	let aborted = await dispatchUntilStop(deps, simCandidates, runCandidate);
	if (signal?.aborted) aborted = true;
	const skippedIds = new Set(candidateSkips.map(s => s.itemId));
	const unsimmedCandidates = aborted ? simCandidates.filter(c => !ownDeltasByItemId.has(c.itemId) && !skippedIds.has(c.itemId)) : [];
	for (const entry of unsimmedCandidates) {
		ranked.push(placeholderRow(entry, placeholderSlotChoice(loop, entry), equippedIds.has(entry.itemId)));
	}
	candidateSkips.sort((a, b) => a.itemId - b.itemId);

	return { ranked, winningRequests, candidateSkips, ownDeltasByItemId, simCandidates, aborted };
}

async function dispatchUntilStop(deps: Deps, simCandidates: readonly PoolEntry[], runCandidate: (entry: PoolEntry) => Promise<void>): Promise<boolean> {
	let aborted = deps.signal?.aborted ?? false;
	await promisePool(
		simCandidates.map(entry => async () => {
			if (deps.signal?.aborted) {
				aborted = true;
				return;
			}
			await runCandidate(entry);
		}),
		deps.concurrency ?? 1,
	);
	return aborted;
}

async function bestSwapFor(loop: CandidateLoop, entry: PoolEntry): Promise<BestSwap | null | 'stopped'> {
	const { ctx, pool, baselineHitBudget, baselineDps, candidateSkips } = loop;
	const { input, deps, composeFor, iterations, simVersion, runOpts, equipment } = ctx;
	const slotNames = simSlotsForPoolSlot(entry.slot, input.spec, entry.itemId);
	let best: BestSwap | null = null;

	for (let s = 0; s < slotNames.length; s++) {
		const slotName = slotNames[s]!;
		const eligibility = attemptEligibility(entry, slotName, equipment, pool.mainHandIsOneHanded);
		if (eligibility.kind === 'unmapped') {
			throw new Error(`slot mapping bug: ${entry.slot} -> ${slotName} is not in SIM_ORDER ` + `(item ${entry.itemId} ${entry.name})`);
		}
		if (eligibility.kind === 'skip') continue;
		const { slotIndex } = eligibility;
		let swapped: SimItemSpec[];
		let repairRecolors: readonly GemRecolor[];
		let removed: readonly { slotIndex: number; itemId: number }[];
		let repairGems: GemContext;
		try {
			repairGems = await candidateRepairGems(ctx, baselineHitBudget, slotIndex, entry.itemId, entry.randomSuffix);
		} catch (err) {
			if (err instanceof SimCancelled) return 'stopped';
			if (!(err instanceof CandidateHitReadFailed)) throw err;
			loop.candidateSims.count -= 1;
			candidateSkips.push({
				kind: 'sim',
				itemId: entry.itemId,
				name: entry.name,
				slot: slotName,
				reason: err.message,
			});
			continue;
		}
		try {
			const outcome = candidateSwapWithRepairs(equipment, slotIndex, entry.itemId, repairGems, entry.randomSuffix);
			swapped = outcome.equipment;
			repairRecolors = outcome.recolors;
			removed = outcome.removed;
		} catch (err) {
			if (!(err instanceof MetaRepairError)) throw err;
			loop.candidateSims.count -= 1;
			candidateSkips.push({
				kind: 'repair',
				itemId: entry.itemId,
				name: entry.name,
				slot: slotName,
				reason: err.message,
			});
			continue;
		}
		const candReq = composeFor(swapped);
		const candOutcome = await simOrFailure(deps, candReq, simVersion, runOpts);
		if (!('simError' in candOutcome) && candOutcome.fromStore) loop.candidateSims.count -= 1;
		if ('simError' in candOutcome) {
			const err = candOutcome.simError;
			if (err instanceof SimCancelled) return 'stopped';
			candidateSkips.push({
				kind: 'sim',
				itemId: entry.itemId,
				name: entry.name,
				slot: slotName,
				reason: err instanceof Error ? err.message : String(err),
			});
			continue;
		}
		const candObs = candOutcome.observation;
		const deltaDps = candObs.dps - baselineDps;
		if (!best || deltaDps > best.deltaDps) {
			const next: BestSwap = {
				deltaDps,
				se: sampleOf(candObs, iterations).se,
				request: candReq,
				slotIndex,
				repairRecolors,
				removed,
			};
			if (slotNames.length > 1 || entry.slot === 'weapon') {
				next.slotChoice = slotName;
			}
			best = next;
		}
	}
	return best;
}

function rankedRow(entry: PoolEntry, best: BestSwap, worn: boolean, baselineDps: number, cutoff: Cutoff): RankedItem {
	const deltaPct = baselineDps === 0 ? 0 : (best.deltaDps / baselineDps) * 100;
	const belowCutoff = !meetsCutoff(best.deltaDps, cutoff);
	const item: RankedItem = {
		rank: null,
		itemId: entry.itemId,
		name: entry.name,
		slot: entry.slot,
		source: entry.source,
		deltaDps: best.deltaDps,
		deltaPct,
		se: best.se,
		seMethod: 'independent',
		bisTags: entry.bisTags ?? [],
		...(entry.curatedSets ? { curatedSets: entry.curatedSets } : {}),
		...(entry.bisSets ? { bisSets: entry.bisSets } : {}),
		belowCutoff,
	};
	if (entry.randomSuffix) item.randomSuffix = entry.randomSuffix;
	if (entry.sources) item.sources = entry.sources;
	if (best.slotChoice) item.slotChoice = best.slotChoice;
	if (best.repairRecolors.length > 0) {
		item.gemSubstitutions = best.repairRecolors.map(s => ({
			itemId: s.itemId,
			socketIndex: s.socketIndex,
			from: s.from,
			to: s.to,
		}));
	}
	if (best.removed.length > 0) {
		item.removedItems = best.removed.map(r => ({
			itemId: r.itemId,
			slot: SIM_ORDER[r.slotIndex] as SimSlotName,
		}));
	}
	if (worn) item.owned = true;
	return item;
}

function placeholderRow(entry: PoolEntry, slotChoice: SimSlotName | undefined, worn: boolean): RankedItem {
	return {
		rank: null,
		itemId: entry.itemId,
		name: entry.name,
		slot: entry.slot,
		...(slotChoice ? { slotChoice } : {}),
		source: entry.source,
		deltaDps: 0,
		deltaPct: 0,
		se: 0,
		seMethod: 'independent',
		simmed: false,
		bisTags: entry.bisTags ?? [],
		...(entry.curatedSets ? { curatedSets: entry.curatedSets } : {}),
		...(entry.bisSets ? { bisSets: entry.bisSets } : {}),
		belowCutoff: false,
		...(entry.sources ? { sources: entry.sources } : {}),
		...(worn ? { owned: true } : {}),
		...(entry.randomSuffix ? { randomSuffix: entry.randomSuffix } : {}),
	};
}

function attemptEligibility(
	entry: PoolEntry,
	slotName: SimSlotName,
	equipment: readonly SimItemSpec[],
	mainHandIsOneHanded: boolean,
): { kind: 'ok'; slotIndex: number } | { kind: 'skip' } | { kind: 'unmapped' } {
	if (slotName === 'offhand' && !mainHandIsOneHanded) return { kind: 'skip' };
	const slotIndex = SIM_ORDER.indexOf(slotName);
	if (slotIndex < 0) return { kind: 'unmapped' };
	const wornAt = equipment.findIndex(spec => spec.id === entry.itemId);
	const wornInAnotherSlot = wornAt >= 0 && wornAt !== slotIndex;
	if (wornInAnotherSlot) return { kind: 'skip' };
	return { kind: 'ok', slotIndex };
}

function placeholderSlotChoice(loop: CandidateLoop, entry: PoolEntry): SimSlotName | undefined {
	const slotNames = simSlotsForPoolSlot(entry.slot, loop.ctx.input.spec, entry.itemId);
	if (slotNames.length < 2 && entry.slot !== 'weapon') return undefined;
	const legal = legalSlotNames(loop, entry);
	return legal.length === 1 ? legal[0] : undefined;
}

function legalSlotNames(loop: CandidateLoop, entry: PoolEntry): SimSlotName[] {
	const { input, equipment } = loop.ctx;
	return simSlotsForPoolSlot(entry.slot, input.spec, entry.itemId).filter(
		slotName => attemptEligibility(entry, slotName, equipment, loop.pool.mainHandIsOneHanded).kind === 'ok',
	);
}
