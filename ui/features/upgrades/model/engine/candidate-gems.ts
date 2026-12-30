import { GemColor } from '@generated/proto/common';
import { gemColorMatchesSocket } from '@sim/proto/gems';

import { capProfileFor, type HitCapGroup } from './cap-profile';
import { fillEligibleGems, type GemEntry, getGem } from './gems';
import { getItem, socketsFor } from './items';
import { gemColorCounts, metaDeficit, socketBonusActive } from './meta';
import { epScore, type EpWeights, Stat } from './stats';
import type { DetectedSpecId, SpecId } from './types';

function rankableSpec(spec: DetectedSpecId | undefined): SpecId | undefined {
	return spec === undefined || spec === 'feral-tank' ? undefined : spec;
}

type EpWeightRecord = Readonly<Record<string, number>>;

export type GemContext = {
	readonly phaseGems: readonly GemEntry[];
	readonly fillGems: readonly GemEntry[];
	readonly weights: EpWeights;
	readonly weightRecord: EpWeightRecord;
	readonly spec?: DetectedSpecId;
	readonly repairHitBudget?: {
		readonly stat: Stat;
		readonly baselineRemaining: number;
		readonly baselineGearHit: number;
		readonly groups?: readonly HitCapGroup[];
	};
};

export function gemContext(phaseGems: readonly GemEntry[], weights: EpWeights, spec?: DetectedSpecId): GemContext {
	return {
		phaseGems,
		fillGems: fillEligibleGems(phaseGems),
		weights,
		weightRecord: toWeightRecord(weights),
		...(spec !== undefined ? { spec } : {}),
	};
}

export function toWeightRecord(weights: EpWeights): EpWeightRecord {
	if (!Array.isArray(weights)) return weights as EpWeightRecord;
	const out: Record<string, number> = {};
	for (let i = 0; i < weights.length; i++) out[String(i)] = weights[i] ?? 0;
	return out;
}

const META_COLOR_EP_TOLERANCE = 1.0;

const RELENTLESS_EARTHSTORM_DIAMOND = 32409;
const CHAOTIC_SKYFIRE_DIAMOND = 34220;
const MYSTICAL_SKYFIRE_DIAMOND = 25893;

const PREFERRED_META_IDS: readonly number[] = [RELENTLESS_EARTHSTORM_DIAMOND];

export const SPEC_PREFERRED_METAS: Readonly<Record<DetectedSpecId, readonly number[]>> = {
	ret: PREFERRED_META_IDS,
	feral: PREFERRED_META_IDS,
	'feral-tank': PREFERRED_META_IDS,

	balance: [CHAOTIC_SKYFIRE_DIAMOND],
	mage: [CHAOTIC_SKYFIRE_DIAMOND],
	ele: [CHAOTIC_SKYFIRE_DIAMOND],
	warlock: [CHAOTIC_SKYFIRE_DIAMOND],

	shadow: [MYSTICAL_SKYFIRE_DIAMOND],

	hunter: PREFERRED_META_IDS,
	rogue: PREFERRED_META_IDS,
	enh: PREFERRED_META_IDS,
	warrior: PREFERRED_META_IDS,
};

export type FillEmptyOpts = {
	usedUnique?: ReadonlySet<number>;
	meta?: { metaId: number; otherGemIds: readonly number[] };
	spec?: DetectedSpecId;
};

export function fillEmptyCandidateGems(
	itemId: number,
	gems: readonly number[],
	allowedGems: readonly GemEntry[],
	epWeights: EpWeightRecord,
	opts: FillEmptyOpts = {},
): number[] {
	const sockets = socketsFor(itemId);
	if (sockets.length === 0) return [];

	const weights = gemFillWeights(epWeights, opts.spec);
	const base = sockets.map((_, i) => gems[i] ?? 0);
	const matched = fillEmpties(sockets, base, allowedGems, weights, true, opts);
	const free = fillEmpties(sockets, base, allowedGems, weights, false, opts);
	return layoutScore(itemId, sockets, free, weights) > layoutScore(itemId, sockets, matched, weights) ? free : matched;
}

export function gemFillWeights(epWeights: EpWeightRecord, spec?: DetectedSpecId): Record<string, number> {
	const profile = capProfileFor(rankableSpec(spec));
	const out: Record<string, number> = { ...epWeights };
	out[String(profile.hitStat)] = 0;
	if (profile.hasExpertiseCap) out[String(Stat.StatExpertiseRating)] = 0;
	return out;
}

function fillEmpties(
	sockets: readonly number[],
	base: readonly number[],
	allowedGems: readonly GemEntry[],
	epWeights: EpWeightRecord,
	matchColors: boolean,
	opts: FillEmptyOpts,
): number[] {
	const out = [...base];
	const usedUnique = new Set(opts.usedUnique ?? []);
	for (const id of out) {
		const g = getGem(id);
		if (g?.unique) usedUnique.add(id);
	}

	for (let i = 0; i < sockets.length; i++) {
		if ((out[i] ?? 0) > 0) continue;
		const placed = out.filter(id => id > 0);
		const pick = bestGemForSocket(
			sockets[i]!,
			allowedGems,
			epWeights,
			usedUnique,
			matchColors,
			opts.meta
				? {
						metaId: opts.meta.metaId,
						gearGemIds: [...opts.meta.otherGemIds, ...placed],
					}
				: undefined,
			opts.spec,
		);
		if (pick) {
			out[i] = pick.id;
			if (pick.unique) usedUnique.add(pick.id);
		} else {
			out[i] = 0;
		}
	}

	return out;
}

function bestGemForSocket(
	socket: number,
	allowedGems: readonly GemEntry[],
	epWeights: EpWeightRecord,
	usedUnique: ReadonlySet<number>,
	matchColors: boolean,
	metaCtx: { metaId: number; gearGemIds: readonly number[] } | undefined,
	spec: DetectedSpecId | undefined,
): GemEntry | undefined {
	const eligible: { gem: GemEntry; ep: number }[] = [];

	for (const gem of allowedGems) {
		if (gem.unique && usedUnique.has(gem.id)) continue;

		if (socket === GemColor.GemColorMeta) {
			if (gem.color !== GemColor.GemColorMeta) continue;
		} else if (gem.color === GemColor.GemColorMeta) {
			continue;
		} else if (matchColors && !gemColorMatchesSocket(gem.color, socket)) {
			continue;
		}

		eligible.push({ gem, ep: epScore(gem.stats, epWeights) });
	}

	if (eligible.length === 0) return undefined;

	if (socket === GemColor.GemColorMeta) {
		const preferredIds = spec === undefined ? PREFERRED_META_IDS : SPEC_PREFERRED_METAS[spec];
		for (const preferred of preferredIds) {
			const hit = eligible.find(e => e.gem.id === preferred);
			if (hit) return hit.gem;
		}
	}

	let bestEp = -Infinity;
	for (const e of eligible) {
		if (e.ep > bestEp) bestEp = e.ep;
	}

	const withinTolerance = eligible.filter(e => bestEp - e.ep <= META_COLOR_EP_TOLERANCE);
	const pool = withinTolerance.length > 0 ? withinTolerance : eligible;

	if (!metaCtx) {
		return pool.reduce((a, b) => (b.ep > a.ep ? b : a)).gem;
	}

	let best: { gem: GemEntry; ep: number; deficit: number } | undefined;
	for (const e of pool) {
		const afterDeficit = metaDeficit(metaCtx.metaId, gemColorCounts([...metaCtx.gearGemIds, e.gem.id]));
		if (!best || afterDeficit < best.deficit || (afterDeficit === best.deficit && e.ep > best.ep)) {
			best = { gem: e.gem, ep: e.ep, deficit: afterDeficit };
		}
	}

	return best?.gem;
}

function layoutScore(itemId: number, sockets: readonly number[], gemIds: readonly number[], epWeights: EpWeightRecord): number {
	let score = 0;
	for (const id of gemIds) {
		const gem = getGem(id);
		if (gem) score += epScore(gem.stats, epWeights);
	}

	if (socketBonusActive(sockets, gemIds)) {
		const bonus = getItem(itemId)?.socketBonus;
		if (bonus) score += epScore(bonus, epWeights);
	}

	return score;
}
