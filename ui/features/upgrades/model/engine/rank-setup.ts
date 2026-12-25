import type { GemContext } from './candidate-gems';
import { orderCandidatesByEp } from './candidate-order';
import { type CapProfile, type HitCapBudget, targetsAtCapLevel, usesSpellHitBudget } from './cap-profile';
import type { Cutoff } from './cutoff';
import { readHitCap } from './hit-budget';
import { isKaelTempLegendary } from './kael-temp';
import { type GemRecolor, inactiveMeta, MetaRepairError, repairMetaGems, type SocketedItem } from './meta-repair';
import { equipmentFromPlayerGear, socketedItemsFromPlayerGear } from './player-gear';
import { filterPoolByPhase, mainHandLeavesOffHandFree, offHandBlockedEntries, oneHandBlockedEntries, type PoolEntry } from './pool';
import { withCandidateSuffixes } from './random-suffix';
import { type Deps, type Progress, RankError, type RankInput } from './rank-types';
import { assertUsableSeeds, DEFAULT_SEED_COUNT, DegenerateSeedsError, replicateSeeds } from './se';
import type { PlayerGear } from './seams/gear-source';
import type { RaidSimRequest, SimRunOpts, SpellDamageBySchool } from './seams/sim-runner';
import { errorText } from './set-less-copies';
import { SimCancelled } from './sim-calls';
import { SIM_ORDER, type SimItemSpec } from './slots';
import type { Race } from './types';

export const DEFAULT_ITERATIONS = 5000;

export const DEFAULT_SEED_BASE = 11;

export function defaultSeedsFor(iterations: number): number[] {
	return replicateSeeds(DEFAULT_SEED_BASE, DEFAULT_SEED_COUNT, iterations);
}

export function raceFromSkeleton(skeleton: RaidSimRequest): Race {
	const raw = (
		skeleton as {
			raid?: { parties?: Array<{ players?: Array<{ race?: string }> }> };
		}
	).raid?.parties?.[0]?.players?.[0]?.race;
	if (raw && isRace(raw)) return raw;
	return 'RaceHuman';
}

function isRace(value: string): value is Race {
	return (
		value === 'RaceHuman' ||
		value === 'RaceDwarf' ||
		value === 'RaceNightElf' ||
		value === 'RaceGnome' ||
		value === 'RaceDraenei' ||
		value === 'RaceOrc' ||
		value === 'RaceUndead' ||
		value === 'RaceTauren' ||
		value === 'RaceTroll' ||
		value === 'RaceBloodElf'
	);
}

export type RunContext = {
	readonly input: RankInput;
	readonly deps: Deps;
	readonly onProgress: ((p: Progress) => void) | undefined;
	readonly cutoff: Cutoff;
	readonly composeFor: (equipment: readonly SimItemSpec[]) => RaidSimRequest;
	readonly capProfile: CapProfile;
	readonly hitPercentStat: number | undefined;
	readonly iterations: number;
	readonly seeds: number[];
	readonly runOpts: SimRunOpts;
	readonly simVersion: string;
	readonly equipment: SimItemSpec[];
	readonly request: RaidSimRequest;
};

export function resolveSeeds(input: RankInput): { iterations: number; seeds: number[]; runOpts: SimRunOpts } {
	const iterations = input.iterations ?? DEFAULT_ITERATIONS;
	const seeds = input.seeds ?? defaultSeedsFor(iterations);
	try {
		assertUsableSeeds(seeds, iterations);
	} catch (err) {
		if (err instanceof DegenerateSeedsError) {
			throw new RankError('internal', err.message);
		}
		throw err;
	}
	const seed = seeds[0] ?? DEFAULT_SEED_BASE;
	const runOpts = { seed, iterations };
	return { iterations, seeds, runOpts };
}

export async function repairWornMeta({
	deps,
	worn,
	capProfile,
	hitPercentStat,
	composeFor,
	runOpts,
	gems,
}: {
	deps: Deps;
	worn: PlayerGear;
	capProfile: CapProfile;
	hitPercentStat: number | undefined;
	composeFor: (equipment: readonly SimItemSpec[]) => RaidSimRequest;
	runOpts: SimRunOpts;
	gems: GemContext;
}): Promise<{ socketed: SocketedItem[]; metaAdjusted: boolean; metaRecolors: GemRecolor[] }> {
	const preRepairSocketed = socketedItemsFromPlayerGear(worn);
	let socketed: SocketedItem[] = preRepairSocketed;
	let metaAdjusted = false;
	let metaRecolors: GemRecolor[] = [];
	let wornHitBudget: HitCapBudget | undefined;
	if (hitPercentStat !== undefined && inactiveMeta(preRepairSocketed)) {
		const preRequest = composeFor(equipmentFromPlayerGear(worn));
		let spellDamage: SpellDamageBySchool | undefined;
		if (usesSpellHitBudget(capProfile) && targetsAtCapLevel(preRequest)) {
			try {
				spellDamage = (await deps.sim.run(preRequest, runOpts)).spellDamageBySchool;
			} catch (err) {
				if (err instanceof SimCancelled) throw err;
				throw new RankError('sim-failed', errorText(err));
			}
		}
		try {
			wornHitBudget = (await readHitCap(deps, capProfile, preRequest, hitPercentStat, spellDamage)).budget;
		} catch (err) {
			if (!(err instanceof SimCancelled)) throw err;
		}
	}
	try {
		const minimized = repairMetaGems({
			items: preRepairSocketed,
			epWeights: deps.epWeights,
			allowedGems: gems.fillGems,
			...(wornHitBudget ? { hitBudget: wornHitBudget } : {}),
		});
		socketed = minimized.items;
		metaAdjusted = minimized.metaAdjusted;
		metaRecolors = minimized.recolors;
	} catch (err) {
		if (err instanceof MetaRepairError) {
			throw new RankError('meta-unsolvable', err.message);
		}
		throw err;
	}
	return { socketed, metaAdjusted, metaRecolors };
}

export type EligibleCandidates = {
	equippedIds: Set<number>;
	mainHandIsOneHanded: boolean;
	blockedOffHand: PoolEntry[];
	blockedOneHand: PoolEntry[];
	ordered: PoolEntry[];
};

export function eligibleCandidates(input: RankInput, deps: Deps, equipment: readonly SimItemSpec[]): EligibleCandidates {
	const equippedIds = new Set(equipment.map(s => s.id).filter((id): id is number => !!id));
	const wornMainHandId = equipment[SIM_ORDER.indexOf('mainhand')]?.id;
	const mainHandIsOneHanded = mainHandLeavesOffHandFree(wornMainHandId);
	const phaseEligible = withCandidateSuffixes(
		filterPoolByPhase(deps.pool ?? [], input.maxPhase).filter(e => !isKaelTempLegendary(e.itemId)),
		equipment,
		deps.epWeights,
	);
	const blockedOffHand = offHandBlockedEntries(phaseEligible, input.spec, wornMainHandId);
	const blockedOneHand = oneHandBlockedEntries(phaseEligible, input.spec, wornMainHandId);
	const eligible =
		blockedOffHand.length + blockedOneHand.length === 0
			? phaseEligible
			: phaseEligible.filter(e => !blockedOffHand.includes(e) && !blockedOneHand.includes(e));
	const ordered = orderCandidatesByEp(eligible, equipment, deps.itemEp, input.spec);
	return { equippedIds, mainHandIsOneHanded, blockedOffHand, blockedOneHand, ordered };
}
