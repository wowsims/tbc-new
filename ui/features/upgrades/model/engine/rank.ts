import { type GemContext, gemContext } from './candidate-gems';
import { capProfileFor } from './cap-profile';
import { compose } from './compose';
import { CUTOFF } from './cutoff';
import { notesFromMetaRepair } from './disclosure';
import { applyRepairedGems } from './gear-swap';
import { gemsForPhase } from './gems';
import { type BaselineHitBudget, makeRequestsPerLayout, readBaselineHitBudget } from './hit-budget';
import type { GemRecolor } from './meta-repair';
import { equipmentFromPlayerGear } from './player-gear';
import { type CandidateResults, runCandidates } from './rank-candidates';
import { applyReplicatedDeltas, type ReplicatedRow, replicateTopItems, type SimCounts } from './rank-replication';
import { type EligibleCandidates, eligibleCandidates, raceFromSkeleton, repairWornMeta, resolveSeeds, type RunContext } from './rank-setup';
import { byBisTagCountThenItemId, type Deps, type PartialRanking, type Progress, type RankedItem, RankError, type Ranking, type RankInput } from './rank-types';
import { candidateSkipNote, offHandBlockedNotes, oneHandBlockedNotes, uniqueNotes } from './run-notes';
import type { SimObservation } from './seams/sim-runner';
import { emptySetPhase, runSetPhase, type SetPhaseOutcome } from './set-phase';
import { SimCancelled, simOrFailure, stopGuardedDeps } from './sim-calls';
import type { SimItemSpec } from './slots';
export { type RankInput, type Deps, type Progress, RankError, type RankedItem, type SetContext, type Ranking, type PartialRanking } from './rank-types';

type RunSetup = {
	gems: GemContext;
	metaAdjusted: boolean;
	metaRecolors: GemRecolor[];
	pool: EligibleCandidates;
};

export async function rankUpgrades(input: RankInput, callerDeps: Deps, onProgress?: (p: Progress) => void): Promise<Ranking | PartialRanking> {
	const deps = stopGuardedDeps(callerDeps);
	onProgress?.({ stage: 'starting' });
	const cutoff = CUTOFF;

	onProgress?.({ stage: 'reading-gear' });
	const worn = await deps.gear.readGear();

	onProgress?.({ stage: 'composing' });
	const race = input.race ?? raceFromSkeleton(deps.raidSimSkeleton);
	const composeFor = (forEquipment: readonly SimItemSpec[]) => {
		const database = deps.simDatabaseFor?.(forEquipment);
		return compose(deps.raidSimSkeleton, {
			name: input.character.name.toLowerCase(),
			race,
			equipment: forEquipment,
			...(database !== undefined ? { database } : {}),
		});
	};
	const capProfile = capProfileFor(input.spec);
	const hitPercentStat = capProfile.repair.kind === 'budget' ? capProfile.repair.hitPercentPseudoStat : undefined;

	const { iterations, seeds, runOpts } = resolveSeeds(input);

	const gems = gemContext(deps.phaseGems ?? gemsForPhase(input.maxPhase), deps.epWeights, input.spec);
	const { socketed, metaAdjusted, metaRecolors } = await repairWornMeta({ deps, worn, capProfile, hitPercentStat, composeFor, runOpts, gems });

	const equipment = applyRepairedGems(equipmentFromPlayerGear(worn), socketed);

	const request = composeFor(equipment);

	onProgress?.({ stage: 'building-pool' });
	const pool = eligibleCandidates(input, deps, equipment);

	const simVersion = await deps.sim.version();

	const ctx: RunContext = {
		input,
		deps,
		onProgress,
		cutoff,
		composeFor,
		capProfile,
		hitPercentStat,
		iterations,
		seeds,
		runOpts,
		simVersion,
		equipment,
		request,
	};

	return runRanking(ctx, { gems, metaAdjusted, metaRecolors, pool });
}

async function runRanking(ctx: RunContext, setup: RunSetup): Promise<Ranking | PartialRanking> {
	const { deps, onProgress, simVersion, runOpts, request } = ctx;
	const simCounts: SimCounts = { done: 0, total: 0 };

	const baselineOutcome = await simOrFailure(deps, request, simVersion, runOpts);
	if ('simError' in baselineOutcome) {
		const err = baselineOutcome.simError;
		if (err instanceof SimCancelled) throw err;
		throw new RankError('sim-failed', err instanceof Error ? err.message : String(err));
	}
	const { observation } = baselineOutcome;
	simCounts.done = 1;

	const baselineHitBudget = await readBaselineHitBudget(ctx, setup.gems, observation);
	const requestsPerLayout = makeRequestsPerLayout(ctx, baselineHitBudget);

	const candidates = await runCandidates(ctx, setup.pool, baselineHitBudget, observation.dps, simCounts);
	const { ranked, winningRequests } = candidates;
	let { aborted } = candidates;
	const signal = deps.signal;

	const setPhase = await runSetPhase(ctx, candidates, baselineHitBudget, observation, requestsPerLayout, aborted);
	if (signal?.aborted) aborted = true;
	onProgress?.({ stage: 'ranking' });
	ranked.sort(bySimmedThenDelta);
	let replicated: ReplicatedRow[] = [];
	if (!aborted) {
		try {
			replicated = await replicateTopItems(ctx, simCounts, ranked, winningRequests);
		} catch (err) {
			if (!(err instanceof SimCancelled)) throw err;
		}
	}
	if (signal?.aborted) aborted = true;
	if (aborted) {
		dropSetFigures(ranked, setPhase);
	} else {
		applyReplicatedDeltas(replicated, observation.dps, ctx.cutoff);
	}
	ranked.sort(bySimmedThenDelta);
	stampRanks(ranked);

	const rankingBase = assembleRanking(ctx, setup, observation, baselineHitBudget, candidates, setPhase);
	return aborted ? { ...rankingBase, complete: false } : { ...rankingBase, complete: true };
}

function bySimmedThenDelta(a: RankedItem, b: RankedItem): number {
	if (a.simmed === false && b.simmed !== false) return 1;
	if (b.simmed === false && a.simmed !== false) return -1;
	if (a.deltaDps !== b.deltaDps) return b.deltaDps - a.deltaDps;
	return byBisTagCountThenItemId(a, b);
}

function dropSetFigures(ranked: RankedItem[], setPhase: SetPhaseOutcome): void {
	setPhase.setBonusResult = emptySetPhase();
	setPhase.setBonusNotes.length = 0;
	setPhase.setCheckNotes.length = 0;
	for (const item of ranked) delete item.setContext;
}

function stampRanks(ranked: readonly RankedItem[]): void {
	let rank = 1;
	for (const item of ranked) {
		if (item.simmed === false) {
			item.rank = null;
			continue;
		}
		if (item.belowCutoff) {
			item.rank = null;
		} else {
			item.rank = rank;
			rank += 1;
		}
	}
}

function assembleRanking(
	ctx: RunContext,
	setup: RunSetup,
	observation: SimObservation,
	baselineHitBudget: BaselineHitBudget,
	candidates: CandidateResults,
	setPhase: SetPhaseOutcome,
): Omit<Ranking, 'complete'> {
	const { input, cutoff, iterations, seeds } = ctx;
	const { metaAdjusted, metaRecolors } = setup;
	const { blockedOffHand, blockedOneHand } = setup.pool;
	const { hitCapNotes } = baselineHitBudget;
	const { ranked, candidateSkips } = candidates;
	const { setBonusResult, setBonusNotes, setCheckNotes } = setPhase;
	const setBonuses = setBonusResult.bonuses;

	return {
		cutoff,
		baseline: {
			dps: observation.dps,
			stdev: observation.stdev,
			metaAdjusted,
		},
		assumptions: {
			maxPhase: input.maxPhase,
			seeds,
			iterations,
		},
		substitutions: [
			...notesFromMetaRepair(metaRecolors),
			...hitCapNotes,
			...offHandBlockedNotes(blockedOffHand.length),
			...oneHandBlockedNotes(blockedOneHand.length),
			...candidateSkips.map(candidateSkipNote),
			...uniqueNotes([...setCheckNotes, ...setBonusNotes]),
		],
		items: ranked,
		...(setBonuses.length > 0 ? { setBonuses } : {}),
		...(setBonusResult.brokenSetValues.length > 0 ? { brokenSetValues: setBonusResult.brokenSetValues } : {}),
		...(setBonusResult.wornSetLadder.length > 0 ? { wornSetLadder: setBonusResult.wornSetLadder } : {}),
		...(setBonusResult.crossingChecks.length > 0 ? { crossingChecks: setBonusResult.crossingChecks } : {}),
		...(setBonusResult.setScreen ? { setScreen: setBonusResult.setScreen } : {}),
	};
}
