import { expect } from 'vitest';

import { type GemContext, gemContext } from '../model/engine/candidate-gems';
import { capProfileFor, hitCapBudgetFrom } from '../model/engine/cap-profile';
import { gearHitRating } from '../model/engine/caps';
import { candidateSwapPreRepair } from '../model/engine/gear-swap';
import { gemsForPhase } from '../model/engine/gems';
import { getItem } from '../model/engine/items';
import type { ItemSlot } from '../model/engine/pool';
import { rankUpgrades } from '../model/engine/rank';
import type { PlayerStatsObservation, RaidSimRequest, SimRunner, SpellDamageBySchool } from '../model/engine/seams/sim-runner';
import { MemoryStore } from '../model/engine/seams/store';
import type { SetScreenMode } from '../model/engine/set-screen';
import { SIM_ORDER, type SimItemSpec } from '../model/engine/slots';
import { Stat } from '../model/engine/stats';
import type { SpecId } from '../model/engine/types';
import { statsOnlyItemEp } from './engine_fakes';
import {
	BASELINE_HIT_PERCENT,
	BOLD,
	budgetRequest,
	changesBetween,
	CHEST,
	HANDS,
	HEAD,
	HEARTSHATTER_BREASTPLATE,
	MAIL_OF_FEVERED_PURSUIT,
	metaOf,
	pairsOf,
	pseudoStatsWithHit,
	RAGESTEEL_BREASTPLATE,
	RAGESTEEL_SHOULDERS,
	retP3Worn,
	retWeights,
	SCHOOL,
	SHOULDER,
	socketedOf,
	SOVEREIGN_NIGHTSEYE,
} from './meta_repair_inputs';
import { RecordedGearSource } from './recorded_gear_source';
import retP2Skeleton from './ret_p2.skeleton.json';
import { specWeightRecord } from './spec_ep_weights';

export const retSkeleton = (): RaidSimRequest => structuredClone(retP2Skeleton) as RaidSimRequest;

export function skeletonAtLevel(level: number, skeleton: RaidSimRequest = retSkeleton()): RaidSimRequest {
	for (const t of (skeleton as { encounter: { targets: Array<{ level: number }> } }).encounter.targets) t.level = level;
	return skeleton;
}

export function skeletonWithTalents(talentsString: string): RaidSimRequest {
	const skeleton = retSkeleton() as { raid: { parties: Array<{ players: Array<{ talentsString: string }> }> } };
	skeleton.raid.parties[0]!.players[0]!.talentsString = talentsString;
	return skeleton as unknown as RaidSimRequest;
}

const RET_CHAR = { name: 'repaircase' };
const SIM_VERSION = 'v0.0.535';

export function requestItems(req: RaidSimRequest): SimItemSpec[] {
	const raid = req.raid as {
		parties?: Array<{ players?: Array<{ equipment?: { items?: unknown[] } }> }>;
	};
	return (raid.parties?.[0]?.players?.[0]?.equipment?.items ?? []).map(raw => {
		const it = raw as { id?: number; enchant?: number; gems?: number[] };
		return {
			...(it.id ? { id: it.id } : {}),
			...(it.enchant ? { enchant: it.enchant } : {}),
			gems: [...(it.gems ?? [])],
		};
	});
}

export const gearKey = (req: RaidSimRequest) => JSON.stringify(requestItems(req).map(s => [s.id ?? 0, s.enchant ?? 0, s.gems]));

export type SpecRun = {
	worn?: SimItemSpec[];
	pool: ReadonlyArray<{ itemId: number; slot: ItemSlot; name?: string }>;
	computeStats?: (req: RaidSimRequest) => Promise<PlayerStatsObservation>;
	dps?: (req: RaidSimRequest) => number;
	store?: MemoryStore;
	setScreenMode?: SetScreenMode;
	controller?: AbortController;
	skeleton?: RaidSimRequest;
	onRun?: (req: RaidSimRequest) => void;
	spec?: SpecId;
	castDamage?: SpellDamageBySchool | null;
	epWeights?: Readonly<Record<string, number>>;
	simDatabaseFor?: (equipment: readonly SimItemSpec[]) => Readonly<Record<string, unknown>> | undefined;
};

export async function runSpec(o: SpecRun) {
	const spec = o.spec ?? 'ret';
	const worn = o.worn ?? retP3Worn();
	const playerGear = {
		items: worn.map((item, i) => ({
			id: item.id ?? 0,
			slot: SIM_ORDER[i]!,
			...(item.randomSuffix ? { randomSuffix: item.randomSuffix } : {}),
			...(item.enchant ? { enchant: item.enchant } : {}),
			gems: [...item.gems],
		})),
	};
	const gear = new RecordedGearSource({ gear: new Map([[spec, playerGear]]) });
	const pool = o.pool.map(p => ({
		itemId: p.itemId,
		name: p.name ?? `item ${p.itemId}`,
		slot: p.slot,
		phase: 1,
		source: { kind: 'badge' as const, cost: 1 },
	}));

	const requests: RaidSimRequest[] = [];
	const statsRequests: RaidSimRequest[] = [];
	const read = o.computeStats;
	const sim = {
		version: () => Promise.resolve(SIM_VERSION),
		run: (req: RaidSimRequest, opts: { iterations: number; saveAllValues?: boolean }) => {
			requests.push(structuredClone(req));
			o.onRun?.(req);
			const dps = o.dps ? o.dps(req) : 2000;
			const castDamage = o.castDamage === undefined ? { [SCHOOL.shadow]: 1 } : o.castDamage;
			return Promise.resolve({
				dps,
				stdev: 30,
				iterationsDone: opts.iterations,
				simVersion: SIM_VERSION,
				...(castDamage === null ? {} : { spellDamageBySchool: castDamage }),
				...(opts.saveAllValues === true ? { allValues: new Array<number>(opts.iterations).fill(dps) } : {}),
			});
		},
		...(read
			? {
					computeStats: (req: RaidSimRequest) => {
						statsRequests.push(structuredClone(req));
						return read(req);
					},
				}
			: {}),
	} as SimRunner;

	const weights = o.epWeights ?? retWeights;
	const ranking = await rankUpgrades(
		{
			character: RET_CHAR,
			spec,
			maxPhase: 3,
			iterations: 1000,
			seeds: [11],
			candidateCap: 100,
		},
		{
			gear,
			sim,
			store: o.store ?? new MemoryStore(),
			clock: () => new Date('2026-10-03T12:00:00.000Z'),
			raidSimSkeleton: o.skeleton ?? retSkeleton(),
			epWeights: weights,
			itemEp: statsOnlyItemEp(weights),
			pool,
			...(o.setScreenMode ? { setScreenMode: o.setScreenMode } : {}),
			...(o.controller ? { signal: o.controller.signal } : {}),
			...(o.simDatabaseFor ? { simDatabaseFor: o.simDatabaseFor } : {}),
		},
	);
	return { ranking, requests, statsRequests, worn };
}

export const SET_LESS_OFFSET = 1_000_000;
export const SET_KEPT_OFFSET = 2_000_000;
const RATING_PER_HIT_PERCENT = 15.769233;
export const SPELL_HIT_RATING_PER_PERCENT = 12.615385;

export const realId = (id: number) => id % SET_LESS_OFFSET;

export function scriptedStats(o: {
	baselineGearHit: number;
	baselineHitPercent: number;
	bonusHit: Readonly<Record<number, number>>;
	hit?: { stat: Stat; slot: number; ratingPerPercent: number };
	schoolBonus?: Readonly<Record<number, number>>;
}) {
	const hit = o.hit ?? { stat: Stat.StatMeleeHitRating, slot: 12, ratingPerPercent: RATING_PER_HIT_PERCENT };
	return (req: RaidSimRequest): PlayerStatsObservation => {
		const items = requestItems(req);
		const mapped = items.map(spec => (spec.id ? { ...spec, id: realId(spec.id) } : spec));
		const counts = new Map<number, number>();
		for (const spec of items) {
			if (!spec.id) continue;
			if (spec.id >= SET_LESS_OFFSET && spec.id < SET_KEPT_OFFSET) continue;
			const setId = getItem(realId(spec.id))?.setId;
			if (setId) counts.set(setId, (counts.get(setId) ?? 0) + 1);
		}
		let bonus = 0;
		for (const [setId, n] of counts) {
			if (n >= 2) bonus += o.bonusHit[setId] ?? 0;
		}
		const rating = gearHitRating(mapped, hit.stat) + bonus;
		const percent = (rating - o.baselineGearHit) / hit.ratingPerPercent + o.baselineHitPercent;
		const pseudoStats = pseudoStatsWithHit(percent, hit.slot);
		if (hit.slot === 13) {
			for (let slot = 6; slot <= 11; slot++) {
				pseudoStats[slot] = percent + (o.schoolBonus?.[slot] ?? 0);
			}
		}
		return { stats: [], pseudoStats };
	};
}

export function baselineReadOnce(): (req: RaidSimRequest) => Promise<PlayerStatsObservation> {
	let calls = 0;
	return () => {
		calls += 1;
		if (calls > 1) {
			return Promise.reject(new Error('computeStats called twice in one run'));
		}
		return Promise.resolve({ stats: [], pseudoStats: pseudoStatsWithHit(BASELINE_HIT_PERCENT) });
	};
}

export function gearHitReads(): (req: RaidSimRequest) => Promise<PlayerStatsObservation> {
	const stats = scriptedStats({ baselineGearHit: 52, baselineHitPercent: BASELINE_HIT_PERCENT, bonusHit: {} });
	return req => Promise.resolve(stats(req));
}

export function casterRead(shared: number, schoolBonus: Readonly<Record<number, number>> = {}): () => Promise<PlayerStatsObservation> {
	const pseudoStats = pseudoStatsWithHit(shared, 13);
	for (let slot = 6; slot <= 11; slot++) {
		pseudoStats[slot] = shared + (schoolBonus[slot] ?? 0);
	}
	return () => Promise.resolve({ stats: [], pseudoStats: [...pseudoStats] });
}

export function chestRequestChanges(requests: readonly RaidSimRequest[], baseline: readonly SimItemSpec[], chestId: number): string[][] {
	return requests
		.map(requestItems)
		.filter(items => items[CHEST]?.id === chestId)
		.map(items => pairsOf(changesBetween(baseline, items, CHEST)));
}

export const S_POOL = [
	{ itemId: HEARTSHATTER_BREASTPLATE, slot: 'chest' },
	{ itemId: MAIL_OF_FEVERED_PURSUIT, slot: 'chest' },
] as const;

export const isHitCapNote = (s: { field: string }) => s.field === 'Meta gem swaps and the hit cap';

export const SIM_FAILED_WORKER_DIED = {
	name: 'RankError',
	kind: 'sim-failed',
	message: 'worker died',
};

export function wornWithMetaOff(): SimItemSpec[] {
	const worn = retP3Worn();
	const chest = worn[CHEST]!;
	chest.gems = chest.gems.map(g => (g === 30584 ? BOLD : g));
	expect(chest.gems).toEqual([BOLD, BOLD, 28363]);
	expect(metaOf(socketedOf(worn)).status.kind).toBe('inactive');
	return worn;
}

export const BURNING_RAGE = 566;

export const JUSTICAR = {
	shoulder: 29075,
	chest: 29071,
	hands: 29072,
	legs: 29074,
} as const;
const CRYSTALFORGE_GREAVES = 30132;
const ENSCRIBED_FIRE_OPAL = 30584;
const INSCRIBED_ORNATE_TOPAZ = 28363;
const JUSTICAR_SET = 626;

export const V_BONUS_HIT = 40;

function incrementScenarioDps() {
	const value = new Map<number, number>([
		[JUSTICAR.shoulder, 8],
		[JUSTICAR.chest, 12],
		[JUSTICAR.hands, 6],
		[JUSTICAR.legs, -12],
	]);
	const bonuses: Record<number, Record<number, number>> = {
		[JUSTICAR_SET]: { 2: 50, 4: 80 },
		[BURNING_RAGE]: { 2: 90 },
	};
	return (req: RaidSimRequest): number => {
		let dps = 2000;
		const counts = new Map<number, number>();
		for (const spec of requestItems(req)) {
			if (!spec.id) continue;
			dps += value.get(realId(spec.id)) ?? 0;
			if (spec.id >= SET_LESS_OFFSET && spec.id < SET_KEPT_OFFSET) continue;
			const setId = getItem(realId(spec.id))?.setId;
			if (setId) counts.set(setId, (counts.get(setId) ?? 0) + 1);
		}
		for (const [setId, n] of counts) {
			for (const [at, bonus] of Object.entries(bonuses[setId] ?? {})) {
				if (n >= Number(at)) dps += bonus;
			}
		}
		return dps;
	};
}

export async function incrementScenario(kind: 'gauntlets-in-pool' | 'gauntlets-worn') {
	const worn = retP3Worn();
	worn[SHOULDER] = { id: RAGESTEEL_SHOULDERS, gems: [ENSCRIBED_FIRE_OPAL, BOLD] };
	worn[CHEST] = { id: RAGESTEEL_BREASTPLATE, gems: [] };
	worn[SIM_ORDER.indexOf('legs')] = { id: CRYSTALFORGE_GREAVES, gems: [INSCRIBED_ORNATE_TOPAZ] };
	if (kind === 'gauntlets-worn') worn[HANDS] = { id: JUSTICAR.hands, gems: [] };
	expect(metaOf(socketedOf(worn)).status.kind).toBe('active');

	const baselineGearHit = gearHitRating(worn, Stat.StatMeleeHitRating);
	const baselineHitPercent = 4;
	const stats = scriptedStats({
		baselineGearHit,
		baselineHitPercent,
		bonusHit: { [JUSTICAR_SET]: V_BONUS_HIT },
	});
	const budget = hitCapBudgetFrom(capProfileFor('ret'), budgetRequest('TristateEffectImproved'), pseudoStatsWithHit(baselineHitPercent))!;
	const gems: GemContext = {
		...gemContext(gemsForPhase(3), retWeights, 'ret'),
		repairHitBudget: {
			stat: Stat.StatMeleeHitRating,
			baselineRemaining: budget.remaining,
			baselineGearHit,
		},
	};
	const pool: Array<{ itemId: number; slot: ItemSlot }> = [
		{ itemId: JUSTICAR.shoulder, slot: 'shoulder' },
		{ itemId: JUSTICAR.chest, slot: 'chest' },
		...(kind === 'gauntlets-in-pool' ? [{ itemId: JUSTICAR.hands, slot: 'hands' as const }] : []),
		{ itemId: JUSTICAR.legs, slot: 'legs' },
	];
	const run = await runSpec({
		worn,
		pool,
		dps: incrementScenarioDps(),
		controller: new AbortController(),
		computeStats: req => Promise.resolve(stats(req)),
	});
	return { worn, gems, run };
}

export const MANA_ETCHED = { set: 658, crown: 28193, gloves: 27465 } as const;
export const MANA_ETCHED_HIT = 35;
const RET_HANDS = 29947;
export const GREAT_DAWNSTONE = 31861;
const RUNED = 24030;

export async function warlockRun(o: {
	bonusHit: number;
	localBudget: number;
	spec?: SpecId;
	schoolBonus?: Readonly<Record<number, number>>;
	castDamage?: SpellDamageBySchool;
	weightsOf?: SpecId;
}) {
	const spec = o.spec ?? 'warlock';
	const worn = retP3Worn();
	worn[HEAD] = { id: MANA_ETCHED.crown, gems: [RUNED, 32409] };
	worn[HANDS] = { id: MANA_ETCHED.gloves, gems: [RUNED, SOVEREIGN_NIGHTSEYE] };
	expect(metaOf(socketedOf(worn)).status.kind).toBe('active');
	const weights = specWeightRecord(o.weightsOf ?? spec);
	const gems = gemContext(gemsForPhase(3), weights, spec);
	const pre = candidateSwapPreRepair(worn, HANDS, RET_HANDS, gems);
	expect(metaOf(pre.socketed).status.kind).toBe('inactive');
	const wornGearHit = gearHitRating(worn, Stat.StatSpellHitRating);
	const gearChange = gearHitRating(pre.swapped, Stat.StatSpellHitRating) - wornGearHit;
	const baselineHitPercent = 16 - (o.localBudget + gearChange) / SPELL_HIT_RATING_PER_PERCENT;
	const stats = scriptedStats({
		baselineGearHit: wornGearHit + o.bonusHit,
		baselineHitPercent,
		bonusHit: { [MANA_ETCHED.set]: o.bonusHit },
		hit: { stat: Stat.StatSpellHitRating, slot: 13, ratingPerPercent: SPELL_HIT_RATING_PER_PERCENT },
		...(o.schoolBonus ? { schoolBonus: o.schoolBonus } : {}),
	});
	const run = await runSpec({
		worn,
		pool: [{ itemId: RET_HANDS, slot: 'hands' }],
		spec,
		epWeights: weights,
		computeStats: req => Promise.resolve(stats(req)),
		...(o.castDamage ? { castDamage: o.castDamage } : {}),
	});
	const rows = run.requests.map(requestItems).filter(items => items[HANDS]?.id === RET_HANDS);
	expect(rows.length).toBeGreaterThan(0);
	return { run, rows };
}
