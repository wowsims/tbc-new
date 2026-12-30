import type { RunNote } from './disclosure';
import { repairErrorOr } from './hit-budget';
import { getItem } from './items';
import { MetaRepairError } from './meta-repair';
import type { RankedItem } from './rank-types';
import { breakSplitSkipNote } from './run-notes';
import { type RaidSimRequest, simCacheKey, stableStringify } from './seams/sim-runner';
import type { BonusGearArgs, BonusGearBuilders, FutureBonus } from './set-bonus-gear';
import { isBuildFailure } from './set-less-copies';
import { setCreditUnmeasured, setPotentialIncrements } from './set-potential';
import { type PlacedItem, setCounts, setNameOf, type SetThreshold } from './set-value';
import { readCachedSim, simEachOnce } from './sim-calls';
import type { SimItemSpec } from './slots';

type BrokenBonus = { setId: number; threshold: SetThreshold };

export type ChosenPartners = {
	builders: BonusGearBuilders;
	rowSwapOf: ReadonlyMap<RankedItem, PlacedItem>;
	partnersOf: ReadonlyMap<FutureBonus, PlacedItem[]>;
};

type BonusOffQueue = {
	requests: Map<string, { request: RaidSimRequest; beforeRequest: RaidSimRequest }>;
	pending: Array<{
		future: FutureBonus;
		key: string;
		broken: BrokenBonus[];
	}>;
};

export async function measureBonusOff(args: BonusGearArgs, chosen: ChosenPartners): Promise<void> {
	const queue: BonusOffQueue = { requests: new Map(), pending: [] };
	await queueShownBonuses(args, chosen, queue);

	const paired = new Map<string, RaidSimRequest>();
	for (const [key, { request, beforeRequest }] of queue.requests) {
		if (await readCachedSim(args.deps, beforeRequest, args.simVersion, args.runOpts)) {
			paired.set(key, request);
		}
	}
	const { deltas: offDeltas, errors: offErrors } = await simEachOnce(args, paired, '[upgrades] increment not split into breaks and pieces: the sim failed');
	for (const { future, key, broken } of queue.pending) {
		const simError = offErrors.get(key);
		if (simError !== undefined) {
			pushBreakSplitNotes(args.bonusNotes, args.equipment, broken, { error: simError });
		}
		const delta = offDeltas.get(key);
		if (!delta) continue;
		future.bonusOffDps = delta.deltaDps;
		future.bonusOffSe = delta.se;
		future.bonusOff = broken;
	}
}

async function queueShownBonuses(args: BonusGearArgs, chosen: ChosenPartners, queue: BonusOffQueue): Promise<void> {
	for (const item of args.ranked) {
		const setContext = item.setContext;
		const rowSwap = chosen.rowSwapOf.get(item);
		if (!setContext || !rowSwap || setCreditUnmeasured(setContext)) continue;
		const increments = setPotentialIncrements(setContext, args.cutoff);
		if (!increments) continue;
		let prevSwaps: PlacedItem[] | undefined = [rowSwap];
		let firstIncrement = true;
		for (const increment of increments) {
			const f = (setContext.futureBonuses ?? []).find(x => x.threshold === increment.threshold);
			const partners = f ? chosen.partnersOf.get(f) : undefined;
			const swaps = partners ? [rowSwap, ...partners] : undefined;
			if (increment.broken.length > 0 && f !== undefined && swaps !== undefined && prevSwaps !== undefined) {
				const broken = increment.broken.map(b => ({
					setId: b.setId,
					threshold: b.threshold as SetThreshold,
				}));
				await queueBonusOff(args, chosen.builders, queue, { future: f, prevSwaps, swaps, broken, firstIncrement });
			}
			prevSwaps = swaps;
			firstIncrement = false;
		}
	}
}

async function queueBonusOff(
	args: BonusGearArgs,
	builders: BonusGearBuilders,
	queue: BonusOffQueue,
	shown: {
		future: FutureBonus;
		prevSwaps: readonly PlacedItem[];
		swaps: readonly PlacedItem[];
		broken: BrokenBonus[];
		firstIncrement: boolean;
	},
): Promise<void> {
	const { future, prevSwaps, swaps, broken, firstIncrement } = shown;
	const beforeBuild = builders.build(prevSwaps);
	const before = beforeBuild?.equipment;
	const after = builders.build(swaps)?.equipment;
	if (!beforeBuild || !before || !after) return;
	const brokenSets = new Set(broken.map(b => b.setId));
	const prevIds = new Set(prevSwaps.map(p => p.itemId));
	const replaced = [...new Set(swaps.filter(p => !prevIds.has(p.itemId)).map(p => p.slotIndex))]
		.filter(slot => {
			const setId = setIdAt(before, slot);
			return setId !== undefined && brokenSets.has(setId);
		})
		.sort((a, b) => a - b);
	if (replaced.length === 0) return;
	if (!copiesLeaveEachLostSetAtCountAfter(before, after, replaced, brokenSets)) return;
	const beforeAndOffEntries = repairErrorOr(await args.requestsPerLayout(builders.rebuild(prevSwaps), beforeBuild, [{}, { setLess: replaced }]));
	if (beforeAndOffEntries instanceof MetaRepairError) {
		console.warn(
			'[upgrades] increment not split into breaks and pieces: the gem repair of the gear before or the bonus-off gear failed',
			beforeAndOffEntries,
		);
		return;
	}
	const [beforeEntry, offEntry] = beforeAndOffEntries;
	if (!beforeEntry || !offEntry || isBuildFailure(beforeEntry) || isBuildFailure(offEntry)) {
		const error = [beforeEntry, offEntry].find(isBuildFailure)?.buildError;
		console.warn('[upgrades] increment not split into breaks and pieces: its request could not be built', error);
		if (error !== undefined) {
			pushBreakSplitNotes(args.bonusNotes, args.equipment, broken, { error, notBuilt: true });
		}
		return;
	}
	const beforeRequest = beforeEntry.request;
	const request = offEntry.request;
	if (firstIncrement && stableStringify(beforeRequest) !== stableStringify(args.composeFor(before))) {
		return;
	}
	const key = simCacheKey(request, args.simVersion, args.runOpts);
	if (!queue.requests.has(key)) queue.requests.set(key, { request, beforeRequest });
	queue.pending.push({ future, key, broken });
}

function copiesLeaveEachLostSetAtCountAfter(
	before: readonly SimItemSpec[],
	after: readonly SimItemSpec[],
	replaced: readonly number[],
	brokenSets: ReadonlySet<number>,
): boolean {
	for (const setId of brokenSets) {
		const copied = replaced.filter(slot => setIdAt(before, slot) === setId).length;
		if ((setCounts(before).get(setId) ?? 0) - copied !== (setCounts(after).get(setId) ?? 0)) {
			return false;
		}
	}
	return true;
}

function setIdAt(gear: readonly SimItemSpec[], slot: number): number | undefined {
	const id = gear[slot]?.id;
	return (id ? getItem(id)?.setId : undefined) ?? undefined;
}

function pushBreakSplitNotes(
	notes: RunNote[],
	equipment: readonly SimItemSpec[],
	broken: readonly BrokenBonus[],
	skip: { error: string; notBuilt?: true },
): void {
	for (const b of broken) {
		notes.push(
			breakSplitSkipNote({
				setName: setNameOf(equipment, b.setId),
				threshold: b.threshold,
				...skip,
			}),
		);
	}
}
