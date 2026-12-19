import {
	DistributionMetrics,
	ErrorOutcome,
	ErrorOutcomeType,
	HealthFightEstimate,
	PresimResolveResult,
	ProgressMetrics,
	RaidSimRequest,
	RaidSimResult,
	RoundBlock,
	RoundDecideRequest,
	RoundDecideResult,
	RoundRule,
	RoundState,
	UnitMetrics,
} from '@generated/proto/api';
import { HealingModel } from '@generated/proto/common';
import { SimRequest } from '@worker/types';

import { MAX_ITERATIONS } from '../settings/precision';
import { newSignals, SimSignals } from '../sim_signal_manager';
import { noop } from '../utils/misc';
import { ceilDiv, mergeSums, NO_SUMS, type Sums, sumsOfMetric } from '../utils/sums';
import { generateRequestId, WorkerPool, WorkerProgressCallback } from '../workers/worker_pool';
import { ROUND_BLOCK_ITERATIONS } from './rounds_constants_auto_gen';

const PROGRESS_INTERVAL_MS = 100;

export interface LanesDecision {
	/** Ascending. */
	leave: readonly number[];
	end: boolean;
	/** Sizes the progress bar, and a one-lane run counts only the blocks that start below it. 0 counts every block. */
	projectedIterations: number;
	/** Ends the run with this error. */
	error?: ErrorOutcome;
}

interface LanesProgress {
	/** Iterations, every lane together. */
	completed: number;
	total: number;
	/** Lanes that have left the run. */
	lanesDone: number;
	lanes: number;
	/** The total as the rule projects it, before it is lowered to hold the fraction shown: what a time left reads. */
	projected: number;
	/**
	 * The raid's DPS and HPS sums over the counted blocks whose round is not decided, which a one-lane run shows with
	 * those of its decided rounds.
	 */
	pendingDps: Sums;
	pendingHps: Sums;
	/** `forecast` gave the total: no round is decided and the blocks' spread forecasts it. */
	isForecast: boolean;
	/** The rounds the rule has decided. */
	decidedRounds: number;
}

interface RunLanesOptions<B> {
	laneCount: number;
	/**
	 * A lane's request, built when a block or a presim needs it, so the run holds no request per lane but lane 0's. Every
	 * lane runs at lane 0's seed. A seed of 0 is drawn once for the run.
	 */
	laneRequest: (lane: number) => RaidSimRequest;
	/** Per lane. */
	maxIterations: number;
	/** Block `k` runs this many iterations from iteration `k·blockIterations`, or `ROUND_BLOCK_ITERATIONS` without it. */
	blockIterations?: number;
	/**
	 * The progress bar's total until the first decision: exact or an upper bound, as a fraction shown against a lower total
	 * is held. A one-lane run counts only the blocks that start below it. 0 counts every block.
	 */
	initialTotal: number;
	/**
	 * Until round 0 is decided, the bar's total as the sums of every block that has reported forecast it, counted or not.
	 * 0 keeps the total it had.
	 */
	forecast?: (dps: Sums, hps: Sums) => number;
	/** What the run keeps of a lane's block until its round is decided. Never called for a block that holds an error. */
	extract: (lane: number, result: RaidSimResult) => B;
	/**
	 * One call per completed round, rounds in order: what `extract` kept of block `round` of every live lane, in lane
	 * order. Go decides. A round with an errored block ends the run with the first error in lane order instead.
	 */
	decide: (round: number, live: readonly number[], blocks: readonly B[], workerIndex: number) => Promise<LanesDecision>;
	onProgress: (progress: LanesProgress) => void;
	/** Hears true before lane 0's presim runs and false once it is done, and nothing when there is nothing to presim. */
	onPresim?: (running: boolean) => void;
	/**
	 * The worker every decision goes to. Without it a decision goes to the worker whose block completed the round, which
	 * waits for it before its next block. With it the deciding worker waits for every pending decision before its next
	 * block, as a block posted ahead of a decision holds the decision until the block yields, and the other workers go on
	 * with blocks of the lanes live meanwhile.
	 */
	decideWorker?: number;
}

interface RunningBlock {
	lane: number;
	round: number;
	signals: SimSignals;
	/** The finished iterations the block's sim last reported, and the sums of its raid DPS and HPS over them. */
	done: number;
	dps: Sums;
	hps: Sums;
}

type PendingBlock<B> = { value: B; error?: undefined } | { error: ErrorOutcome };

type HealingModels = ReadonlyArray<ReadonlyArray<HealingModel | undefined>>;

interface LanePresim {
	error?: ErrorOutcome;
	models?: HealingModels;
	estimate?: HealthFightEstimate;
}

// The request with each player's healing model where the models hold one, and the health fight's estimate where there
// is one. It shares every other nested message.
const withPresim = (request: RaidSimRequest, { models = [], estimate }: LanePresim = {}): RaidSimRequest => {
	const withEstimate = estimate ? { ...request, simOptions: { ...request.simOptions!, healthFightEstimate: estimate } } : request;
	if (!withEstimate.raid || !models.length) return withEstimate;
	const parties = withEstimate.raid.parties.map((party, p) => ({
		...party,
		players: party.players.map((player, i) => ({ ...player, healingModel: models[p]?.[i] ?? player.healingModel })),
	}));
	return { ...withEstimate, raid: { ...withEstimate.raid, parties } };
};

export const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

export const abortedOutcome = () => ErrorOutcome.create({ type: ErrorOutcomeType.ErrorOutcomeAborted });

/**
 * Ends a tool's run on an error: logs its message, sends the final progress message `finalProgress` builds and returns
 * the result, which stands when onProgress throws.
 */
export const sendErrorResult = <R>(
	error: string | ErrorOutcome,
	onProgress: WorkerProgressCallback,
	resultOf: (error: ErrorOutcome) => R,
	finalProgress: (result: R) => ProgressMetrics,
	onThrown: (thrown: unknown) => void = noop,
): R => {
	const outcome = typeof error === 'string' ? ErrorOutcome.create({ message: error }) : error;
	if (outcome.message) console.error(outcome.message);
	const result = resultOf(outcome);
	try {
		onProgress(finalProgress(result));
	} catch (thrown) {
		onThrown(thrown);
	}
	return result;
};

/** A round's result as the run's decision: a result that holds an error ends the run with it. */
export const decisionOf = ({
	error,
	leave,
	end,
	projectedIterations,
}: {
	error?: ErrorOutcome;
	leave: readonly number[];
	end: boolean;
	projectedIterations: bigint;
}): LanesDecision => (error ? { leave: [], end: true, projectedIterations: 0, error } : { leave, end, projectedIterations: Number(projectedIterations) });

/**
 * Decides each round of a run on `rule` through roundDecide, carrying the rule's state from round to round, and hands
 * every result that holds no error to `onResult`.
 */
export const roundDecider = (workerPool: WorkerPool, rule: RoundRule, onResult: (result: RoundDecideResult) => void) => {
	let state: RoundState | undefined;
	return async (round: number, live: readonly number[], blocks: readonly RoundBlock[], workerIndex: number): Promise<LanesDecision> => {
		const result = await workerPool.roundDecide(RoundDecideRequest.create({ rule, state, round, live: [...live], blocks: [...blocks] }), workerIndex);
		if (!result.error) {
			state = result.state;
			onResult(result);
		}
		return decisionOf(result);
	};
};

/**
 * The iteration counts a progress message of a run of many lanes carries, as progressCounts in
 * sim/core/round_runner.go gives them: no total before a Target ± run's first decision, and both counts scaled by one factor
 * past the int32 range.
 */
export const progressCounts = (completed: number, total: number, beforeFirstDecision: boolean) => {
	if (beforeFirstDecision) return { completedIterations: Math.min(completed, MAX_ITERATIONS), totalIterations: 0 };
	if (total <= MAX_ITERATIONS) return { completedIterations: completed, totalIterations: total };
	return { completedIterations: Math.trunc((completed * MAX_ITERATIONS) / total), totalIterations: MAX_ITERATIONS };
};

/**
 * What the stat weights and the stat sweep rules read of a block: the first player's per-iteration values in the five
 * metrics and the chance of death, which the sweep's rule does not read.
 */
export const valuesBlockOf = (lane: number, result: RaidSimResult): RoundBlock => {
	const { dps, hps, threat, dtps, tmi, chanceOfDeath } = result.raidMetrics!.parties[0].players[0];
	const values = (metric?: DistributionMetrics) => DistributionMetrics.create({ allValues: metric?.allValues });
	return RoundBlock.create({
		lane,
		player: UnitMetrics.create({ dps: values(dps), hps: values(hps), threat: values(threat), dtps: values(dtps), tmi: values(tmi), chanceOfDeath }),
	});
};

// Whether a player of the request presims its healing model, or the request is a health fight with no duration
// estimate, which only Go resolves: requestNeedsPresim, healthFightNeedsPresim and healingModelNeedsPresim in sim/core,
// read here only so the presim is announced before the worker answers.
const requestNeedsPresim = (request: RaidSimRequest) =>
	(!!request.encounter?.useHealth && !request.simOptions?.healthFightEstimate) ||
	(request.raid?.parties.some(party =>
		party.players.some(({ healingModel }) => !!healingModel && !healingModel.presimmed && healingModel.hps === 0 && healingModel.cadenceSeconds !== 0),
	) ??
		false);
const errorOutcome = (message: string) => ErrorOutcome.create({ message });
const resolvedRequest = ({ error, request }: PresimResolveResult): { request: RaidSimRequest; error?: undefined } | { error: ErrorOutcome } => {
	if (error) return { error };
	if (!request) return { error: errorOutcome('Resolving the presims returned no request.') };
	return { request };
};
// A block's abort only asks its worker to stop. A failed request changes nothing for the run.
const abortBlock = (block: RunningBlock) => block.signals.abort.trigger().catch(noop);

/**
 * The browser twin of rounds.Run in sim/core/rounds/run.go: blocks are issued round first, one at a time on each pool
 * worker, and the next round's blocks of the lanes live now are taken while a round still runs. A round is decided
 * once every live lane's block of it is in: on the worker whose block came in last, before that worker takes its next
 * block, or on `decideWorker` when the run names one. A block of a lane that leaves is aborted, and every block still
 * running is aborted when the run ends.
 */
export const runLanes = async <B>(run: RunLanesOptions<B>, workerPool: WorkerPool, signals: SimSignals): Promise<ErrorOutcome | undefined> => {
	const { laneCount, maxIterations, blockIterations = ROUND_BLOCK_ITERATIONS } = run;
	if (laneCount <= 0) return errorOutcome('A run needs at least one lane.');
	if (maxIterations <= 0) return errorOutcome("Iterations can't be 0 or negative!");
	const firstLane = run.laneRequest(0);
	const seed = firstLane.simOptions!.randomSeed || BigInt(Date.now());
	const runId = firstLane.requestId || generateRequestId(SimRequest.raidSimAsync);
	// Shares every nested message with its lane but simOptions, and nothing writes to a request it sends. Without the
	// precision, as a block goes whole to a worker's raidSimAsync, which would start a Target ± run of its own.
	const prepare = (lane: RaidSimRequest): RaidSimRequest => ({ ...lane, simOptions: { ...lane.simOptions!, precision: undefined, randomSeed: seed } });
	let base = prepare(firstLane);

	let presimRan = false;
	const announcesPresim = !!run.onPresim && requestNeedsPresim(base);
	if (announcesPresim) run.onPresim!(true);
	// Stop ends the run at once. The worker finishes the presim it holds, which takes no signal.
	let unsubscribePresimAbort = noop;
	const stopped = new Promise<undefined>(resolve => {
		unsubscribePresimAbort = signals.abort.onTrigger(async () => resolve(undefined));
	});
	try {
		const presim = await Promise.race([workerPool.resolvePresims(base), stopped]);
		if (!presim) return abortedOutcome();
		const resolved = resolvedRequest(presim);
		if (resolved.error) return resolved.error;
		base = resolved.request;
		presimRan = presim.hasPresim;
	} catch (error) {
		return errorOutcome(messageOf(error));
	} finally {
		unsubscribePresimAbort();
	}
	if (announcesPresim) run.onPresim!(false);
	if (signals.abort.isTriggered()) return abortedOutcome();

	// The lanes differ by gear or bonus stats alone, and the presims read only the healing model and the encounter, so
	// without a presim in lane 0 no lane has one. With one, each other lane resolves once, on the worker that takes its
	// first block, and its later blocks wait for that. A presim writes only the healing model (ApplyToConfig in
	// sim/core/health.go) and a health fight's duration estimate, so the lane keeps the models it resolved to, by party
	// and player, and the estimate, and builds its request for each block. A failed presim fails each of the lane's
	// blocks.
	const lanePresims = new Map<number, Promise<LanePresim>>();
	const presimOf = (lane: number, workerIndex: number) => {
		let presim = lanePresims.get(lane);
		if (!presim) {
			presim = workerPool
				.resolvePresims(prepare(run.laneRequest(lane)), workerIndex)
				.then((result): LanePresim => {
					const resolved = resolvedRequest(result);
					if (resolved.error) return { error: resolved.error };
					return {
						models: resolved.request.raid?.parties.map(party => party.players.map(player => player.healingModel)) ?? [],
						estimate: resolved.request.simOptions?.healthFightEstimate,
					};
				})
				.catch((error): LanePresim => ({ error: errorOutcome(messageOf(error)) }));
			lanePresims.set(lane, presim);
		}
		return presim;
	};

	const maxRounds = ceilDiv(maxIterations, blockIterations);
	let live = Array.from({ length: laneCount }, (_, lane) => lane);
	let liveSet = new Set(live);
	let round = 0;
	const pending = new Map<number, Map<number, PendingBlock<B>>>();
	const running = new Map<string, RunningBlock>();

	let issueRound = 0;
	let lastIssued = -1;
	const peekBlock = (): [number, number] | undefined => {
		for (let r = issueRound, after = lastIssued; r < maxRounds; r++, after = -1) {
			const lane = live.find(l => l > after);
			if (lane !== undefined) return [lane, r];
		}
		return undefined;
	};
	const nextBlock = () => {
		const next = peekBlock();
		if (next) [lastIssued, issueRound] = next;
		return next;
	};

	// The finished blocks that may still count, by block.
	const ran = new Map<string, { lane: number; round: number; iterations: number; dps: Sums; hps: Sums }>();
	// The finished blocks of decided rounds that count.
	let counted = 0;
	// The round each lane that left was decided last in.
	const leftIn = new Map<number, number>();
	let barCompleted = 0;
	let barTotal = 0;
	let projected = run.initialTotal;
	let lastProgress = 0;
	let deciding = false;
	// As rounds.Run counts: a block counts, finished, failed, aborted or running as far as it reported, unless its lane
	// left before its round, so the last report reads the iterations the result keeps and a lane that leaves takes its
	// run-ahead blocks back out. A run of many lanes counts every other block and raises the total to its count. A
	// one-lane run counts the blocks of the rounds it decided and, until it ends, those that start below the projection
	// (every block while there is none), so a projection that falls takes the count back with it.
	const counts = (lane: number, blockRound: number, end: boolean) => {
		const left = leftIn.get(lane);
		if (left !== undefined && blockRound > left) return false;
		return laneCount > 1 || blockRound < round || (!end && (projected <= 0 || blockRound * blockIterations < projected));
	};
	// At most one report every 100 ms, and one at the end that shows the run done. Completed never reads above total.
	// Nothing reports while a decision is pending, as rounds.Run decides a round before it reports again.
	const reportProgress = (end = false) => {
		if (!end && (deciding || Date.now() - lastProgress < PROGRESS_INTERVAL_MS)) return;
		// Before a round is decided the blocks' own spread forecasts the total, from every block that has reported: the
		// blocks counted depend on that total.
		let forecast = false;
		if (run.forecast && round === 0 && !end) {
			let dps = NO_SUMS;
			let hps = NO_SUMS;
			for (const block of [...ran.values(), ...running.values()]) {
				dps = mergeSums(dps, block.dps);
				hps = mergeSums(hps, block.hps);
			}
			const forecastTotal = run.forecast(dps, hps);
			if (forecastTotal > 0) {
				projected = forecastTotal;
				forecast = true;
			}
		}
		let done = counted;
		let pendingDps = NO_SUMS;
		let pendingHps = NO_SUMS;
		const count = (blockRound: number, iterations: number, dps: Sums, hps: Sums) => {
			done += iterations;
			if (blockRound < round) return;
			pendingDps = mergeSums(pendingDps, dps);
			pendingHps = mergeSums(pendingHps, hps);
		};
		for (const block of ran.values()) if (counts(block.lane, block.round, end)) count(block.round, block.iterations, block.dps, block.hps);
		for (const block of running.values()) if (counts(block.lane, block.round, end)) count(block.round, block.done, block.dps, block.hps);
		if (done === 0) return;
		let total = end || projected <= 0 || (laneCount > 1 && done > projected) ? done : projected;
		done = Math.min(done, total);
		const unheld = total;
		// The bar only moves forward: where the fraction would fall, the total is held at the last fraction shown. The
		// products come before the division, so a fraction held with no new iterations keeps its total exactly.
		if (barCompleted > 0 && done * barTotal < total * barCompleted) total = Math.max(done, Math.floor((done * barTotal) / barCompleted));
		barCompleted = done;
		barTotal = total;
		run.onProgress({
			completed: done,
			total,
			lanesDone: laneCount - live.length,
			lanes: laneCount,
			projected: unheld,
			pendingDps,
			pendingHps,
			isForecast: forecast,
			decidedRounds: round,
		});
		lastProgress = Date.now();
	};

	return new Promise(resolve => {
		let settled = false;
		const settle = (outcome?: ErrorOutcome) => {
			if (settled) return;
			if (!outcome) reportProgress(true);
			settled = true;
			unsubscribeAbort();
			for (const block of running.values()) abortBlock(block);
			resolve(outcome);
		};
		const unsubscribeAbort = signals.abort.onTrigger(async () => settle(abortedOutcome()));

		// Decides every round the block completes, as the Ledger does. A block of a lane that has left is dropped.
		const add = async (lane: number, blockRound: number, result: RaidSimResult, workerIndex: number) => {
			if (!liveSet.has(lane) || blockRound < round) return;
			if (!pending.has(blockRound)) pending.set(blockRound, new Map());
			pending.get(blockRound)!.set(lane, result.error ? { error: result.error } : { value: run.extract(lane, result) });
			while (!settled) {
				const inRound = pending.get(round);
				if (!inRound || live.some(l => !inRound.has(l))) return;
				const blocks: B[] = [];
				for (const l of live) {
					const block = inRound.get(l)!;
					if (block.error) return settle(block.error);
					blocks.push(block.value);
				}
				pending.delete(round);
				deciding = true;
				const decision = await run.decide(round, live, blocks, run.decideWorker ?? workerIndex);
				deciding = false;
				if (settled) return;
				if (decision.error) return settle(decision.error);
				if (decision.leave.some((leaving, i) => i > 0 && leaving <= decision.leave[i - 1])) {
					return settle(errorOutcome(`Round ${round}'s decision leaves lanes ${decision.leave.join(', ')}, which are not ascending.`));
				}
				for (const leaving of decision.leave) {
					leftIn.set(leaving, round);
					lanePresims.delete(leaving);
				}
				round++;
				const leaving = new Set(decision.leave);
				live = live.filter(l => !leaving.has(l));
				liveSet = new Set(live);
				if (decision.end || !live.length) {
					// A run that ends leaves with every lane it did not name.
					for (const l of live) if (!leftIn.has(l)) leftIn.set(l, round - 1);
					return settle();
				}
				projected = decision.projectedIterations;
				for (const [key, block] of ran) {
					const left = leftIn.get(block.lane);
					if (left !== undefined && block.round > left) ran.delete(key);
					else if (block.round < round) {
						counted += block.iterations;
						ran.delete(key);
					}
				}
				for (const block of running.values()) if (!liveSet.has(block.lane)) abortBlock(block);
			}
		};

		// Handles one finished block. The calls are chained, so blocks are handled one at a time in the order they finish.
		const finish = async (key: string, lane: number, blockRound: number, result: RaidSimResult, workerIndex: number) => {
			if (settled) return;
			// An aborted or failed block keeps what it reported.
			const reported = running.get(key)!;
			ran.set(key, {
				lane,
				round: blockRound,
				iterations: Math.max(result.iterationsDone, reported.done),
				dps: result.raidMetrics?.dps ? sumsOfMetric(result.raidMetrics.dps) : reported.dps,
				hps: result.raidMetrics?.hps ? sumsOfMetric(result.raidMetrics.hps) : reported.hps,
			});
			running.delete(key);
			await add(lane, blockRound, result, workerIndex);
			if (settled) return;
			reportProgress();
			if (!running.size && !peekBlock()) settle();
		};

		let handled = Promise.resolve();
		const runWorker = async (workerIndex: number) => {
			for (let next = nextBlock(); next && !settled; next = nextBlock()) {
				const [lane, blockRound] = next;
				const key = `${lane}-${blockRound}`;
				const block: RunningBlock = { lane, round: blockRound, signals: newSignals(), done: 0, dps: NO_SUMS, hps: NO_SUMS };
				running.set(key, block);
				let presim: LanePresim | undefined;
				if (presimRan && lane > 0) {
					presim = await presimOf(lane, workerIndex);
					if (settled) return;
				}
				const laneBase = lane === 0 ? base : withPresim(prepare(run.laneRequest(lane)), presim);
				const options = laneBase.simOptions!;
				const start = blockRound * blockIterations;
				const request: RaidSimRequest = {
					...laneBase,
					requestId: `${runId}-${key}`,
					simOptions: {
						...options,
						iterations: Math.min(blockIterations, maxIterations - start),
						randomSeed: seed + BigInt(start),
						debugFirstIteration: options.debugFirstIteration && lane === 0 && blockRound === 0,
					},
				};

				// A block's presim and abort messages report 0, so its count only rises. Its final message counts once finish
				// takes the block, as a Go block's reports stop one iteration short of its count. The pool calls this from its
				// message handler, where a throw would leave the block's request pending, so it ends the run instead.
				const onBlockProgress = ({ completedIterations, dps, hps, dpsSumSq, hpsSumSq, finalRaidResult }: ProgressMetrics) => {
					if (settled || finalRaidResult || completedIterations <= block.done) return;
					block.done = completedIterations;
					block.dps = { n: completedIterations, sum: dps * completedIterations, sumSq: dpsSumSq };
					block.hps = { n: completedIterations, sum: hps * completedIterations, sumSq: hpsSumSq };
					try {
						reportProgress();
					} catch (error) {
						settle(errorOutcome(messageOf(error)));
					}
				};
				const result = presim?.error
					? RaidSimResult.create({ error: presim.error })
					: await workerPool
							.raidSimAsync(request, onBlockProgress, block.signals, workerIndex)
							.catch(error => RaidSimResult.create({ error: errorOutcome(messageOf(error)) }));
				if (settled) return;
				handled = handled.then(() => finish(key, lane, blockRound, result, workerIndex)).catch(error => settle(errorOutcome(messageOf(error))));
				if (run.decideWorker === undefined || run.decideWorker === workerIndex) await handled;
			}
		};

		for (let workerIndex = 0; workerIndex < workerPool.getNumWorkers(); workerIndex++) {
			runWorker(workerIndex).catch(error => settle(errorOutcome(messageOf(error))));
		}
	});
};
