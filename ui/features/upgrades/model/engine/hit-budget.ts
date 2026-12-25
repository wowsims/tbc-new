import type { GemContext } from './candidate-gems';
import { type CapProfile, hitCapBudgetFrom, perSpellHitTalentTaken } from './cap-profile';
import { gearHitRating } from './caps';
import type { RunNote } from './disclosure';
import { candidateSwapPreRepair, type ChainBuild } from './gear-swap';
import { type GemRecolor, inactiveMeta, MetaRepairError } from './meta-repair';
import type { RunContext } from './rank-setup';
import { type Deps, RankError } from './rank-types';
import { hitCapFullWeightNote, hitCapPerSpellTalentNote, hitCapUnknownNote } from './run-notes';
import { type PlayerStatsObservation, type RaidSimRequest, type SimObservation, type SpellDamageBySchool, stableStringify } from './seams/sim-runner';
import { applyCopies, type BuildFailure, errorText, isBuildFailure } from './set-less-copies';
import { readStats, SimCancelled } from './sim-calls';

export class CandidateHitReadFailed extends Error {
	override readonly name = 'CandidateHitReadFailed';

	constructor(readonly cause: unknown) {
		super(cause instanceof Error ? cause.message : String(cause));
	}
}

export function hitPercentOf(observed: PlayerStatsObservation, pseudoStat: number): number {
	const hitPercent = observed.pseudoStats[pseudoStat];
	if (typeof hitPercent !== 'number' || !Number.isFinite(hitPercent)) {
		throw new Error(`hit percent read as ${String(hitPercent)}`);
	}
	return hitPercent;
}

export async function hitPercentOrSimFailed(
	read: Promise<PlayerStatsObservation>,
	pseudoStat: number,
): Promise<{ observed: PlayerStatsObservation; hitPercent: number }> {
	let observed: PlayerStatsObservation;
	try {
		observed = await read;
	} catch (err) {
		if (err instanceof SimCancelled) throw err;
		throw new RankError('sim-failed', errorText(err));
	}
	return { observed, hitPercent: hitPercentOf(observed, pseudoStat) };
}

export async function readHitCap(deps: Deps, capProfile: CapProfile, request: RaidSimRequest, hitStat: number, spellDamageBySchool?: SpellDamageBySchool) {
	const { observed, hitPercent } = await hitPercentOrSimFailed(readStats(deps.sim, request, deps.signal), hitStat);
	return {
		hitPercent,
		budget: hitCapBudgetFrom(capProfile, request, observed.pseudoStats, spellDamageBySchool),
	};
}

function talentsStringFromRequest(request: RaidSimRequest): string | undefined {
	const raw = (
		request as {
			raid?: {
				parties?: Array<{ players?: Array<{ talentsString?: string }> }>;
			};
		}
	).raid?.parties?.[0]?.players?.[0]?.talentsString;
	return typeof raw === 'string' ? raw : undefined;
}

export type CopyLayout = {
	setKept?: readonly number[];
	setLess?: readonly number[];
};

export type LayoutRequest = {
	request: RaidSimRequest;
	recolors: readonly GemRecolor[];
};

type RepairFailure = { repairError: MetaRepairError };

export type LayoutResult = LayoutRequest | BuildFailure | RepairFailure;

export const isRepairFailure = (entry: LayoutResult | undefined): entry is RepairFailure => entry !== undefined && 'repairError' in entry;

export const repairErrorOr = (entries: readonly LayoutResult[]): MetaRepairError | Array<LayoutRequest | BuildFailure> =>
	entries.find(isRepairFailure)?.repairError ?? entries.filter((entry): entry is LayoutRequest | BuildFailure => !isRepairFailure(entry));

export type RequestsPerCopyLayout = (rebuild: (gems: GemContext) => ChainBuild, base: ChainBuild, copiesList: readonly CopyLayout[]) => Promise<LayoutResult[]>;

export const requestOf = (entry: LayoutRequest | BuildFailure): RaidSimRequest | BuildFailure => (isBuildFailure(entry) ? entry : entry.request);

export const SET_BONUS_HIT_CHANGE_TOLERANCE = 0.5;

export type BaselineHitBudget = {
	gems: GemContext;
	baselineSimHit: number | undefined;
	hitCapNotes: RunNote[];
};

export async function readBaselineHitBudget(ctx: RunContext, gems: GemContext, observation: SimObservation): Promise<BaselineHitBudget> {
	const { deps, capProfile, hitPercentStat, equipment, request } = ctx;
	let baselineSimHit: number | undefined;
	const hitCapNotes: RunNote[] = [];
	if (hitPercentStat !== undefined) {
		try {
			const { hitPercent, budget } = await readHitCap(deps, capProfile, request, hitPercentStat, observation.spellDamageBySchool);
			if (budget) {
				gems = {
					...gems,
					repairHitBudget: {
						stat: budget.stat,
						baselineRemaining: budget.remaining,
						baselineGearHit: gearHitRating(equipment, budget.stat),
						...(budget.groups ? { groups: budget.groups } : {}),
					},
				};
				baselineSimHit = hitPercent * capProfile.ratingPerPercent;
				const talent = perSpellHitTalentTaken(capProfile, talentsStringFromRequest(request));
				if (talent !== undefined) {
					hitCapNotes.push(hitCapPerSpellTalentNote(talent));
				}
			} else {
				hitCapNotes.push(hitCapUnknownNote());
			}
		} catch (err) {
			if (!(err instanceof SimCancelled)) throw err;
		}
	} else if (capProfile.repair.kind === 'fullWeight') {
		hitCapNotes.push(hitCapFullWeightNote());
	}
	return { gems, baselineSimHit, hitCapNotes };
}

export function makeRequestsPerLayout(ctx: RunContext, baselineHitBudget: BaselineHitBudget): RequestsPerCopyLayout {
	const { deps, composeFor, capProfile, hitPercentStat } = ctx;
	const { gems, baselineSimHit } = baselineHitBudget;
	const statsReadsByRequest = new Map<string, Promise<PlayerStatsObservation>>();
	let perGearHitBudgetsOff = false;
	return async (rebuild, base, copiesList) => {
		let plain: RaidSimRequest | BuildFailure;
		try {
			plain = composeFor(base.equipment);
		} catch (err) {
			plain = { buildError: errorText(err) };
		}
		const defaults = copiesList.map((copies): RaidSimRequest | BuildFailure => {
			if (isBuildFailure(plain)) return plain;
			try {
				return applyCopies(plain, copies);
			} catch (err) {
				return { buildError: errorText(err) };
			}
		});
		const shared = () => defaults.map(request => (isBuildFailure(request) ? request : { request, recolors: base.recolors }));
		const hitBudget = gems.repairHitBudget;
		if (!base.repaired || !hitBudget || hitPercentStat === undefined || baselineSimHit === undefined || perGearHitBudgetsOff) {
			return shared();
		}
		try {
			const buildHit = gearHitRating(base.equipment, hitBudget.stat);
			const out: LayoutResult[] = [];
			for (let i = 0; i < copiesList.length; i++) {
				const request = defaults[i]!;
				if (isBuildFailure(request)) {
					out.push(request);
					continue;
				}
				const key = stableStringify(request);
				let read = statsReadsByRequest.get(key);
				if (!read) {
					read = readStats(deps.sim, request, deps.signal);
					statsReadsByRequest.set(key, read);
				}
				const { hitPercent } = await hitPercentOrSimFailed(read, hitPercentStat);
				const setBonusHit = setBonusHitChange(hitPercent, capProfile, baselineSimHit, buildHit, hitBudget);
				if (Math.abs(setBonusHit) < SET_BONUS_HIT_CHANGE_TOLERANCE) {
					out.push({ request, recolors: base.recolors });
					continue;
				}
				let rebuilt: ChainBuild;
				try {
					rebuilt = rebuild(withShiftedBudget(gems, hitBudget, setBonusHit));
				} catch (err) {
					if (!(err instanceof MetaRepairError)) throw err;
					out.push({ repairError: err });
					continue;
				}
				out.push({
					request: applyCopies(composeFor(rebuilt.equipment), copiesList[i]!),
					recolors: rebuilt.recolors,
				});
			}
			return out;
		} catch (err) {
			if (!(err instanceof SimCancelled)) throw err;
			perGearHitBudgetsOff = true;
			return shared();
		}
	};
}

export async function candidateRepairGems(
	ctx: RunContext,
	baselineHitBudget: BaselineHitBudget,
	slotIndex: number,
	itemId: number,
	randomSuffix?: number,
): Promise<GemContext> {
	const { deps, composeFor, capProfile, hitPercentStat, equipment } = ctx;
	const { gems, baselineSimHit } = baselineHitBudget;
	const hitBudget = gems.repairHitBudget;
	if (!hitBudget || hitPercentStat === undefined || baselineSimHit === undefined) {
		return gems;
	}
	const pre = candidateSwapPreRepair(equipment, slotIndex, itemId, gems, randomSuffix);
	if (!inactiveMeta(pre.socketed)) return gems;
	const request = composeFor(pre.swapped);
	let hitPercent: number;
	try {
		hitPercent = hitPercentOf(await readStats(deps.sim, request, deps.signal), hitPercentStat);
	} catch (err) {
		if (err instanceof SimCancelled) throw err;
		throw new CandidateHitReadFailed(err);
	}
	const setBonusHit = setBonusHitChange(hitPercent, capProfile, baselineSimHit, gearHitRating(pre.swapped, hitBudget.stat), hitBudget);
	if (Math.abs(setBonusHit) < SET_BONUS_HIT_CHANGE_TOLERANCE) return gems;
	return withShiftedBudget(gems, hitBudget, setBonusHit);
}

type RepairHitBudget = NonNullable<GemContext['repairHitBudget']>;

function setBonusHitChange(hitPercent: number, capProfile: CapProfile, baselineSimHit: number, buildGearHit: number, hitBudget: RepairHitBudget): number {
	return hitPercent * capProfile.ratingPerPercent - baselineSimHit - (buildGearHit - hitBudget.baselineGearHit);
}

function withShiftedBudget(gems: GemContext, hitBudget: RepairHitBudget, setBonusHit: number): GemContext {
	return {
		...gems,
		repairHitBudget: {
			...hitBudget,
			baselineRemaining: hitBudget.baselineRemaining - setBonusHit,
		},
	};
}
