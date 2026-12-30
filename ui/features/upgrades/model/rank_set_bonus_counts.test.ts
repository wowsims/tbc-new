import { describe, expect, it, vi } from 'vitest';

import { bonusOf, MALORNE, runScenario, type Scenario, type ScenarioRanking, setSkipLines, thRow, THUNDERHEART, wornGear } from '../testing/set_bonus_scenario';

vi.mock('@sim/proto/database', importOriginal => import('../testing/database_mock').then(m => m.withTestDatabase(importOriginal)));

const countsOf = (ranking: ScenarioRanking, setId: number) => (ranking.setBonuses ?? []).filter(b => b.setId === setId).map(b => b.threshold);
const crossingCountsOf = (ranking: ScenarioRanking, setId: number) => (ranking.crossingChecks ?? []).filter(g => g.setId === setId).map(g => g.count);
const futureCountsOf = (ranking: ScenarioRanking, setId: number) =>
	ranking.items.filter(r => r.setContext?.setId === setId).flatMap(r => (r.setContext?.futureBonuses ?? []).map(f => f.threshold));

describe('counts a set has no bonus at', () => {
	it('the gain side tries only the counts the sim lists for the set', async () => {
		const scenario: Scenario = {
			worn: wornGear({
				head: THUNDERHEART.head,
				shoulder: THUNDERHEART.shoulder,
			}),
			pool: [
				{ itemId: THUNDERHEART.chest, slot: 'chest' },
				{ itemId: THUNDERHEART.hands, slot: 'hands' },
				{ itemId: THUNDERHEART.legs, slot: 'legs' },
				{ itemId: THUNDERHEART.wrist, slot: 'wrist' },
			],
		};
		const unread = await runScenario(scenario);
		const read = await runScenario({ ...scenario, reportsSetBonuses: true });
		expect(countsOf(unread.ranking, 676)).toEqual([3, 4, 5, 6]);
		expect(crossingCountsOf(unread.ranking, 676)).toEqual([3]);
		expect(countsOf(read.ranking, 676)).toEqual([4]);
		expect(crossingCountsOf(read.ranking, 676)).toEqual([]);
		expect(new Set(futureCountsOf(read.ranking, 676))).toEqual(new Set([4]));
		expect(bonusOf(read.ranking, 676, 4)).toEqual(bonusOf(unread.ranking, 676, 4));
	});

	it('a set with every bonus worn gets no entry, and its rows keep their set detail', async () => {
		const scenario: Scenario = {
			worn: wornGear({
				head: THUNDERHEART.head,
				shoulder: THUNDERHEART.shoulder,
				chest: THUNDERHEART.chest,
				hands: THUNDERHEART.hands,
			}),
			pool: [
				{ itemId: THUNDERHEART.legs, slot: 'legs' },
				{ itemId: THUNDERHEART.wrist, slot: 'wrist' },
				{ itemId: THUNDERHEART.waist, slot: 'waist' },
			],
			reportsSetBonuses: true,
		};
		const { ranking } = await runScenario(scenario);
		expect(countsOf(ranking, 676)).toEqual([]);
		expect(crossingCountsOf(ranking, 676)).toEqual([]);
		for (const id of [THUNDERHEART.legs, THUNDERHEART.wrist, THUNDERHEART.waist]) {
			const row = thRow(ranking, id);
			expect(row.setContext?.setId).toBe(676);
			expect(row.setContext?.piecesWornBefore).toBe(4);
			expect(row.setContext?.futureBonuses ?? []).toEqual([]);
		}
	});

	it('no ranking entry names a count the set lacks, with the set screen on', async () => {
		for (const [worn, counts] of [
			[{ head: THUNDERHEART.head, shoulder: THUNDERHEART.shoulder }, [4]],
			[
				{
					head: THUNDERHEART.head,
					shoulder: THUNDERHEART.shoulder,
					chest: THUNDERHEART.chest,
					hands: THUNDERHEART.hands,
				},
				[],
			],
		] as const) {
			const { ranking } = await runScenario({
				worn: wornGear(worn),
				pool: [
					{ itemId: THUNDERHEART.legs, slot: 'legs' },
					{ itemId: THUNDERHEART.wrist, slot: 'wrist' },
					{ itemId: THUNDERHEART.waist, slot: 'waist' },
					{ itemId: THUNDERHEART.feet, slot: 'feet' },
				],
				setScreenMode: 'on',
				reportsSetBonuses: true,
			});
			expect(countsOf(ranking, 676)).toEqual(counts);
			expect(crossingCountsOf(ranking, 676)).toEqual([]);
			expect(new Set(futureCountsOf(ranking, 676))).toEqual(new Set(counts));
		}
	});

	it("a set whose bonus read fails gets no entry and no count tried, and a line gives the read's error", async () => {
		const scenario: Scenario = {
			worn: wornGear({
				head: THUNDERHEART.head,
				shoulder: THUNDERHEART.shoulder,
			}),
			pool: [
				{ itemId: THUNDERHEART.chest, slot: 'chest' },
				{ itemId: THUNDERHEART.hands, slot: 'hands' },
				{ itemId: THUNDERHEART.legs, slot: 'legs' },
				{ itemId: THUNDERHEART.wrist, slot: 'wrist' },
			],
			reportsSetBonuses: true,
		};
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		try {
			for (const failSetBonusReadWhen of [(ids: readonly number[]) => ids.includes(THUNDERHEART.wrist), () => true]) {
				warn.mockClear();
				const { ranking } = await runScenario({
					...scenario,
					failSetBonusReadWhen,
				});
				expect(countsOf(ranking, 676)).toEqual([]);
				expect(crossingCountsOf(ranking, 676)).toEqual([]);
				expect(futureCountsOf(ranking, 676)).toEqual([]);
				for (const id of [THUNDERHEART.chest, THUNDERHEART.legs]) {
					expect(thRow(ranking, id).setContext?.setId).toBe(676);
				}
				expect(warn.mock.calls.some(([line]) => String(line).includes('set 676'))).toBe(true);
				expect(setSkipLines(ranking)).toContainEqual({
					field: 'Thunderheart Harness set',
					detail: "The Thunderheart Harness set bonuses were not all measured, because the sim could not list the set's bonuses.",
					error: 'the set-bonus read failed on purpose',
				});
			}
		} finally {
			warn.mockRestore();
		}
	});

	it("a set whose added pieces at its largest count fail gem repair gets no entry and no count tried, and a line gives the repair's error", async () => {
		const GLOVES_TWO_SOCKETS = 28506;
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		try {
			const { ranking } = await runScenario({
				worn: wornGear({ hands: GLOVES_TWO_SOCKETS }),
				pool: [
					{ itemId: MALORNE.head, slot: 'head' },
					{ itemId: MALORNE.hands, slot: 'hands' },
				],
				reportsSetBonuses: true,
			});
			for (const id of [MALORNE.head, MALORNE.hands]) {
				expect(thRow(ranking, id).setContext?.setId).toBe(640);
			}
			expect(countsOf(ranking, 640)).toEqual([]);
			expect(futureCountsOf(ranking, 640)).toEqual([]);
			expect(
				warn.mock.calls.some(([line]) => String(line).includes("set 640: its bonus counts were not read, the added pieces' gem repair failed")),
			).toBe(true);
			expect(setSkipLines(ranking)).toContainEqual({
				field: 'Malorne Harness set',
				detail: expect.stringMatching(/^The Malorne Harness set bonuses were not all measured, because no gem swap could turn your meta gem on\.\n\S/),
			});
		} finally {
			warn.mockRestore();
		}
	});
});
