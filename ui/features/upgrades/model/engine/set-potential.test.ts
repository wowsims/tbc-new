import { describe, expect, it, vi } from 'vitest';

import { FLOOR, idsOf, MALORNE, NORDRASSIL, piece, THUNDERHEART } from '../../testing/set_bonus_scenario';
import type { RankedItem } from './rank-types';
import { ownSwapBreaks, rankableSetPotential, setBonusSubLine, setCreditUnmeasured, setPotentialBreakdown, setPotentialIncrements } from './set-potential';

vi.mock('@sim/proto/database', importOriginal => import('../../testing/database_mock').then(m => m.withTestDatabase(importOriginal)));

type Ctx = NonNullable<RankedItem['setContext']>;

const asCtx = (ctx: object): Ctx => ctx as unknown as Ctx;

describe('setBonusSubLine', () => {
	it("the tab's sub-line choice follows the view's zero rule", () => {
		const first = asCtx({
			futureBonuses: [{ threshold: 4, piecesNeeded: 4 }],
		});
		expect(setBonusSubLine(first, true)).toBe('not_counted');
		expect(setBonusSubLine(first, false)).toBe('hover_hint');
		expect(setBonusSubLine({}, true)).toBeNull();
		expect(setBonusSubLine({ crossesThreshold: true }, true)).toBe('hover_hint');
	});
});

describe("the popover's split break lines", () => {
	it('the view splits an increment only when the bonus-off sim names exactly its lost bonuses', () => {
		type BonusOffFields = { bonusOffDps?: number; bonusOff?: Array<{ setId: number; threshold: number }> };
		const ctxWith = (two: BonusOffFields = {}, four: BonusOffFields = {}) =>
			asCtx({
				setId: 676,
				setName: 'Thunderheart Harness',
				singleDeltaDps: 6,
				futureBonuses: [
					{
						threshold: 2,
						piecesNeeded: 1,
						sameGearDps: 50,
						sameGearSe: 1,
						bonusGearDps: 44,
						pieces: [{ itemId: THUNDERHEART.legs, name: 'Leggings' }],
						...two,
					},
					{
						threshold: 4,
						piecesNeeded: 3,
						sameGearDps: 80,
						sameGearSe: 1,
						bonusGearDps: 54,
						pieces: [
							{ itemId: THUNDERHEART.shoulder, name: 'Pauldrons' },
							{ itemId: THUNDERHEART.chest, name: 'Chestguard' },
							{ itemId: THUNDERHEART.legs, name: 'Leggings' },
						],
						breaks: [
							{
								setId: 640,
								setName: 'Malorne Harness',
								threshold: 2,
								dps: 90,
							},
						],
						...four,
					},
				],
			});
		const fourOf = (ctx: Ctx) => setPotentialIncrements(ctx, FLOOR)![1]!;
		const a = fourOf(ctxWith({}, { bonusOffDps: -46, bonusOff: [{ setId: 640, threshold: 2 }] }));
		expect(a.breaksLineDps).toBeCloseTo(-90, 9);
		expect(a.piecesLineDps).toBeCloseTo(100, 9);
		expect(a.dps).toBeCloseTo(10, 9);
		const b = fourOf(ctxWith({}, { bonusOffDps: -46, bonusOff: [{ setId: 640, threshold: 4 }] }));
		expect('breaksLineDps' in b).toBe(false);
		expect('piecesLineDps' in b).toBe(false);
		expect(b.dps).toBeCloseTo(10, 9);
		const c = setPotentialIncrements(ctxWith(), FLOOR)!;
		expect(c).toEqual([
			{
				threshold: 2,
				setName: 'Thunderheart Harness',
				pieces: [{ itemId: THUNDERHEART.legs, name: 'Leggings' }],
				broken: [],
				dps: 38,
				isCredited: false,
			},
			{
				threshold: 4,
				setName: 'Thunderheart Harness',
				pieces: [
					{ itemId: THUNDERHEART.shoulder, name: 'Pauldrons' },
					{ itemId: THUNDERHEART.chest, name: 'Chestguard' },
				],
				broken: [
					{
						setId: 640,
						setName: 'Malorne Harness',
						threshold: 2,
						dps: 90,
					},
				],
				dps: 10,
				isCredited: true,
			},
		]);
		for (const s of c) {
			expect('breaksLineDps' in s).toBe(false);
			expect('piecesLineDps' in s).toBe(false);
		}
		const d = setPotentialIncrements(ctxWith({ bonusOffDps: -12, bonusOff: [] }), FLOOR)![0]!;
		expect('breaksLineDps' in d).toBe(false);
		expect('piecesLineDps' in d).toBe(false);
		expect(d.dps).toBeCloseTo(38, 9);
	});
});

describe('own-swap breaks on rows without a setContext', () => {
	type SwapRow = Parameters<typeof ownSwapBreaks>[0];
	type BrokenValues = Parameters<typeof ownSwapBreaks>[1];
	const swapRow = (row: object): SwapRow => row as unknown as SwapRow;
	const MALORNE_4 = idsOf({
		shoulder: MALORNE.shoulder,
		chest: MALORNE.chest,
		hands: MALORNE.hands,
		legs: MALORNE.legs,
	});
	const MALORNE_4_VALUES: BrokenValues = [
		{ setId: 640, setName: 'Malorne Harness', threshold: 4, dps: 23 },
		{ setId: 640, setName: 'Malorne Harness', threshold: 2, dps: 84 },
	];
	const LEGGINGS_29995 = swapRow({ itemId: 29995, slot: 'legs' });

	it('a non-set legs swap over four Malorne pieces breaks the 4pc', () => {
		expect(ownSwapBreaks(LEGGINGS_29995, MALORNE_4_VALUES, MALORNE_4, 'feral')).toEqual([
			{ setId: 640, setName: 'Malorne Harness', threshold: 4, dps: 23 },
		]);
	});

	it("a row with a setContext keeps the engine's own singleBreaks", () => {
		expect(ownSwapBreaks(swapRow({ ...LEGGINGS_29995, setContext: {} }), MALORNE_4_VALUES, MALORNE_4, 'feral')).toEqual([]);
	});

	it('a two-hander that clears the off hand counts the removed piece', () => {
		expect(
			ownSwapBreaks(
				swapRow({
					itemId: 1263,
					slot: 'weapon',
					removedItems: [{ itemId: 18202, slot: 'offhand' }],
				}),
				[
					{
						setId: 261,
						setName: 'Spirit of Eskhandar',
						threshold: 2,
						dps: 50,
					},
				],
				idsOf({ mainhand: 18203, offhand: 18202, back: 18204 }),
				'feral',
			),
		).toEqual([{ setId: 261, setName: 'Spirit of Eskhandar', threshold: 2, dps: 50 }]);
	});

	it('a ring goes where the engine put it (slotChoice)', () => {
		expect(
			ownSwapBreaks(
				swapRow({ itemId: 11980, slot: 'finger', slotChoice: 'finger2' }),
				[
					{
						setId: 495,
						setName: 'Battlegear of Unyielding Strength',
						threshold: 2,
						dps: 40,
					},
				],
				idsOf({ finger1: 11979, finger2: 21393, back: 21394 }),
				'feral',
			),
		).toEqual([
			{
				setId: 495,
				setName: 'Battlegear of Unyielding Strength',
				threshold: 2,
				dps: 40,
			},
		]);
	});

	it("with no slotChoice, the slot follows the spec and the item's hand", () => {
		expect(
			ownSwapBreaks(
				swapRow({ itemId: 18392, slot: 'weapon' }),
				[
					{
						setId: 261,
						setName: 'Spirit of Eskhandar',
						threshold: 3,
						dps: 30,
					},
				],
				idsOf({ offhand: 18202, back: 18204, neck: 18205 }),
				'rogue',
			),
		).toEqual([{ setId: 261, setName: 'Spirit of Eskhandar', threshold: 3, dps: 30 }]);
	});

	const SHOULDERPADS_30055 = swapRow({ itemId: 30055, slot: 'shoulder' });

	it('a lost count with no brokenSetValues entry was never active, so it is no break', () => {
		expect(
			ownSwapBreaks(
				SHOULDERPADS_30055,
				[{ setId: 640, setName: 'Malorne Harness', threshold: 2, dps: 84 }],
				idsOf({
					shoulder: MALORNE.shoulder,
					chest: MALORNE.chest,
					hands: MALORNE.hands,
				}),
				'feral',
			),
		).toEqual([]);
	});

	it('one worn piece going to none breaks nothing', () => {
		expect(
			ownSwapBreaks(
				SHOULDERPADS_30055,
				[
					{
						setId: 676,
						setName: 'Thunderheart Harness',
						threshold: 2,
						dps: 100,
					},
				],
				idsOf({ shoulder: MALORNE.shoulder }),
				'feral',
			),
		).toEqual([]);
	});

	it('an unmeasured break is listed with no dps', () => {
		const breaks = ownSwapBreaks(
			SHOULDERPADS_30055,
			[
				{
					setId: 640,
					setName: 'Malorne Harness',
					threshold: 2,
					unmeasured: 'sim-failed',
				},
			],
			idsOf({ shoulder: MALORNE.shoulder, chest: MALORNE.chest }),
			'feral',
		);
		expect(breaks).toEqual([{ setId: 640, setName: 'Malorne Harness', threshold: 2 }]);
		expect(breaks[0]).not.toHaveProperty('dps');
	});

	it('a piece of another set breaks the worn set and not its own', () => {
		expect(
			ownSwapBreaks(
				swapRow({ itemId: NORDRASSIL.shoulder, slot: 'shoulder' }),
				[{ setId: 640, setName: 'Malorne Harness', threshold: 2, dps: 84 }],
				idsOf({ shoulder: MALORNE.shoulder, chest: MALORNE.chest }),
				'feral',
			),
		).toEqual([{ setId: 640, setName: 'Malorne Harness', threshold: 2, dps: 84 }]);
	});

	it('an owned row, an unsimmed row, or missing inputs give no breaks', () => {
		const cases: Record<string, Parameters<typeof ownSwapBreaks>> = {
			owned: [swapRow({ ...LEGGINGS_29995, owned: true }), MALORNE_4_VALUES, MALORNE_4, 'feral'],
			unsimmed: [swapRow({ ...LEGGINGS_29995, simmed: false }), MALORNE_4_VALUES, MALORNE_4, 'feral'],
			'no brokenSetValues': [LEGGINGS_29995, undefined, MALORNE_4, 'feral'],
			'no worn ids': [LEGGINGS_29995, MALORNE_4_VALUES, undefined, 'feral'],
			'16 worn ids': [LEGGINGS_29995, MALORNE_4_VALUES, MALORNE_4.slice(0, 16), 'feral'],
		};
		const got = Object.fromEntries(Object.entries(cases).map(([k, args]) => [k, ownSwapBreaks(...args)]));
		expect(got).toEqual({
			owned: [],
			unsimmed: [],
			'no brokenSetValues': [],
			'no worn ids': [],
			'16 worn ids': [],
		});
	});

	it('a two-hander that breaks two sets lists both, by set id', () => {
		expect(
			ownSwapBreaks(
				swapRow({
					itemId: 1263,
					slot: 'weapon',
					removedItems: [{ itemId: 18202, slot: 'offhand' }],
				}),
				[
					{
						setId: 261,
						setName: 'Spirit of Eskhandar',
						threshold: 2,
						dps: 50,
					},
					{
						setId: 495,
						setName: 'Battlegear of Unyielding Strength',
						threshold: 2,
						dps: 40,
					},
				],
				idsOf({
					mainhand: 21392,
					finger1: 21393,
					offhand: 18202,
					back: 18204,
				}),
				'feral',
			),
		).toEqual([
			{ setId: 261, setName: 'Spirit of Eskhandar', threshold: 2, dps: 50 },
			{
				setId: 495,
				setName: 'Battlegear of Unyielding Strength',
				threshold: 2,
				dps: 40,
			},
		]);
	});
});

describe('set potential credit', () => {
	it("a row is credited its bonus gear's DPS less its own, with no break", () => {
		const ctx = asCtx({
			setName: 'Thunderheart Harness',
			piecesWornBefore: 0,
			singleDeltaDps: 30,
			futureBonuses: [
				{
					threshold: 2,
					piecesNeeded: 2,
					sameGearDps: 50,
					sameGearSe: 0.6,
					bonusGearDps: 170,
					pieces: [piece(2, 'B')],
				},
			],
		});
		expect(setCreditUnmeasured(ctx)).toBe(false);
		expect(rankableSetPotential({ setContext: ctx }, FLOOR)).toBe(140);
		expect(setBonusSubLine(ctx, true)).toBe('hover_hint');
		expect(setPotentialBreakdown(ctx, FLOOR).terms.map(t => t.broken)).toEqual([[]]);
	});
});
