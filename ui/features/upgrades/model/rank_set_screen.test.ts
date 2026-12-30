import { describe, expect, it, vi } from 'vitest';

import {
	bonusOf,
	CHEST_SLOT,
	COPY_OFFSET,
	CRYPTSTALKER,
	CRYSTALFORGE,
	FLOOR,
	JUSTICAR,
	LEGS_SLOT,
	MALORNE,
	PURSUIT,
	runScenario,
	type Scenario,
	type ScenarioRanking,
	type ScenarioRun,
	SCREEN_RUN_SCENARIO,
	screenFailedLine,
	SET_BONUSES,
	SET_KEPT_OFFSET,
	setPool,
	setSkipLines,
	SHOULDER_SLOT,
	SIM_VERSION,
	thRow,
	THUNDERHEART,
	THUNDERHEART_2PC_BONUS,
	THUNDERHEART_4PC_BONUS,
	THUNDERHEART_PIECE_VALUE,
	withValues,
	wornGear,
} from '../testing/set_bonus_scenario';
import { simCacheKey } from './engine/seams/sim-runner';
import { MemoryStore } from './engine/seams/store';
import { rankableSetPotential, setCreditUnmeasured } from './engine/set-potential';
import { type SetScreen } from './engine/set-screen';

vi.mock('@sim/proto/database', importOriginal => import('../testing/database_mock').then(m => m.withTestDatabase(importOriginal)));

async function screenFreeParts(ranking: ScenarioRanking) {
	return {
		setBonuses: ranking.setBonuses,
		brokenSetValues: ranking.brokenSetValues,
		wornSetLadder: ranking.wornSetLadder,
		crossingChecks: ranking.crossingChecks,
		rows: ranking.items.map(row => ({
			itemId: row.itemId,
			deltaDps: row.deltaDps,
			setContext: row.setContext,
			on: row.deltaDps + rankableSetPotential(row, FLOOR),
		})),
	};
}

const unscreenedCalls = (run: ScenarioRun) => run.calls.map((ids, i) => [ids, run.callOpts[i]!] as const).filter(([, o]) => o.saveAllValues !== true);

const verdictsOf = (screen: SetScreen | undefined) => (screen?.sets ?? []).map(s => [s.setId, s.kept, s.reason]);

const wearsCopyOf = (ids: readonly number[], pieces: readonly number[]) =>
	ids.some(id => pieces.includes(id - COPY_OFFSET) || pieces.includes(id - SET_KEPT_OFFSET));

function droppedRowParts(ranking: ScenarioRanking, itemIds: readonly number[]) {
	return itemIds.map(itemId => {
		const row = thRow(ranking, itemId);
		return {
			itemId,
			deltaDps: row.deltaDps,
			singleBreaks: row.setContext?.singleBreaks,
			crossesThreshold: row.setContext?.crossesThreshold,
			piecesAfterSwap: row.setContext?.piecesAfterSwap,
		};
	});
}

function expectOnModeSims(run: Awaited<ReturnType<typeof runScenario>>, screened: number) {
	const screen = run.ranking.setScreen!;
	expect(screen.mode).toBe('on');
	expect(screen.iterations).toBe(300);
	expect(screen.seed).toBe(11);
	expect(screen.simmed + screen.fromStore).toBe(2 * screened);
	const screenOpts = run.callOpts.filter(o => o.saveAllValues === true);
	expect(screenOpts).toHaveLength(screen.simmed);
	for (const o of screenOpts) {
		expect(o).toEqual({ seed: 11, iterations: 300, saveAllValues: true });
	}
	expect(run.callOpts.some(o => o.iterations === 100 || o.iterations === 1000)).toBe(false);
}

const SIGMA_FAKE = (Math.SQRT2 * 30) / Math.sqrt(300);

const NO_BONUS_SCENARIO: Scenario = {
	...SCREEN_RUN_SCENARIO,
	pool: [...SCREEN_RUN_SCENARIO.pool, ...setPool(JUSTICAR)],
	itemValue: withValues(Object.values(JUSTICAR).map(id => [id, -30] as const)),
	setBonuses: { ...SET_BONUSES, 626: { b2: 0, b4: 0 } },
};

const BAND_SCENARIO: Scenario = {
	worn: wornGear({}),
	pool: [
		{ itemId: THUNDERHEART.shoulder, slot: 'shoulder' },
		{ itemId: THUNDERHEART.chest, slot: 'chest' },
		{ itemId: MALORNE.shoulder, slot: 'shoulder' },
		{ itemId: MALORNE.legs, slot: 'legs' },
		{ itemId: JUSTICAR.shoulder, slot: 'shoulder' },
		{ itemId: JUSTICAR.hands, slot: 'hands' },
		{ itemId: CRYSTALFORGE.chest, slot: 'chest' },
		{ itemId: CRYSTALFORGE.hands, slot: 'hands' },
	],
	itemValue: withValues([
		[THUNDERHEART.shoulder, 50],
		[THUNDERHEART.chest, 50],
		[MALORNE.shoulder, 40],
		[MALORNE.legs, 40],
		[JUSTICAR.shoulder, 40],
		[JUSTICAR.hands, 37],
		[CRYSTALFORGE.chest, 40],
		[CRYSTALFORGE.hands, 36],
	]),
	setBonuses: {
		676: { b2: 50, b4: 0 },
		640: { b2: 20, b4: 0 },
		626: { b2: 20, b4: 0 },
		629: { b2: 20, b4: 0 },
	},
	reportsSetBonuses: true,
};

const BELOW_ZERO_SCENARIO: Scenario = {
	worn: wornGear({ hands: MALORNE.hands }),
	pool: [
		{ itemId: MALORNE.shoulder, slot: 'shoulder' },
		{ itemId: MALORNE.chest, slot: 'chest' },
		{ itemId: MALORNE.legs, slot: 'legs' },
		{ itemId: THUNDERHEART.wrist, slot: 'wrist' },
		{ itemId: THUNDERHEART.waist, slot: 'waist' },
		{ itemId: THUNDERHEART.feet, slot: 'feet' },
		{ itemId: PURSUIT.chest, slot: 'chest' },
		{ itemId: PURSUIT.hands, slot: 'hands' },
	],
	itemValue: withValues([
		[MALORNE.shoulder, -155],
		[MALORNE.chest, -155],
		[MALORNE.legs, -155],
		[THUNDERHEART.wrist, -15],
		[THUNDERHEART.waist, -15],
		[THUNDERHEART.feet, -100],
		[PURSUIT.chest, -12.375],
		[PURSUIT.hands, -12.375],
	]),
	setBonuses: { ...SET_BONUSES, 586: { b2: 20, b4: 0 } },
	reportsSetBonuses: true,
};

describe("the set screen's sims", () => {
	it("only the screen's sims ask for per-iteration values, under their own store key", async () => {
		const off = await runScenario(SCREEN_RUN_SCENARIO);
		const on = await runScenario({ ...SCREEN_RUN_SCENARIO, setScreenMode: 'on' });
		expect(off.callOpts.some(o => 'saveAllValues' in o)).toBe(false);
		expect(on.callOpts.some(o => o.saveAllValues === true)).toBe(true);
		const req = { raid: {} };
		const plainKey = `${JSON.stringify(req)}:${SIM_VERSION}:11:300`;
		expect(simCacheKey(req, SIM_VERSION, { seed: 11, iterations: 300 })).toBe(plainKey);
		expect(
			simCacheKey(req, SIM_VERSION, {
				seed: 11,
				iterations: 300,
				saveAllValues: false,
			}),
		).toBe(plainKey);
		expect(
			simCacheKey(req, SIM_VERSION, {
				seed: 11,
				iterations: 300,
				saveAllValues: true,
			}),
		).toBe(`${plainKey}:all`);
	});
});

describe("the set screen's on mode", () => {
	it('a set with no bonus in reach is dropped and costs only its two screen sims', async () => {
		const off = await runScenario(NO_BONUS_SCENARIO);
		const on = await runScenario({ ...NO_BONUS_SCENARIO, setScreenMode: 'on' });
		const screen = on.ranking.setScreen!;
		expectOnModeSims(on, 2);
		expect(screen.sigma).toBeCloseTo(SIGMA_FAKE, 9);
		expect(screen.sets.map(s => [s.setId, s.worn, s.reach, s.pair.dps, s.pair.pairedSe, s.bestStats, s.measure])).toEqual([
			[626, 0, 4, 0, 0, -100, -100],
			[676, 1, 4, 130, 0, 260, 390],
		]);
		expect(verdictsOf(screen)).toEqual([
			[626, false, 'exact-zero'],
			[676, true, 'top-k'],
		]);
		const justicar = Object.values(JUSTICAR);
		const onCopies = on.calls.map((ids, i) => [ids, on.callOpts[i]!] as const).filter(([ids]) => wearsCopyOf(ids, justicar));
		expect(onCopies.map(([, o]) => o)).toEqual([
			{ seed: 11, iterations: 300, saveAllValues: true },
			{ seed: 11, iterations: 300, saveAllValues: true },
		]);
		expect(off.calls.filter(ids => wearsCopyOf(ids, justicar)).length).toBeGreaterThan(2);
		expect((on.ranking.setBonuses ?? []).filter(b => b.setId === 626)).toEqual([]);
		expect(droppedRowParts(on.ranking, justicar)).toEqual(droppedRowParts(off.ranking, justicar));
		for (const id of justicar) {
			const row = thRow(on.ranking, id);
			expect(row.setContext).toBeDefined();
			expect(row.setContext?.futureBonuses ?? []).toEqual([]);
			expect(row.setContext?.nextThreshold).toBeNull();
			expect(rankableSetPotential(row, FLOOR)).toBe(0);
			expect(setCreditUnmeasured(row.setContext)).toBe(false);
		}
		expect(thRow(on.ranking, JUSTICAR.chest).setContext?.singleBreaks?.map(b => [b.setId, b.threshold])).toEqual([[640, 2]]);
		const thParts = async (ranking: ScenarioRanking) =>
			(await screenFreeParts(ranking)).rows.filter(r => [THUNDERHEART.shoulder, THUNDERHEART.chest, THUNDERHEART.legs].includes(r.itemId as never));
		expect(await thParts(on.ranking)).toEqual(await thParts(off.ranking));
		expect((on.ranking.setBonuses ?? []).filter(b => b.setId === 676)).toEqual((off.ranking.setBonuses ?? []).filter(b => b.setId === 676));
		expect(on.ranking.items.map(r => [r.itemId, r.deltaDps])).toEqual(off.ranking.items.map(r => [r.itemId, r.deltaDps]));
	});

	it('a close third set survives in the band; the fourth does not', async () => {
		const on = await runScenario({ ...BAND_SCENARIO, setScreenMode: 'on' });
		const screen = on.ranking.setScreen!;
		expectOnModeSims(on, 4);
		expect(screen.sigma).toBeCloseTo(2.44949, 6);
		expect(screen.sets.map(s => [s.setId, s.pair.dps, s.measure])).toEqual([
			[626, 20, 97],
			[629, 20, 96],
			[640, 20, 100],
			[676, 50, 150],
		]);
		expect(verdictsOf(screen)).toEqual([
			[626, true, 'band'],
			[629, false, 'outside-band'],
			[640, true, 'top-k'],
			[676, true, 'top-k'],
		]);
		const justicar2 = bonusOf(on.ranking, 626, 2);
		expect(justicar2?.unmeasured).toBeUndefined();
		expect(justicar2?.sameGearDps).toBeCloseTo(20, 9);
		expect((on.ranking.setBonuses ?? []).filter(b => b.setId === 629).map(b => [b.threshold, b.unmeasured])).toEqual([]);
	});

	it('a set whose best case loses to current gear is dropped, even below K', async () => {
		const off = await runScenario(BELOW_ZERO_SCENARIO);
		const on = await runScenario({ ...BELOW_ZERO_SCENARIO, setScreenMode: 'on' });
		const screen = on.ranking.setScreen!;
		expectOnModeSims(on, 3);
		expect(screen.sets.map(s => [s.setId, s.worn, s.reach, s.pair.dps, s.measure])).toEqual([
			[586, 0, 2, 20, -4.75],
			[640, 1, 4, 110, -45],
			[676, 0, 2, 50, 20],
		]);
		expect(verdictsOf(screen)).toEqual([
			[586, true, 'top-k'],
			[640, false, 'below-zero'],
			[676, true, 'top-k'],
		]);
		expect((on.ranking.crossingChecks ?? []).filter(g => g.setId === 640).map(g => [g.count, g.cleared])).toEqual([[2, true]]);
		expect(on.ranking.crossingChecks).toEqual(off.ranking.crossingChecks);
		const malorne = [MALORNE.shoulder, MALORNE.chest, MALORNE.legs];
		expect(droppedRowParts(on.ranking, malorne)).toEqual(droppedRowParts(off.ranking, malorne));
		for (const id of malorne) {
			const row = thRow(on.ranking, id);
			expect(row.setContext?.crossesThreshold).toBe(true);
			expect(row.setContext?.piecesAfterSwap).toBe(2);
			expect(row.setContext?.futureBonuses ?? []).toEqual([]);
			expect(rankableSetPotential(row, FLOOR)).toBe(0);
			expect(setCreditUnmeasured(row.setContext)).toBe(false);
		}
		expect((on.ranking.setBonuses ?? []).filter(b => b.setId === 640).map(b => [b.threshold, b.unmeasured])).toEqual([]);
	});

	it('a set whose screen readings failed is kept and measured as with the screen off', async () => {
		const off = await runScenario(SCREEN_RUN_SCENARIO);
		const on = await runScenario({
			...SCREEN_RUN_SCENARIO,
			setScreenMode: 'on',
			failWhen: (ids, opts) =>
				opts.saveAllValues === true &&
				opts.iterations === 300 &&
				ids[SHOULDER_SLOT] === SET_KEPT_OFFSET + THUNDERHEART.shoulder &&
				ids[CHEST_SLOT] === SET_KEPT_OFFSET + THUNDERHEART.chest &&
				ids[LEGS_SLOT] === SET_KEPT_OFFSET + THUNDERHEART.legs,
		});
		const set = on.ranking.setScreen!.sets[0]!;
		expect(set.pair).toEqual({});
		expect(set.measure).toBeUndefined();
		expect([set.kept, set.reason]).toEqual([true, 'readings-absent']);
		expect(setSkipLines(on.ranking)).toEqual([screenFailedLine]);
		expect(await screenFreeParts(on.ranking)).toEqual(await screenFreeParts(off.ranking));
		expect(unscreenedCalls(on)).toEqual(unscreenedCalls(off));
	});

	it('the screen on changes only the gain-side set list', async () => {
		const offA = await runScenario(NO_BONUS_SCENARIO);
		const onA = await runScenario({ ...NO_BONUS_SCENARIO, setScreenMode: 'on' });
		expect(offA.ranking.wornSetLadder?.length).toBeGreaterThan(0);
		expect(offA.ranking.crossingChecks?.length).toBeGreaterThan(0);
		expect(onA.ranking.wornSetLadder).toEqual(offA.ranking.wornSetLadder);
		expect(onA.ranking.brokenSetValues).toEqual(offA.ranking.brokenSetValues);
		expect(onA.ranking.crossingChecks).toEqual(offA.ranking.crossingChecks);
		const justicar = Object.values(JUSTICAR);
		const offRest = offA.calls.map((ids, i) => [ids, offA.callOpts[i]!] as const).filter(([ids]) => !wearsCopyOf(ids, justicar));
		expect(unscreenedCalls(onA)).toEqual(offRest);
		expectOnModeSims(onA, 2);

		const offB = await runScenario(SCREEN_RUN_SCENARIO);
		const onB = await runScenario({ ...SCREEN_RUN_SCENARIO, setScreenMode: 'on' });
		expect(verdictsOf(onB.ranking.setScreen)).toEqual([[676, true, 'top-k']]);
		expect(await screenFreeParts(onB.ranking)).toEqual(await screenFreeParts(offB.ranking));
		expect(unscreenedCalls(onB)).toEqual(unscreenedCalls(offB));
		expectOnModeSims(onB, 1);
	});

	const singleOf = (ranking: ScenarioRanking, itemId: number) => {
		const row = thRow(ranking, itemId);
		return row.setContext?.singleDeltaDps ?? row.deltaDps;
	};

	it('at worn 1 the screen counts the 2pc once, not once per added piece plus the pair', async () => {
		const pieces = [THUNDERHEART.shoulder, THUNDERHEART.chest, THUNDERHEART.legs];
		const { ranking } = await runScenario({
			worn: wornGear({ hands: THUNDERHEART.hands }),
			pool: setPool({
				shoulder: THUNDERHEART.shoulder,
				chest: THUNDERHEART.chest,
				legs: THUNDERHEART.legs,
			}),
			reportsSetBonuses: true,
			setScreenMode: 'on',
		});
		for (const id of pieces) {
			expect(singleOf(ranking, id)).toBeCloseTo(THUNDERHEART_PIECE_VALUE + THUNDERHEART_2PC_BONUS, 9);
		}
		const set = ranking.setScreen!.sets.find(s => s.setId === 676)!;
		expect([set.worn, set.reach]).toEqual([1, 4]);
		expect(set.pair.dps).toBeCloseTo(THUNDERHEART_2PC_BONUS + THUNDERHEART_4PC_BONUS, 9);
		const twoPcTimesInEstimate = (set.bestStats! - 3 * THUNDERHEART_PIECE_VALUE) / THUNDERHEART_2PC_BONUS;
		expect(twoPcTimesInEstimate).toBeCloseTo(0, 9);
		const twoPcTimesInMeasure = (set.measure! - 3 * THUNDERHEART_PIECE_VALUE - THUNDERHEART_4PC_BONUS) / THUNDERHEART_2PC_BONUS;
		expect(twoPcTimesInMeasure).toBeCloseTo(1, 9);
		expect(set.measure).toBeCloseTo(3 * THUNDERHEART_PIECE_VALUE + THUNDERHEART_2PC_BONUS + THUNDERHEART_4PC_BONUS, 9);
	});

	it('at worn 3 of a set with a 6pc, the screen counts the 4pc once', async () => {
		const B4 = 20;
		const B6 = 30;
		const pieces = [CRYPTSTALKER.wrist, CRYPTSTALKER.hands, CRYPTSTALKER.waist];
		const { ranking } = await runScenario({
			worn: wornGear({
				head: CRYPTSTALKER.head,
				shoulder: CRYPTSTALKER.shoulder,
				chest: CRYPTSTALKER.chest,
			}),
			pool: setPool({
				wrist: CRYPTSTALKER.wrist,
				hands: CRYPTSTALKER.hands,
				waist: CRYPTSTALKER.waist,
			}),
			itemValue: withValues(Object.values(CRYPTSTALKER).map(id => [id, 100] as const)),
			setBonuses: {
				...SET_BONUSES,
				530: { b2: 10, b4: B4, b6: B6, b8: 40 },
			},
			reportsSetBonuses: true,
			setScreenMode: 'on',
		});
		for (const id of pieces) {
			expect(singleOf(ranking, id)).toBeCloseTo(100 + B4, 9);
		}
		const set = ranking.setScreen!.sets.find(s => s.setId === 530)!;
		expect([set.worn, set.reach]).toEqual([3, 6]);
		expect(set.pair.dps).toBeCloseTo(B4 + B6, 9);
		const fourPcTimesInEstimate = (set.bestStats! - 3 * 100) / B4;
		expect(fourPcTimesInEstimate).toBeCloseTo(0, 9);
		const fourPcTimesInMeasure = (set.measure! - 3 * 100 - B6) / B4;
		expect(fourPcTimesInMeasure).toBeCloseTo(1, 9);
	});

	it('when the crossing check at worn + 1 has no value, the screen keeps the set unread', async () => {
		const th: readonly number[] = Object.values(THUNDERHEART);
		const { ranking } = await runScenario({
			worn: wornGear({ hands: THUNDERHEART.hands }),
			pool: setPool({
				shoulder: THUNDERHEART.shoulder,
				chest: THUNDERHEART.chest,
				legs: THUNDERHEART.legs,
			}),
			reportsSetBonuses: true,
			setScreenMode: 'on',
			failWhen: (ids, opts) =>
				opts.saveAllValues !== true && ids.filter(id => th.includes(id)).length === 1 && ids.filter(id => th.includes(id - COPY_OFFSET)).length === 1,
		});
		const crossing = ranking.crossingChecks?.filter(c => c.setId === 676);
		expect(crossing?.map(c => [c.count, c.dps])).toEqual([[2, undefined]]);
		const set = ranking.setScreen!.sets.find(s => s.setId === 676)!;
		expect(set.bestStats).toBeUndefined();
		expect([set.kept, set.reason]).toEqual([true, 'readings-absent']);
	});

	it('"on" after a run with the screen unset, on the same store, runs the screen', async () => {
		const store = new MemoryStore();
		const unset = await runScenario({ ...SCREEN_RUN_SCENARIO, store });
		expect(unset.ranking.setScreen).toBeUndefined();
		const on = await runScenario({
			...SCREEN_RUN_SCENARIO,
			store,
			setScreenMode: 'on',
		});
		expect(on.ranking.setScreen?.mode).toBe('on');
		expect(on.runCount).toBe(2);
	});
});
