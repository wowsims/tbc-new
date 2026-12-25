import type { Progress } from './engine/rank';
import { DEFAULT_SEED_COUNT, isReplicable, PAIRED_REPLICATE_TOP_N } from './engine/se';
import { TimeLeftSmoother } from './time_left';

export const TAB_REPLICATE_SEED_COUNT = DEFAULT_SEED_COUNT;

export type RunActivity = 'preparing' | 'candidates' | 'set-bonuses' | 'replication' | 'ranking';

export function doneAtLastCandidateFor(total: number, seedCount: number, topN: number): number | null {
	if (seedCount <= 1) return total;
	const extra = seedCount - 1;
	const candidatesIfAtMostTopN = (total - seedCount) / seedCount;
	if (Number.isInteger(candidatesIfAtMostTopN) && candidatesIfAtMostTopN >= 0 && candidatesIfAtMostTopN <= topN) return 1 + candidatesIfAtMostTopN;
	const candidatesIfMoreThanTopN = total - 1 - extra * (1 + topN);
	if (Number.isInteger(candidatesIfMoreThanTopN) && candidatesIfMoreThanTopN > topN) return 1 + candidatesIfMoreThanTopN;
	return null;
}

export type RunTimeline = {
	readonly sims: ReadonlyArray<{ readonly t: number; readonly done: number; readonly afterRanking: boolean }>;
	readonly rankingAt: number | undefined;
	readonly total: number;
	readonly doneAtLastCandidate: number | null;
	readonly concurrency: number;
	readonly now: number;
	readonly replicableRowCount: number;
	readonly seedCount: number;
	readonly topN: number;
	readonly finalTotal?: number;
	readonly inFlight?: number;
	readonly candidateSims?: number;
	readonly candidateSimsEnded?: number;
	readonly stageStartedAt?: number;
};

export function expectedFinalDone(run: RunTimeline): number {
	if (run.finalTotal !== undefined) return run.finalTotal;
	const doneAtLastCandidate = run.doneAtLastCandidate;
	if (doneAtLastCandidate === null) return run.total;
	const c = doneAtLastCandidate - 1;
	const before = run.sims.filter(s => !s.afterRanking);
	const lastBefore = before[before.length - 1];
	const n = lastBefore ? Math.min(lastBefore.done - 1, c) : 0;
	const q = run.replicableRowCount;
	const projected = n >= c ? q : n > 0 ? (q * c) / n : 0;
	const rows = Math.min(run.topN, projected);
	const expected = doneAtLastCandidate + (rows === 0 ? 0 : (run.seedCount - 1) * (1 + rows));
	const after = run.sims.filter(s => s.afterRanking);
	const lastAfter = after[after.length - 1];
	return lastAfter && lastAfter.done > expected ? run.total : expected;
}

export function estimateRemainingMs(run: RunTimeline): number | undefined {
	const stage = stageUnderWay(run);
	if (!stage || run.stageStartedAt === undefined) return undefined;
	const elapsed = run.now - run.stageStartedAt;
	if (elapsed <= 0) return undefined;
	const done = stage.done + (run.inFlight ?? 0);
	if (done <= 0) return undefined;
	return Math.max(0, (elapsed / done) * (stage.size - done));
}

function stageUnderWay(run: RunTimeline): { size: number; done: number } | undefined {
	const last = run.sims[run.sims.length - 1];
	if (!last) return undefined;
	if (run.rankingAt === undefined) {
		if (run.doneAtLastCandidate === null || last.done >= run.doneAtLastCandidate) return undefined;
		if (run.candidateSims === undefined) return undefined;
		return { size: run.candidateSims, done: run.candidateSimsEnded ?? 0 };
	}
	const before = run.sims.filter(s => !s.afterRanking);
	const lastBefore = before[before.length - 1];
	if (run.finalTotal === undefined || !lastBefore) return undefined;
	return { size: run.finalTotal - lastBefore.done, done: last.done - lastBefore.done };
}

export type RunProgressView = {
	activity: RunActivity;
	stage: Exclude<Progress, { kind: 'row' }>['stage'];
	done?: number;
	total?: number;
	doneAtLastCandidate: number | null;
	remainingMs?: number;
	shownRemainingMs?: number;
	concurrency: number;
	replicableRowCount: number;
};

type TrackerOptions = {
	seedCount?: number;
	topN?: number;
};

export class RunProgressTracker {
	private readonly options: Required<TrackerOptions>;
	private activity: RunActivity = 'preparing';
	private stage: RunProgressView['stage'] = 'starting';
	private total: number | undefined;
	private finalTotal: number | undefined;
	private doneAtLastCandidate: number | null = null;
	private readonly sims: Array<{ t: number; done: number; afterRanking: boolean }> = [];
	private rankingAt: number | undefined;
	private concurrency = 1;
	private replicableRowCount = 0;
	private stopped = false;
	private estimate: number | undefined;
	private readonly timeLeft = new TimeLeftSmoother();
	private shownEstimate: number | undefined;
	private readonly inFlight = new Map<string, number>();
	private readonly endedSims = new Set<string>();
	private candidateSims: number | undefined;
	private candidateSimsEnded = 0;
	private stageStartedAt: number | undefined;

	constructor(options: TrackerOptions = {}) {
		this.options = { seedCount: TAB_REPLICATE_SEED_COUNT, topN: PAIRED_REPLICATE_TOP_N, ...options };
	}

	setConcurrency(n: number): void {
		this.concurrency = n;
	}

	noteStop(): void {
		this.stopped = true;
	}

	observe(p: Progress, nowMs: number): void {
		if ('kind' in p) {
			this.observeRow(p.row);
			return;
		}
		this.stage = p.stage;
		switch (p.stage) {
			case 'starting':
			case 'reading-gear':
			case 'composing':
			case 'building-pool':
				this.activity = 'preparing';
				return;
			case 'simming':
				this.observeSimming(p.done, p.total, p.candidateSims, nowMs);
				break;
			case 'ranking': {
				this.rankingAt = nowMs;
				this.stageStartedAt = undefined;
				const done = this.lastDone();
				const timeline = this.timeline(nowMs);
				this.activity =
					done === undefined || this.stopped || (timeline !== undefined && done >= expectedFinalDone(timeline)) ? 'ranking' : 'replication';
				break;
			}
		}
		this.recompute(nowMs);
	}

	observeIterations(simId: string, completed: number, total: number, nowMs: number): void {
		if ((this.activity !== 'candidates' && this.activity !== 'replication') || total <= 0) return;
		if (this.endedSims.has(simId)) return;
		this.stageStartedAt ??= nowMs;
		if (completed >= total) {
			this.endedSims.add(simId);
			this.inFlight.delete(simId);
			if (this.activity === 'candidates') this.candidateSimsEnded += 1;
			return;
		}
		this.inFlight.set(simId, completed / total);
		this.recompute(nowMs);
	}

	view(): RunProgressView {
		return {
			activity: this.activity,
			stage: this.stage,
			...(this.total === undefined ? {} : { done: this.lastDone(), total: this.total }),
			doneAtLastCandidate: this.doneAtLastCandidate,
			...(!this.stopped && this.estimate !== undefined ? { remainingMs: this.estimate } : {}),
			...(!this.stopped && this.shownEstimate !== undefined ? { shownRemainingMs: this.shownEstimate } : {}),
			concurrency: this.concurrency,
			replicableRowCount: this.replicableRowCount,
		};
	}

	private observeRow(row: { readonly belowCutoff: boolean; readonly simmed?: false }): void {
		if (this.rankingAt !== undefined || !isReplicable(row)) return;
		this.replicableRowCount += 1;
	}

	private observeSimming(done: number, total: number, candidateSims: number | undefined, nowMs: number): void {
		const afterRanking = this.rankingAt !== undefined;
		if (!afterRanking && candidateSims !== undefined) this.candidateSims = candidateSims;
		const namesStage = this.total === undefined || (afterRanking && this.finalTotal === undefined);
		if (!namesStage) this.stageStartedAt ??= nowMs;
		if (this.total === undefined) {
			this.doneAtLastCandidate = doneAtLastCandidateFor(total, this.options.seedCount, this.options.topN);
		}
		this.total = total;
		if (afterRanking && this.finalTotal === undefined) this.finalTotal = total;
		this.sims.push({ t: nowMs, done, afterRanking });
		if (afterRanking) {
			this.activity = this.stopped || done >= expectedFinalDone(this.timeline(nowMs)!) ? 'ranking' : 'replication';
			return;
		}
		if (this.doneAtLastCandidate !== null && done > this.doneAtLastCandidate) this.doneAtLastCandidate = null;
		this.activity = this.doneAtLastCandidate !== null && done === this.doneAtLastCandidate ? 'set-bonuses' : 'candidates';
	}

	private lastDone(): number | undefined {
		return this.sims[this.sims.length - 1]?.done;
	}

	private timeline(nowMs: number): RunTimeline | undefined {
		if (this.total === undefined) return undefined;
		return {
			sims: this.sims,
			rankingAt: this.rankingAt,
			total: this.total,
			doneAtLastCandidate: this.doneAtLastCandidate,
			concurrency: this.concurrency,
			now: nowMs,
			replicableRowCount: this.replicableRowCount,
			seedCount: this.options.seedCount,
			topN: this.options.topN,
			...(this.finalTotal === undefined ? {} : { finalTotal: this.finalTotal }),
			inFlight: [...this.inFlight.values()].reduce((sum, share) => sum + share, 0),
			...(this.candidateSims === undefined ? {} : { candidateSims: this.candidateSims }),
			candidateSimsEnded: this.candidateSimsEnded,
			...(this.stageStartedAt === undefined ? {} : { stageStartedAt: this.stageStartedAt }),
		};
	}

	private recompute(nowMs: number): void {
		const done = this.lastDone();
		const timeline = this.timeline(nowMs);
		if (done === undefined || timeline === undefined) return;
		this.estimate = estimateRemainingMs(timeline);
		this.shownEstimate = this.timeLeft.next(this.estimate, nowMs);
	}
}
