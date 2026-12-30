import { describe, expect, it, vi } from 'vitest';

import {
	BASELINE_HIT_PERCENT,
	CHEST,
	holdsGem,
	INSCRIBED,
	metaOf,
	RAGESTEEL_BREASTPLATE,
	RAGESTEEL_SHOULDERS,
	RIGID,
	SHOULDER,
} from '../testing/meta_repair_inputs';
import {
	BURNING_RAGE,
	gearKey,
	incrementScenario,
	JUSTICAR,
	realId,
	requestItems,
	runSpec,
	scriptedStats,
	SET_KEPT_OFFSET,
	SET_LESS_OFFSET,
	SIM_FAILED_WORKER_DIED,
	type SpecRun,
	V_BONUS_HIT,
} from '../testing/meta_repair_runs';
import { quiet } from '../testing/quiet';
import { candidateSwapPreRepair, candidateSwapWithRepairs } from './engine/gear-swap';
import type { PlayerStatsObservation, RaidSimRequest } from './engine/seams/sim-runner';
import type { SetScreenMode } from './engine/set-screen';
import { SIM_ORDER, type SimItemSpec } from './engine/slots';

vi.mock('@sim/proto/database', importOriginal => import('../testing/database_mock').then(m => m.withTestDatabase(importOriginal)));

const repairFault = vi.hoisted(() => ({
	belowRemaining: undefined as number | undefined,
	fired: 0,
}));
vi.mock('./engine/meta-repair', async importOriginal => {
	const real = await importOriginal<typeof import('./engine/meta-repair')>();
	const repairMetaGems: typeof real.repairMetaGems = opts => {
		const below = repairFault.belowRemaining;
		if (below !== undefined && (opts.hitBudget?.remaining ?? 0) < below) {
			repairFault.fired += 1;
			throw new real.MetaRecolorLimitExceededError('meta repair exceeded its recolor limit');
		}
		return real.repairMetaGems(opts);
	};
	return { ...real, repairMetaGems };
});

const BR_POOL = [
	{ itemId: RAGESTEEL_SHOULDERS, slot: 'shoulder' },
	{ itemId: RAGESTEEL_BREASTPLATE, slot: 'chest' },
] as const;

function brDps(req: RaidSimRequest): number {
	const items = requestItems(req);
	let dps = 2000;
	let counted = 0;
	for (const spec of items) {
		if (!spec.id) continue;
		const id = realId(spec.id);
		if (id === RAGESTEEL_SHOULDERS || id === RAGESTEEL_BREASTPLATE) {
			dps += 5;
			if (spec.id < SET_LESS_OFFSET || spec.id >= SET_KEPT_OFFSET) counted += 1;
		}
	}
	return counted >= 2 ? dps + 30 : dps;
}

const gemMultiset = (items: readonly SimItemSpec[]) => items.flatMap(spec => spec.gems.filter(g => g > 0)).sort((a, b) => a - b);

function multisetMinus(a: readonly number[], b: readonly number[]): number[] {
	const rest = [...b];
	const out: number[] = [];
	for (const x of a) {
		const i = rest.indexOf(x);
		if (i >= 0) rest.splice(i, 1);
		else out.push(x);
	}
	return out;
}

function brVersions(requests: readonly RaidSimRequest[]) {
	const all = requests.map(requestItems);
	const kept = all.filter(
		items => items[SHOULDER]?.id === SET_KEPT_OFFSET + RAGESTEEL_SHOULDERS && items[CHEST]?.id === SET_KEPT_OFFSET + RAGESTEEL_BREASTPLATE,
	);
	const setLess = all.filter(
		items => items[SHOULDER]?.id === SET_LESS_OFFSET + RAGESTEEL_SHOULDERS && items[CHEST]?.id === SET_LESS_OFFSET + RAGESTEEL_BREASTPLATE,
	);
	return { kept, setLess };
}

function brRun(bonusHit: number, extra: Partial<SpecRun> = {}, read?: (req: RaidSimRequest, call: number) => Promise<PlayerStatsObservation>) {
	const stats = scriptedStats({
		baselineGearHit: 52,
		baselineHitPercent: BASELINE_HIT_PERCENT,
		bonusHit: { [BURNING_RAGE]: bonusHit },
	});
	let call = 0;
	return runSpec({
		pool: BR_POOL,
		setScreenMode: 'on',
		dps: brDps,
		controller: new AbortController(),
		computeStats: req => {
			call += 1;
			return read ? read(req, call) : Promise.resolve(stats(req));
		},
		...extra,
	});
}

function expectOwnLayouts(requests: readonly RaidSimRequest[]) {
	const { kept, setLess } = brVersions(requests);
	expect(kept.length).toBeGreaterThan(0);
	expect(setLess.length).toBeGreaterThan(0);
	for (const k of kept) expect(holdsGem(k, RIGID)).toBe(false);
	for (const s of setLess) {
		expect(gemMultiset(s).filter(g => g === RIGID)).toHaveLength(1);
	}
	expect(multisetMinus(gemMultiset(setLess[0]!), gemMultiset(kept[0]!))).toEqual([RIGID]);
	expect(multisetMinus(gemMultiset(kept[0]!), gemMultiset(setLess[0]!))).toEqual([INSCRIBED]);
}

describe('set versions get their own repair', () => {
	it('the set-kept version drops the dead Rigid; the set-less version keeps one', async () => {
		const run = await brRun(20);
		expectOwnLayouts(run.requests);
	});

	it('a set bonus with no hit leaves both versions one layout', async () => {
		const run = await brRun(0);
		const { kept, setLess } = brVersions(run.requests);
		expect(kept.length).toBeGreaterThan(0);
		expect(setLess.length).toBeGreaterThan(0);
		for (const k of kept) {
			for (const s of setLess) {
				expect(k.map(spec => spec.gems)).toEqual(s.map(spec => spec.gems));
			}
		}
	});

	it('one stats read per distinct request', async () => {
		const run = await brRun(20);
		const keys = run.statsRequests.map(gearKey);
		expect(new Set(keys).size).toBe(keys.length);
	});

	it.each<SetScreenMode>(['on', 'off'])("a failed set-version read fails the run with the sim's error (set screen %s)", async setScreenMode => {
		const stats = scriptedStats({
			baselineGearHit: 52,
			baselineHitPercent: BASELINE_HIT_PERCENT,
			bonusHit: { [BURNING_RAGE]: 20 },
		});
		const isAddedPiecesRequest = (req: RaidSimRequest) => {
			const ids = requestItems(req).map(spec => realId(spec.id ?? 0));
			return ids.includes(RAGESTEEL_SHOULDERS) && ids.includes(RAGESTEEL_BREASTPLATE);
		};
		let versionReads = 0;
		await expect(
			brRun(20, { setScreenMode }, req => {
				if (!isAddedPiecesRequest(req)) return Promise.resolve(stats(req));
				versionReads += 1;
				return Promise.reject(new Error('worker died'));
			}),
		).rejects.toMatchObject(SIM_FAILED_WORKER_DIED);
		expect(versionReads).toBe(1);
	});

	it.each<SetScreenMode>(['off', 'on'])(
		'a gem repair that fails on a set version skips that set bonus, as on its own build (set screen %s)',
		async setScreenMode => {
			repairFault.belowRemaining = -500;
			let run;
			try {
				run = await quiet(() => brRun(1000, { setScreenMode }));
			} finally {
				repairFault.belowRemaining = undefined;
			}
			expect(run.ranking.complete).toBe(true);
			expect(run.ranking.substitutions).toContainEqual({
				field: 'Burning Rage 2-piece set bonus',
				detail:
					'The Burning Rage 2-piece set bonus was not measured, because no ' +
					'gem swap could turn your meta gem on.\nmeta repair exceeded its recolor limit',
			});
			expect(run.ranking.substitutions.map(s => s.detail).join('\n')).not.toContain('the sims that measure it failed');
		},
	);

	it.each<SetScreenMode>(['off', 'on'])(
		'a gem repair that fails on a set version gives no line with an error and none that says a request was not built (set screen %s)',
		async setScreenMode => {
			repairFault.belowRemaining = -500;
			repairFault.fired = 0;
			let run;
			try {
				run = await quiet(() => brRun(1000, { setScreenMode }));
			} finally {
				repairFault.belowRemaining = undefined;
			}
			expect(repairFault.fired).toBeGreaterThan(0);
			expect(run.ranking.complete).toBe(true);
			const lines = run.ranking.substitutions;
			expect(lines.filter(s => s.error !== undefined)).toEqual([]);
			expect(lines.filter(s => /could not be built/.test(s.detail))).toEqual([]);
		},
	);

	it('a Stop during a set-phase sim stops the version reads, with no warning', async () => {
		const controller = new AbortController();
		let readsAfterAbort = 0;
		const stats = scriptedStats({
			baselineGearHit: 52,
			baselineHitPercent: BASELINE_HIT_PERCENT,
			bonusHit: { [BURNING_RAGE]: 20 },
		});
		const run = await quiet(async warn => {
			const result = await brRun(
				20,
				{
					controller,
					onRun: req => {
						const holdsCopy = requestItems(req).some(s => (s.id ?? 0) >= SET_LESS_OFFSET);
						if (holdsCopy && !controller.signal.aborted) controller.abort();
					},
				},
				req => {
					if (controller.signal.aborted) readsAfterAbort += 1;
					return Promise.resolve(stats(req));
				},
			);
			const versionWarnings = warn.mock.calls.filter(args => String(args[0]).startsWith('[upgrades] meta repair: set version'));
			expect(versionWarnings).toHaveLength(0);
			return result;
		});
		expect(controller.signal.aborted).toBe(true);
		expect(readsAfterAbort).toBe(0);
		expect(run.ranking.complete).toBe(false);
	});

	it('the increment after a rebuilt increment keeps its break split', async () => {
		const s = await incrementScenario('gauntlets-in-pool');
		const hands = SIM_ORDER.indexOf('hands');
		const legs = SIM_ORDER.indexOf('legs');
		const afterRow = candidateSwapWithRepairs(s.worn, hands, JUSTICAR.hands, s.gems).equipment;
		const pre = candidateSwapPreRepair(afterRow, legs, JUSTICAR.legs, s.gems);
		expect(metaOf(pre.socketed).status.kind).toBe('inactive');
		const defaultFirstIncrement = candidateSwapWithRepairs(afterRow, legs, JUSTICAR.legs, s.gems).equipment;
		const firstIncrementRequests = s.run.requests
			.map(requestItems)
			.filter(
				items =>
					items[hands]?.id === JUSTICAR.hands &&
					items[legs]?.id === JUSTICAR.legs &&
					items[SHOULDER]?.id === RAGESTEEL_SHOULDERS &&
					items[CHEST]?.id === RAGESTEEL_BREASTPLATE,
			);
		expect(firstIncrementRequests.length).toBeGreaterThan(0);
		for (const items of firstIncrementRequests) {
			expect(items.map(spec => spec.gems)).not.toEqual(defaultFirstIncrement.map(spec => spec.gems));
		}
		const row = s.run.ranking.items.find(r => r.itemId === JUSTICAR.hands)!;
		const four = row.setContext?.futureBonuses?.find(f => f.threshold === 4);
		expect(four?.bonusGearDps).toBeDefined();
		expect(four?.bonusOffDps).toBeDefined();
		const keys = s.run.statsRequests.map(gearKey);
		expect(new Set(keys).size).toBe(keys.length);
	});

	it("a first increment whose gear before has set hit the run's budget missed is skipped, not mismeasured", async () => {
		const s = await incrementScenario('gauntlets-worn');
		const legs = SIM_ORDER.indexOf('legs');
		const hands = SIM_ORDER.indexOf('hands');
		const pre = candidateSwapPreRepair(s.worn, legs, JUSTICAR.legs, s.gems);
		expect(metaOf(pre.socketed).status.kind).toBe('inactive');
		const hitBudget = s.gems.repairHitBudget!;
		const rebuilt = candidateSwapWithRepairs(s.worn, legs, JUSTICAR.legs, {
			...s.gems,
			repairHitBudget: {
				...hitBudget,
				baselineRemaining: hitBudget.baselineRemaining - V_BONUS_HIT,
			},
		}).equipment;
		const single = candidateSwapWithRepairs(s.worn, legs, JUSTICAR.legs, s.gems).equipment;
		expect(rebuilt.map(x => x.gems)).not.toEqual(single.map(x => x.gems));
		const bonusOff = s.run.requests
			.map(requestItems)
			.filter(
				items =>
					items[legs]?.id === JUSTICAR.legs &&
					items[hands]?.id === JUSTICAR.hands &&
					items[SHOULDER]?.id === SET_LESS_OFFSET + RAGESTEEL_SHOULDERS &&
					items[CHEST]?.id === SET_LESS_OFFSET + RAGESTEEL_BREASTPLATE,
			);
		expect(bonusOff).toEqual([]);
		const row = s.run.ranking.items.find(r => r.itemId === JUSTICAR.legs)!;
		const four = row.setContext?.futureBonuses?.find(f => f.threshold === 4);
		expect(four?.bonusGearDps).toBeDefined();
		expect(four?.bonusOffDps).toBeUndefined();
	});
});
