import { type Cutoff, meetsCutoff } from './cutoff';
import { promisePool } from './promise-pool';
import type { RunContext } from './rank-setup';
import { type RankedItem, RankError } from './rank-types';
import { isReplicable, PAIRED_REPLICATE_TOP_N, pairedReplicateSe, usesPairedReplication } from './se';
import type { RaidSimRequest, SimObservation } from './seams/sim-runner';
import { SimCancelled, simOrFailure } from './sim-calls';

export type SimCounts = { done: number; total: number };

export type ReplicatedRow = { item: RankedItem; deltas: number[] };

export async function replicateTopItems(
	ctx: RunContext,
	simCounts: SimCounts,
	ranked: RankedItem[],
	winningRequests: ReadonlyMap<number, RaidSimRequest>,
): Promise<ReplicatedRow[]> {
	const { seeds, onProgress, request } = ctx;
	const top = usesPairedReplication(seeds) ? ranked.filter(isReplicable).slice(0, PAIRED_REPLICATE_TOP_N) : [];
	simCounts.total = simCounts.done + (top.length === 0 ? 0 : (seeds.length - 1) * (1 + top.length));
	onProgress?.({
		stage: 'simming',
		done: simCounts.done,
		total: simCounts.total,
	});
	if (top.length === 0) return [];
	const requests = top.map(item => {
		const candReq = winningRequests.get(item.itemId);
		if (!candReq) {
			throw new RankError('internal', `no recorded request for ranked item ${item.itemId} (${item.name}); ` + `paired replication cannot re-sim it`);
		}
		return candReq;
	});

	const simAt = (req: RaidSimRequest, s: number) => async (): Promise<number> => {
		const { dps } = await simFor(ctx, req, s);
		bumpProgress(ctx, simCounts, s);
		return dps;
	};
	const tasks = [request, ...requests].flatMap(req => seeds.map(s => simAt(req, s)));
	const dps = await promisePool(tasks, ctx.deps.concurrency ?? 1);
	const baselineDps = dps.slice(0, seeds.length);
	return top.map((item, row) => {
		const rowDps = dps.slice((row + 1) * seeds.length, (row + 2) * seeds.length);
		return { item, deltas: rowDps.map((d, i) => d - baselineDps[i]!) };
	});
}

function bumpProgress(ctx: RunContext, simCounts: SimCounts, seedForRun: number): void {
	if (seedForRun === ctx.seeds[0]) return;
	simCounts.done += 1;
	ctx.onProgress?.({
		stage: 'simming',
		done: simCounts.done,
		total: simCounts.total,
	});
}

async function simFor(ctx: RunContext, req: RaidSimRequest, seedForRun: number): Promise<SimObservation> {
	const opts = { seed: seedForRun, iterations: ctx.iterations };
	const outcome = await simOrFailure(ctx.deps, req, ctx.simVersion, opts);
	if ('simError' in outcome) {
		const err = outcome.simError;
		if (err instanceof SimCancelled) throw err;
		throw new RankError('sim-failed', err instanceof Error ? err.message : String(err));
	}
	return outcome.observation;
}

export function applyReplicatedDeltas(replicated: readonly ReplicatedRow[], baselineDps: number, cutoff: Cutoff): void {
	for (const { item, deltas } of replicated) {
		item.se = pairedReplicateSe(deltas);
		item.seMethod = 'paired-replicate';
		item.deltaDps = deltas.reduce((sum, d) => sum + d, 0) / deltas.length;
		item.deltaPct = baselineDps === 0 ? 0 : (item.deltaDps / baselineDps) * 100;
		item.belowCutoff = !meetsCutoff(item.deltaDps, cutoff);
	}
}
