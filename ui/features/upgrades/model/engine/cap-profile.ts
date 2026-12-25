import { PseudoStat } from '@generated/proto/common';
import { BOSS_LEVEL, PHYSICAL_HIT_RATING_PER_HIT_PERCENT, SPELL_HIT_RATING_PER_HIT_PERCENT } from '@sim/constants/mechanics';

import type { SpellDamageBySchool } from './seams/sim-runner';
import { Stat } from './stats';
import type { SpecId } from './types';

export type TalentPosition = {
	readonly treeSegment: number;
	readonly talentIndex: number;
	readonly talent: string;
};

export type CapProfile = {
	readonly hitStat: Stat;
	readonly hitCapPercent: number;
	readonly ratingPerPercent: number;
	readonly hasExpertiseCap: boolean;
	readonly repair: RepairPolicy;
};

export type RepairPolicy =
	| {
			readonly kind: 'budget';
			readonly hitPercentPseudoStat: number;
			readonly perSpellHitTalents?: readonly TalentPosition[];
	  }
	| { readonly kind: 'fullWeight' };

export type HitCapBudget = {
	readonly stat: Stat;
	readonly remaining: number;
	readonly groups?: readonly HitCapGroup[];
};

export type HitCapGroup = { readonly offset: number; readonly share: number };

const SCHOOL_HIT_PSEUDO_STAT: Readonly<Record<number, number>> = {
	64: PseudoStat.PseudoStatSchoolHitPercentArcane,
	4: PseudoStat.PseudoStatSchoolHitPercentFire,
	16: PseudoStat.PseudoStatSchoolHitPercentFrost,
	2: PseudoStat.PseudoStatSchoolHitPercentHoly,
	8: PseudoStat.PseudoStatSchoolHitPercentNature,
	32: PseudoStat.PseudoStatSchoolHitPercentShadow,
};
const SPELL_SCHOOL_PHYSICAL = 1;

const MELEE_HIT_BUDGET: RepairPolicy = {
	kind: 'budget',
	hitPercentPseudoStat: PseudoStat.PseudoStatMeleeHitPercent,
};
const SPELL_HIT_BUDGET: RepairPolicy = {
	kind: 'budget',
	hitPercentPseudoStat: PseudoStat.PseudoStatSpellHitPercent,
};
const SHADOW_SPELL_HIT_BUDGET: RepairPolicy = {
	...SPELL_HIT_BUDGET,
	perSpellHitTalents: [{ treeSegment: 0, talentIndex: 15, talent: 'Focused Power' }],
};
const WARLOCK_SPELL_HIT_BUDGET: RepairPolicy = {
	...SPELL_HIT_BUDGET,
	perSpellHitTalents: [{ treeSegment: 0, talentIndex: 0, talent: 'Suppression' }],
};
const FULL_WEIGHT: RepairPolicy = { kind: 'fullWeight' };

export const IMPROVED_FAERIE_FIRE_HIT_PERCENT = 3;

export const PHYSICAL_HIT_CAP_PERCENT = 9;

export const SPELL_HIT_CAP_PERCENT = 16;

function melee(repair: RepairPolicy): CapProfile {
	return {
		hitStat: Stat.StatMeleeHitRating,
		hitCapPercent: PHYSICAL_HIT_CAP_PERCENT,
		ratingPerPercent: PHYSICAL_HIT_RATING_PER_HIT_PERCENT,
		hasExpertiseCap: true,
		repair,
	};
}

function spell(repair: RepairPolicy): CapProfile {
	return {
		hitStat: Stat.StatSpellHitRating,
		hitCapPercent: SPELL_HIT_CAP_PERCENT,
		ratingPerPercent: SPELL_HIT_RATING_PER_HIT_PERCENT,
		hasExpertiseCap: false,
		repair,
	};
}

export const CAP_PROFILE_BY_SPEC: Readonly<Record<SpecId, CapProfile>> = {
	ret: melee(MELEE_HIT_BUDGET),
	feral: melee(MELEE_HIT_BUDGET),
	balance: spell(FULL_WEIGHT),
	hunter: { ...melee(FULL_WEIGHT), hasExpertiseCap: false },
	mage: spell(SPELL_HIT_BUDGET),
	shadow: spell(SHADOW_SPELL_HIT_BUDGET),
	rogue: melee(FULL_WEIGHT),
	ele: spell(FULL_WEIGHT),
	enh: melee(FULL_WEIGHT),
	warlock: spell(WARLOCK_SPELL_HIT_BUDGET),
	warrior: melee(FULL_WEIGHT),
};

export const DEFAULT_CAP_PROFILE: CapProfile = CAP_PROFILE_BY_SPEC.ret;

export function capProfileFor(spec: SpecId | undefined): CapProfile {
	if (spec === undefined) return DEFAULT_CAP_PROFILE;
	return CAP_PROFILE_BY_SPEC[spec];
}

export function hitCapBudgetFrom(
	profile: CapProfile,
	request: unknown,
	pseudoStats: readonly number[],
	spellDamageBySchool?: SpellDamageBySchool,
): HitCapBudget | undefined {
	const { repair } = profile;
	if (repair.kind !== 'budget') return undefined;
	if (!targetsAtCapLevel(request)) return undefined;
	const req = request as { raid?: { debuffs?: { faerieFire?: unknown } } };
	const hitPercent = pseudoStats[repair.hitPercentPseudoStat];
	if (typeof hitPercent !== 'number' || !Number.isFinite(hitPercent)) {
		return undefined;
	}
	const faerieFire = req.raid?.debuffs?.faerieFire;
	const improved = faerieFire === 'TristateEffectImproved' || faerieFire === 2;
	const faerieFireHitPercent = improved && profile.hitStat === Stat.StatMeleeHitRating ? IMPROVED_FAERIE_FIRE_HIT_PERCENT : 0;
	const remaining = (profile.hitCapPercent - faerieFireHitPercent - hitPercent) * profile.ratingPerPercent;
	if (!usesSpellHitBudget(profile)) {
		return { stat: profile.hitStat, remaining };
	}
	if (spellDamageBySchool === undefined) {
		throw new Error('the sim result has no spell damage by school, so spell hit cannot be priced');
	}
	return {
		stat: profile.hitStat,
		remaining,
		groups: spellHitGroups(pseudoStats, hitPercent, spellDamageBySchool, profile.ratingPerPercent),
	};
}

export function targetsAtCapLevel(request: unknown): boolean {
	const targets = (request as { encounter?: { targets?: ReadonlyArray<{ level?: unknown }> } }).encounter?.targets ?? [];
	return targets.length > 0 && targets.every(t => t.level === BOSS_LEVEL);
}

export function usesSpellHitBudget(profile: CapProfile): boolean {
	return profile.repair.kind === 'budget' && profile.repair.hitPercentPseudoStat === PseudoStat.PseudoStatSpellHitPercent;
}

function spellHitGroups(
	pseudoStats: readonly number[],
	sharedPercent: number,
	spellDamageBySchool: SpellDamageBySchool,
	ratingPerPercent: number,
): HitCapGroup[] {
	const damageByOffset = new Map<number, number>();
	let total = 0;
	for (const [key, damage] of Object.entries(spellDamageBySchool)) {
		const school = Number(key);
		if (!(damage > 0) || school === SPELL_SCHOOL_PHYSICAL) continue;
		const hitPercentIndex = SCHOOL_HIT_PSEUDO_STAT[school];
		const schoolPercent = hitPercentIndex === undefined ? sharedPercent : (pseudoStats[hitPercentIndex] ?? sharedPercent);
		const offset = Math.max(0, schoolPercent - sharedPercent) * ratingPerPercent;
		damageByOffset.set(offset, (damageByOffset.get(offset) ?? 0) + damage);
		total += damage;
	}
	return [...damageByOffset].sort(([a], [b]) => a - b).map(([offset, damage]) => ({ offset, share: damage / total }));
}

export function talentPoints(talentsString: string | undefined, entry: TalentPosition | undefined): number {
	if (!entry || talentsString === undefined) return 0;
	const segment = talentsString.split('-')[entry.treeSegment];
	const points = Number(segment?.charAt(entry.talentIndex) || 0);
	return Number.isFinite(points) && points > 0 ? points : 0;
}

export function perSpellHitTalentTaken(profile: CapProfile, talentsString: string | undefined): string | undefined {
	const { repair } = profile;
	if (repair.kind !== 'budget') return undefined;
	return (repair.perSpellHitTalents ?? []).find(position => talentPoints(talentsString, position) > 0)?.talent;
}
