import type { GemContext } from './candidate-gems';
import type { Cutoff } from './cutoff';
import type { RunNote } from './disclosure';
import { type BaselineHitBudget, isRepairFailure, requestOf, type RequestsPerCopyLayout } from './hit-budget';
import { MetaRepairError } from './meta-repair';
import { estimateCombinedDelta, type PartnerPiece } from './partner-choice';
import type { PoolEntry } from './pool';
import type { CandidateResults } from './rank-candidates';
import type { RunContext } from './rank-setup';
import type { BrokenSetValue, CrossingCheck, Deps, RankInput, SetBonusValue, WornSetCountEntry } from './rank-types';
import { setScreenSkipNote } from './run-notes';
import type { RaidSimRequest, SimObservation, SimRunOpts } from './seams/sim-runner';
import { measureBonusGear } from './set-bonus-gear';
import { buildAddedGear, measureSetBonusValues } from './set-bonus-values';
import { applySetContext } from './set-context';
import { errorText, type SimFailure } from './set-less-copies';
import { measureCrossingChecks, type SetReach, setReach } from './set-reach';
import { runSetScreenOn, type SetScreen, type SetScreenInput } from './set-screen';
import { brokenSetBonuses, type CountsAsBreak, type DpsSample, type OwnDelta, sampleOf, setNameOf } from './set-value';
import { countsAsBreakFrom, wornSetValues } from './set-worn-ladder';
import { simOrFailure } from './sim-calls';
import type { SimItemSpec } from './slots';

export type SetPhaseContext = {
	readonly deps: Deps;
	readonly candidates: readonly PoolEntry[];
	readonly equipment: readonly SimItemSpec[];
	readonly gems: GemContext;
	readonly input: RankInput;
	readonly composeFor: (equipment: readonly SimItemSpec[]) => RaidSimRequest;
	readonly ownDeltasByItemId: ReadonlyMap<number, OwnDelta>;
	readonly baseline: DpsSample;
	readonly simVersion: string;
	readonly runOpts: SimRunOpts;
	readonly setBonusNotes: RunNote[];
	readonly setCheckNotes: RunNote[];
	readonly cutoff: Cutoff;
	readonly baselineStdev: number;
	readonly requestsPerLayout: RequestsPerCopyLayout;
};

export type SetPhaseResult = {
	bonuses: SetBonusValue[];
	brokenSetValues: BrokenSetValue[];
	brokenBonusDpsByKey: ReadonlyMap<string, number | undefined>;
	wornSetLadder: WornSetCountEntry[];
	crossingChecks: CrossingCheck[];
	firstSlotIndexByItemId: Map<number, number>;
	setIdsNotValued: number[];
	setScreen?: SetScreen;
};

export type SampleRunnerFor = (what: string) => (request: RaidSimRequest) => Promise<DpsSample | SimFailure>;

export async function buildSetBonuses(ctx: SetPhaseContext): Promise<SetPhaseResult> {
	const { candidates, equipment, baselineStdev } = ctx;
	const makeCachedSampleRun = (what: string) => cachedSampleRun(ctx, what);
	const { wornSetLadder, countsAsBreak, brokenSetValues, brokenBonusDpsByKey } = await wornSetValues(ctx, makeCachedSampleRun);
	const candidateItemIds = candidates.map(entry => entry.itemId);
	const nameOfSet = (setId: number) => setNameOf(equipment, setId, candidateItemIds);
	const reach = await setReach(ctx, nameOfSet);
	const { setIdsWithCandidates, firstSlotIndexByItemId } = reach;

	const screenInput = setScreenInputFor(ctx, reach, nameOfSet);
	const crossingChecks = await measureCrossingChecks(ctx, reach, makeCachedSampleRun);
	const setScreen: SetScreen | undefined = screenInput
		? await runSetScreenOn({
				...screenInput,
				estimatedDeltaAt: (setId, threshold) => estimatedDeltaAt(ctx, reach, countsAsBreak, brokenBonusDpsByKey, crossingChecks, setId, threshold),
				baselineStdev,
			})
		: undefined;
	const screenedOut = new Set(setScreen ? setScreen.sets.filter(s => !s.kept).map(s => s.setId) : []);

	if (setIdsWithCandidates.size === 0) {
		return { ...emptySetPhase(), brokenSetValues, brokenBonusDpsByKey, wornSetLadder, ...(setScreen ? { setScreen } : {}) };
	}

	const { results, setIdsNotValued } = await measureSetBonusValues(ctx, reach, { cachedSampleRun: makeCachedSampleRun }, nameOfSet, screenedOut);

	return {
		bonuses: results,
		brokenSetValues,
		brokenBonusDpsByKey,
		wornSetLadder,
		crossingChecks,
		firstSlotIndexByItemId,
		setIdsNotValued,
		...(setScreen ? { setScreen } : {}),
	};
}

function cachedSampleRun(ctx: SetPhaseContext, what: string): (request: RaidSimRequest) => Promise<DpsSample | SimFailure> {
	const { deps, simVersion, runOpts } = ctx;
	return async (request: RaidSimRequest): Promise<DpsSample | SimFailure> => {
		const outcome = await simOrFailure(deps, request, simVersion, runOpts);
		if ('simError' in outcome) {
			if (!deps.signal?.aborted) {
				console.warn(`[upgrades] ${what} not measured: the sim failed`, outcome.simError);
			}
			return { simError: errorText(outcome.simError) };
		}
		return sampleOf(outcome.observation, runOpts.iterations);
	};
}

function setScreenInputFor(ctx: SetPhaseContext, reach: SetReach, nameOfSet: (setId: number) => string): SetScreenInput | undefined {
	const { deps, simVersion, runOpts, setCheckNotes, requestsPerLayout } = ctx;
	const { setIdsWithCandidates, wornCounts, selectFor, reachableCounts } = reach;
	return deps.setScreenMode === 'on'
		? {
				sets: [...setIdsWithCandidates]
					.sort((a, b) => a - b)
					.map(setId => {
						const worn = wornCounts.get(setId) ?? 0;
						const reachable = reachableCounts(setId, worn);
						return {
							setId,
							worn,
							reach: reachable[reachable.length - 1] ?? worn,
						};
					}),
				gearAt: (setId, threshold) => {
					const selection = selectFor(setId, threshold);
					if (!selection.ok) return undefined;
					const pieces = selection.addedPieces;
					const gear = buildAddedGear(ctx, pieces);
					if (gear instanceof MetaRepairError) return undefined;
					return {
						added: pieces,
						requestsFor: async copiesList =>
							(await requestsPerLayout(gear.rebuildGear, gear.builtGear, copiesList)).map(entry =>
								isRepairFailure(entry) ? undefined : requestOf(entry),
							),
					};
				},
				runSimAt: (request, opts) => simOrFailure(deps, request, simVersion, opts),
				seed: runOpts.seed,
				...(deps.signal ? { signal: deps.signal } : {}),
				...(deps.concurrency !== undefined ? { concurrency: deps.concurrency } : {}),
				onSimFailed: (setId, error) =>
					setCheckNotes.push(
						setScreenSkipNote({
							setName: nameOfSet(setId),
							error,
						}),
					),
				onRequestNotBuilt: (setId, error) =>
					setCheckNotes.push(
						setScreenSkipNote({
							setName: nameOfSet(setId),
							error,
							notBuilt: true,
						}),
					),
			}
		: undefined;
}

function estimatedDeltaAt(
	ctx: SetPhaseContext,
	reach: SetReach,
	countsAsBreak: CountsAsBreak,
	brokenBonusDpsByKey: ReadonlyMap<string, number | undefined>,
	crossingChecks: readonly CrossingCheck[],
	setId: number,
	threshold: number,
): number | undefined {
	const { equipment, ownDeltasByItemId } = ctx;
	const { selectFor } = reach;
	const selection = selectFor(setId, threshold);
	if (!selection.ok) return undefined;
	const crossing = crossingChecks.find(c => c.setId === setId && c.count === selection.piecesWorn + 1);
	if (crossing && crossing.dps === undefined) return undefined;
	const crossedBonusInEachOwnDelta = crossing?.dps ?? 0;
	const pieces: PartnerPiece[] = [];
	for (const piece of selection.addedPieces) {
		const ownDelta = ownDeltasByItemId.get(piece.itemId)?.deltaDps;
		if (ownDelta === undefined) return undefined;
		pieces.push({
			itemId: piece.itemId,
			slotIndex: piece.slotIndex,
			ownDeltaDps: ownDelta,
		});
	}
	const [row, ...rest] = pieces;
	if (!row) return undefined;
	const estimate = estimateCombinedDelta(
		{
			row,
			brokenBy: swaps => brokenSetBonuses(equipment, swaps, setId, countsAsBreak),
			breakDps: (s, c) => brokenBonusDpsByKey.get(`${s}:${c}`),
		},
		rest,
	);
	return estimate === undefined ? undefined : estimate - pieces.length * crossedBonusInEachOwnDelta;
}

export function emptySetPhase(): SetPhaseResult {
	return {
		bonuses: [],
		brokenSetValues: [],
		brokenBonusDpsByKey: new Map(),
		wornSetLadder: [],
		crossingChecks: [],
		firstSlotIndexByItemId: new Map(),
		setIdsNotValued: [],
	};
}

export type SetPhaseOutcome = {
	setBonusResult: SetPhaseResult;
	setBonusNotes: RunNote[];
	setCheckNotes: RunNote[];
};

export async function runSetPhase(
	ctx: RunContext,
	candidates: CandidateResults,
	baselineHitBudget: BaselineHitBudget,
	observation: SimObservation,
	requestsPerLayout: RequestsPerCopyLayout,
	abortedBefore: boolean,
): Promise<SetPhaseOutcome> {
	const { input, deps, cutoff, composeFor, iterations, simVersion, runOpts, equipment } = ctx;
	const { ranked, ownDeltasByItemId, simCandidates } = candidates;
	const { gems } = baselineHitBudget;
	const signal = deps.signal;
	let aborted = abortedBefore;

	const setBonusNotes: RunNote[] = [];
	const setCheckNotes: RunNote[] = [];

	const setBonusResult = aborted
		? emptySetPhase()
		: await buildSetBonuses({
				deps,
				candidates: simCandidates,
				equipment,
				gems,
				input,
				composeFor,
				ownDeltasByItemId,
				baseline: sampleOf(observation, iterations),
				simVersion,
				runOpts,
				setBonusNotes,
				setCheckNotes,
				cutoff,
				baselineStdev: observation.stdev,
				requestsPerLayout,
			});
	if (signal?.aborted) aborted = true;
	const countsAsBreak = countsAsBreakFrom(setBonusResult.wornSetLadder);
	const setBonuses = setBonusResult.bonuses;
	const hasSetContext = setBonuses.length > 0 || setBonusResult.setIdsNotValued.length > 0;
	if (hasSetContext) {
		applySetContext({
			ranked,
			setBonuses,
			equipment,
			brokenBonusDpsByKey: setBonusResult.brokenBonusDpsByKey,
			firstSlotIndexByItemId: setBonusResult.firstSlotIndexByItemId,
			countsAsBreak,
			crossingChecks: setBonusResult.crossingChecks,
			setIdsNotValued: setBonusResult.setIdsNotValued,
		});
	}
	if (!aborted && hasSetContext) {
		await measureBonusGear({
			deps,
			ranked,
			setBonuses,
			equipment,
			gems,
			composeFor,
			ownDeltasByItemId,
			brokenBonusDpsByKey: setBonusResult.brokenBonusDpsByKey,
			firstSlotIndexByItemId: setBonusResult.firstSlotIndexByItemId,
			countsAsBreak,
			baseline: sampleOf(observation, iterations),
			simVersion,
			runOpts,
			cutoff,
			requestsPerLayout,
			bonusNotes: setBonusNotes,
		});
	}
	return { setBonusResult, setBonusNotes, setCheckNotes };
}
