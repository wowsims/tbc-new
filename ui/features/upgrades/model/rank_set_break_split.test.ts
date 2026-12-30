import { describe, expect, it, vi } from 'vitest';

import {
	bonusOffSimCount,
	breakSplitFailedLine,
	COPY_OFFSET,
	expectSplitLinesAddUp,
	FLOOR,
	futureOf,
	idsOf,
	MALORNE,
	MALORNE_SHOULDER_CHEST_SCENARIO,
	NEUTRAL,
	runScenario,
	type Scenario,
	type ScenarioRanking,
	type ScenarioRow,
	SET_BONUSES,
	setPool,
	setSkipLines,
	SWEEP_BONUSES,
	SWEEP_TH_ORDER,
	type SweepSlot,
	TH_FOUR_INTERACTION_SCENARIO,
	thRow,
	THUNDERHEART,
	THUNDERHEART_PIECE_VALUE,
	withValues,
	wornGear,
} from '../testing/set_bonus_scenario';
import { rankableSetPotential, setCreditUnmeasured, setPotentialIncrements } from './engine/set-potential';

vi.mock('@sim/proto/database', importOriginal => import('../testing/database_mock').then(m => m.withTestDatabase(importOriginal)));

const bonusOffOf = futureOf;

const nineOrNull = (v: number | undefined) => (v === undefined ? null : Number(v.toFixed(9)));

function splitIncrementsOf(row: ScenarioRow) {
	return setPotentialIncrements(row.setContext, FLOOR)?.map(s => [
		s.threshold,
		s.pieces.map(p => p.itemId),
		Number(s.dps.toFixed(9)),
		nineOrNull(s.breaksLineDps),
		nineOrNull(s.piecesLineDps),
		s.broken.map(b => [b.setId, b.threshold]),
	]);
}

const LR_SCENARIO: Scenario = {
	worn: wornGear({ shoulder: MALORNE.shoulder, chest: MALORNE.chest }),
	pool: [
		{ itemId: THUNDERHEART.chest, slot: 'chest' },
		{ itemId: THUNDERHEART.hands, slot: 'hands' },
	],
	setBonuses: {
		...SET_BONUSES,
		640: { b2: 90, b4: 0 },
		676: { b2: 150, b4: 80 },
	},
	itemValue: withValues([
		[THUNDERHEART.chest, 12],
		[THUNDERHEART.hands, 6],
	]),
};

describe("the popover's split break lines", () => {
	it('an increment that newly loses a worn bonus is split into its Breaks line and its pieces line', async () => {
		const run = await runScenario(MALORNE_SHOULDER_CHEST_SCENARIO);
		const r = run.ranking;
		const hands = thRow(r, THUNDERHEART.hands);
		const legs = thRow(r, THUNDERHEART.legs);
		expect(splitIncrementsOf(hands)).toEqual([
			[2, [THUNDERHEART.legs], 38, null, null, []],
			[4, [THUNDERHEART.shoulder, THUNDERHEART.chest], 10, -90, 100, [[640, 2]]],
		]);
		expect(splitIncrementsOf(legs)).toEqual([
			[2, [THUNDERHEART.hands], 56, null, null, []],
			[4, [THUNDERHEART.shoulder, THUNDERHEART.chest], 10, -90, 100, [[640, 2]]],
		]);
		for (const row of [hands, legs]) {
			const f = bonusOffOf(row, 4)!;
			expect(f.bonusOffDps).toBeCloseTo(-46, 9);
			expect(f.bonusOff).toEqual([{ setId: 640, threshold: 2 }]);
			expect(f.bonusOffSe).toBe(futureOf(row, 4)?.bonusGearSe);
			expect(bonusOffOf(row, 2)?.bonusOffDps).toBeUndefined();
		}
		for (const id of [THUNDERHEART.shoulder, THUNDERHEART.chest]) {
			const row = thRow(r, id);
			for (const s of splitIncrementsOf(row) ?? []) {
				expect(s[3]).toBeNull();
				expect(s[4]).toBeNull();
			}
			for (const f of row.setContext?.futureBonuses ?? []) {
				expect(f.bonusOffDps).toBeUndefined();
			}
		}
		expect(bonusOffSimCount(run)).toBe(1);
		const offIds = [COPY_OFFSET + MALORNE.shoulder, COPY_OFFSET + MALORNE.chest, THUNDERHEART.hands, THUNDERHEART.legs];
		expect(run.calls.filter(ids => offIds.every(id => ids.includes(id)))).toHaveLength(1);
		expect(expectSplitLinesAddUp(r)).toBe(2);
	});

	it('increments that break nothing are not split and add no sim', async () => {
		const run = await runScenario(TH_FOUR_INTERACTION_SCENARIO);
		const r = run.ranking;
		expect(splitIncrementsOf(thRow(r, THUNDERHEART.hands))).toEqual([
			[2, [THUNDERHEART.chest], 150, null, null, []],
			[4, [THUNDERHEART.shoulder, THUNDERHEART.legs], 240, null, null, []],
		]);
		for (const row of r.items) {
			for (const f of row.setContext?.futureBonuses ?? []) {
				expect(f.bonusOffDps).toBeUndefined();
				expect(f.bonusOff).toBeUndefined();
			}
		}
		expect(expectSplitLinesAddUp(r)).toBe(0);
		expect(bonusOffSimCount(run)).toBe(0);
	});

	it("a first increment's bonus-off request is the row's single-swap request with copies", async () => {
		const run = await runScenario(LR_SCENARIO);
		const r = run.ranking;
		const hands = thRow(r, THUNDERHEART.hands);
		expect(hands.setContext?.singleDeltaDps).toBeCloseTo(6, 9);
		expect(splitIncrementsOf(hands)).toEqual([[2, [THUNDERHEART.chest], 72, -90, 162, [[640, 2]]]]);
		const chest = thRow(r, THUNDERHEART.chest);
		expect(chest.deltaDps).toBeCloseTo(-78, 9);
		expect(splitIncrementsOf(chest)).toEqual([[2, [THUNDERHEART.hands], 156, null, null, []]]);
		expect(bonusOffSimCount(run)).toBe(1);
		const copyId = COPY_OFFSET + MALORNE.chest;
		const offAt = run.calls.findIndex(ids => ids.includes(copyId) && ids.includes(THUNDERHEART.hands) && !ids.includes(THUNDERHEART.chest));
		expect(offAt).toBeGreaterThanOrEqual(0);
		const undone = structuredClone(run.requests[offAt]!) as unknown as {
			raid: {
				parties: Array<{
					players: Array<{
						equipment: { items: Array<{ id?: number }> };
						database?: { items?: Array<{ id?: number }> };
					}>;
				}>;
			};
		};
		const player = undone.raid.parties[0]!.players[0]!;
		const copied = player.equipment.items.find(i => i.id === copyId)!;
		copied.id = MALORNE.chest;
		if (player.database?.items) {
			player.database.items = player.database.items.filter(row => row.id !== copyId);
		}
		const singleIds = idsOf({
			shoulder: MALORNE.shoulder,
			chest: MALORNE.chest,
			hands: THUNDERHEART.hands,
		});
		const singleAt = run.calls.findIndex((ids, i) => JSON.stringify(ids) === JSON.stringify(singleIds) && run.callOpts[i]!.saveAllValues !== true);
		expect(singleAt).toBeGreaterThanOrEqual(0);
		expect(undone).toEqual(run.requests[singleAt]);
		expect(expectSplitLinesAddUp(r)).toBe(1);
	});

	it('a failed bonus-off sim leaves the increment unsplit', async () => {
		const failId = COPY_OFFSET + MALORNE.shoulder;
		const run = await runScenario({
			...MALORNE_SHOULDER_CHEST_SCENARIO,
			failWhen: ids => ids.includes(failId) && ids.includes(THUNDERHEART.hands) && ids.includes(THUNDERHEART.legs),
		});
		const r = run.ranking;
		const hands = thRow(r, THUNDERHEART.hands);
		const legs = thRow(r, THUNDERHEART.legs);
		const fourPc = [4, [THUNDERHEART.shoulder, THUNDERHEART.chest], 10, null, null, [[640, 2]]];
		expect(splitIncrementsOf(hands)).toEqual([[2, [THUNDERHEART.legs], 38, null, null, []], fourPc]);
		expect(splitIncrementsOf(legs)).toEqual([[2, [THUNDERHEART.hands], 56, null, null, []], fourPc]);
		for (const row of [hands, legs]) {
			const f = bonusOffOf(row, 4)!;
			expect(f.bonusOffDps).toBeUndefined();
			expect(f.bonusOffSe).toBeUndefined();
			expect(f.bonusOff).toBeUndefined();
			expect(setCreditUnmeasured(row.setContext)).toBe(false);
		}
		expect(bonusOffSimCount(run)).toBe(1);
		expect(setSkipLines(r)).toEqual([breakSplitFailedLine(2)]);
		expect(rankableSetPotential(hands, FLOOR)).toBeCloseTo(48, 9);
		expect(rankableSetPotential(legs, FLOOR)).toBeCloseTo(66, 9);
	});
});

function sweepWorn(k: number): Record<SweepSlot, number> {
	const worn: Record<SweepSlot, number> = {
		head: NEUTRAL.head[0],
		shoulder: NEUTRAL.shoulder[0],
		chest: NEUTRAL.chest[0],
		hands: NEUTRAL.hands[0],
		legs: NEUTRAL.legs[0],
	};
	for (const slot of SWEEP_TH_ORDER.slice(0, k)) {
		worn[slot] = THUNDERHEART[slot];
	}
	return worn;
}

describe('worn Thunderheart sweep, the printed 4pc lines', () => {
	it('a stat interaction on the 4pc gear moves the pieces line, not the Breaks line', async () => {
		const values = withValues([...Object.values(MALORNE).map(id => [id, THUNDERHEART_PIECE_VALUE] as const), [THUNDERHEART.hands, 300]]);
		const scenario: Scenario = {
			worn: wornGear(sweepWorn(2)),
			pool: [...setPool(MALORNE), { itemId: NEUTRAL.hands[0], slot: 'hands' }, { itemId: NEUTRAL.legs[0], slot: 'legs' }],
			itemValue: values,
			setBonuses: SWEEP_BONUSES,
		};
		const plain = await runScenario(scenario);
		const withTerm = await runScenario({
			...scenario,
			interactions: [
				{
					ids: [MALORNE.shoulder, MALORNE.chest, THUNDERHEART.hands],
					dps: -15,
				},
			],
		});
		const increment4Of = (r: ScenarioRanking) => setPotentialIncrements(thRow(r, MALORNE.head).setContext, FLOOR)?.find(s => s.threshold === 4);
		const a = increment4Of(plain.ranking);
		const b = increment4Of(withTerm.ranking);
		expect(a).toBeDefined();
		expect(b).toBeDefined();
		for (const s of [a!, b!]) {
			const ids = s.pieces.map(p => p.itemId);
			expect(ids).toContain(MALORNE.legs);
			expect(ids).not.toContain(MALORNE.hands);
			expect(s.broken.map(x => [x.setId, x.threshold])).toEqual([[676, 2]]);
		}
		expect(a!.breaksLineDps).toBeCloseTo(-50, 9);
		expect(a!.piecesLineDps).toBeCloseTo(380, 9);
		expect(b!.breaksLineDps).toBeCloseTo(-50, 9);
		expect(b!.piecesLineDps).toBeCloseTo(365, 9);
	});
});
