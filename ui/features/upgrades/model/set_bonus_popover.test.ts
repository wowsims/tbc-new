import { describe, expect, it, vi } from 'vitest';

import { fixtureRow, RANKING_FIXTURE } from '../testing/ranking_fixture';
import type { RankedItem, Ranking, SetContext } from './engine/rank';
import { SCREEN_ON_RULE, type ScreenReason } from './engine/set-screen';

const THUNDERHEART = { setId: 676, setName: 'Thunderheart Harness' };
vi.mock('./engine/items', async importOriginal => ({
	...(await importOriginal<typeof import('./engine/items')>()),
	getItem: (itemId: number) => (itemId === 31034 || itemId === 31044 ? THUNDERHEART : itemId === 0 ? undefined : { setId: null, setName: null }),
}));

const { setBonusPopoverLines, spreadTenths } = await import('./set_bonus_popover');
type SetBonusPopoverContent = import('./set_bonus_popover').SetBonusPopoverContent;
type PopoverEntry = import('./set_bonus_popover').PopoverEntry;

const lines = (popover: SetBonusPopoverContent | null) =>
	(popover?.entries ?? []).filter((entry): entry is Extract<PopoverEntry, { type: 'line' }> => entry.type === 'line');
const tenths = (dps: number | undefined) => Math.round((dps ?? 0) * 10);

const addsUp = (popover: SetBonusPopoverContent | null) => {
	const all = lines(popover);
	const at = all.findIndex(line => line.label.kind === 'total');
	const total = all[at]!;
	return at === 0 || all.slice(0, at).reduce((sum, line) => sum + tenths(line.dps), 0) === Math.round(Number(total.dps!.toFixed(1)) * 10);
};

const context = { ranking: RANKING_FIXTURE };

type FutureBonus = NonNullable<SetContext['futureBonuses']>[number];
const future = (over: Partial<FutureBonus> = {}): FutureBonus => ({
	threshold: 2,
	piecesNeeded: 1,
	sameGearDps: 20,
	sameGearSe: 1,
	bonusGearDps: 30.5,
	pieces: [{ itemId: 30990, name: 'Lightbringer Breastplate' }],
	breaks: [],
	...over,
});
const bonusGearRow = (over: Partial<SetContext>): RankedItem => ({
	...fixtureRow(10),
	deltaDps: 4.5,
	setContext: { ...fixtureRow(10).setContext!, singleBreaks: [], singleDeltaDps: 4.5, ...over },
});
const LIGHTBRINGER = 'Lightbringer Battlegear';
const reachable = (dps: number, broken: Array<{ setName: string; threshold: number }> = []) => ({
	type: 'line',
	label: { kind: 'reachable', set: LIGHTBRINGER, threshold: 2, worn: 0, pieces: ['Lightbringer Breastplate'], broken },
	dps,
	outcome: true,
});
const totalLine = (dps: number) => ({ type: 'line', label: { kind: 'total' }, dps });

const screenedRanking = (reason: ScreenReason, kept = false): Ranking => ({
	...RANKING_FIXTURE,
	setBonuses: [],
	setScreen: {
		mode: 'on',
		seed: 1,
		iterations: 1000,
		rule: SCREEN_ON_RULE,
		sigma: 6,
		sets: [{ setId: 680, worn: 0, reach: 2, addedPieceIds: [], pair: { dps: 7.17 }, bestStats: -73.6, measure: -66.43, kept, reason }],
		simmed: 0,
		fromStore: 0,
	},
});

describe('setBonusPopoverLines', () => {
	it('gives nothing for a row with no set and no break', () => {
		expect(setBonusPopoverLines(fixtureRow(0), context)).toBeNull();
	});

	it('itemizes a measured break of the row’s own swap above its total', () => {
		const popover = setBonusPopoverLines(fixtureRow(10), context);
		expect(popover).toMatchObject({ subLine: 'hover_hint', kind: 'receipt' });
		expect(lines(popover)).toEqual([
			{ type: 'line', label: { kind: 'item_stats', unmeasuredBreaks: [] }, dps: 22.8 },
			{ type: 'line', label: { kind: 'breaks', broken: [{ setName: 'Crystalforge Battlegear', threshold: 2 }] }, dps: -18.4 },
			{ type: 'line', label: { kind: 'total' }, dps: 4.42 },
		]);
		expect(addsUp(popover)).toBe(true);
	});

	describe('a total just below the cutoff', () => {
		const nearBar: RankedItem = { ...fixtureRow(10), deltaDps: 2.96 };
		const totalOf = (popover: SetBonusPopoverContent | null) => lines(popover).find(line => line.label.kind === 'total')?.dps;

		it('shows the total one tenth under the cutoff and spreads the receipt against it, with the toggle off', () => {
			const popover = setBonusPopoverLines(nearBar, context);
			expect(totalOf(popover)).toBe(2.9);
			expect(addsUp(popover)).toBe(true);
			expect(lines(popover).find(line => line.label.kind === 'item_stats')?.dps).toBe(21.3);
		});

		it('does the same for a receipt with the toggle on', () => {
			const row: RankedItem = { ...nearBar, setContext: { ...fixtureRow(10).setContext!, futureBonuses: [{ threshold: 2, piecesNeeded: 1 }] } };
			const popover = setBonusPopoverLines(row, { ...context, withSetPotential: true });
			expect(popover?.kind).toBe('receipt');
			expect(totalOf(popover)).toBe(2.9);
			expect(addsUp(popover)).toBe(true);
		});

		it('shows the outcome marked as the row’s figure one tenth under the cutoff, and the other lines raw', () => {
			const row: RankedItem = {
				...bonusGearRow({
					singleDeltaDps: 1,
					futureBonuses: [
						future({ bonusGearDps: 2.5 }),
						future({ threshold: 4, bonusGearDps: 2.96, pieces: [{ itemId: 30988, name: 'Lightbringer Legguards' }] }),
					],
				}),
				deltaDps: 1,
			};
			const popover = setBonusPopoverLines(row, { ...context, withSetPotential: true });
			expect(popover?.kind).toBe('outcomes');
			expect(lines(popover).find(line => line.marker)?.dps).toBe(2.9);
			expect(lines(popover).find(line => line.label.kind === 'pieces' && !line.marker)?.dps).toBe(2.5);
			expect(lines(popover).find(line => line.label.kind === 'item_alone')?.dps).toBe(1);
			expect(totalOf(setBonusPopoverLines(fixtureRow(10), context))).toBe(4.42);
		});

		it('shows the item-alone line one tenth under the cutoff when an outcome is marked', () => {
			const row: RankedItem = {
				...bonusGearRow({
					singleDeltaDps: 2.96,
					futureBonuses: [
						future({ bonusGearDps: 5.5 }),
						future({ threshold: 4, bonusGearDps: 8, pieces: [{ itemId: 30988, name: 'Lightbringer Legguards' }] }),
					],
				}),
				deltaDps: 2.96,
			};
			const popover = setBonusPopoverLines(row, { ...context, withSetPotential: true });
			expect(popover?.kind).toBe('outcomes');
			expect(lines(popover).some(line => line.marker)).toBe(true);
			expect(lines(popover).find(line => line.label.kind === 'item_alone')?.dps).toBe(2.9);
		});
	});

	it('folds an unmeasured break into the first line’s label and keeps that line', () => {
		const row: RankedItem = {
			...fixtureRow(10),
			setContext: { ...fixtureRow(10).setContext!, singleBreaks: [{ setId: 629, setName: 'Crystalforge Battlegear', threshold: 2 }] },
		};
		expect(lines(setBonusPopoverLines(row, context))).toEqual([
			{ type: 'line', label: { kind: 'item_stats', unmeasuredBreaks: [{ setName: 'Crystalforge Battlegear', threshold: 2 }] }, dps: 4.4 },
			{ type: 'line', label: { kind: 'total' }, dps: 4.42 },
		]);
	});

	it('names the bonus a row crosses on its first line', () => {
		const row: RankedItem = {
			...fixtureRow(10),
			setContext: {
				...fixtureRow(10).setContext!,
				singleBreaks: [],
				crossesThreshold: true,
				piecesWornBefore: 1,
				piecesAfterSwap: 2,
			},
		};
		expect(lines(setBonusPopoverLines(row, context))[0]).toEqual({
			type: 'line',
			label: { kind: 'item_stats', bonus: { setName: 'Lightbringer Battlegear', threshold: 2 }, unmeasuredBreaks: [] },
			dps: 4.4,
		});
	});

	it('values the worn bonus a row with no set context breaks, from the ranking’s measured values', () => {
		const worn = [8345, 30017, 30055, 29994, 30101, 29966, 31034, 30106, 31044, 28545, 29997, 30052, 30627, 29383, 32014, 0, 32387];
		const legs: RankedItem = { ...fixtureRow(0), itemId: 30900, name: 'Bow-stitched Leggings', slot: 'legs', deltaDps: -94.1, deltaPct: -3.8 };
		const ranking = { ...RANKING_FIXTURE, brokenSetValues: [{ setId: 676, setName: 'Thunderheart Harness', threshold: 2, dps: 106.24, se: 2 }] };
		const popover = setBonusPopoverLines(legs, { ranking, wornItemIds: worn, specId: 'feral' });
		expect(lines(popover).map(line => line.label)).toEqual([
			{ kind: 'item_stats', unmeasuredBreaks: [] },
			{ kind: 'breaks', broken: [{ setName: 'Thunderheart Harness', threshold: 2 }] },
			{ kind: 'total' },
		]);
		expect(addsUp(popover)).toBe(true);
		expect(setBonusPopoverLines(legs, { ranking, wornItemIds: worn })).toBeNull();
	});

	it('with the toggle on, lists an unmeasured bonus under Set potential with no figure', () => {
		const row: RankedItem = {
			...fixtureRow(10),
			setContext: { ...fixtureRow(10).setContext!, futureBonuses: [{ threshold: 2, piecesNeeded: 1 }] },
		};
		const on = setBonusPopoverLines(row, { ...context, withSetPotential: true });
		expect(on?.subLine).toBe('not_counted');
		expect(on?.entries).toContainEqual({ type: 'heading', heading: 'set_potential' });
		expect(lines(on)).toContainEqual({ type: 'line', label: { kind: 'bonus', set: 'Lightbringer Battlegear', threshold: 2, worn: 0 }, dps: undefined });
	});

	describe('the not-counted section', () => {
		it('lists a reachable bonus under the total with the toggle off, as an outcome against the item alone', () => {
			const popover = setBonusPopoverLines(bonusGearRow({ futureBonuses: [future()] }), context);
			expect(popover).toMatchObject({ subLine: 'hover_hint', kind: 'receipt' });
			expect(popover?.entries).toEqual([totalLine(4.5), { type: 'heading', heading: 'not_counted_off' }, reachable(26)]);
			expect(addsUp(popover)).toBe(true);
		});

		it('with the toggle on, lists the item’s stats, the credited bonus under Set potential, then the total', () => {
			const popover = setBonusPopoverLines(bonusGearRow({ futureBonuses: [future()] }), { ...context, withSetPotential: true });
			expect(popover?.entries).toEqual([
				{ type: 'line', label: { kind: 'item_stats', unmeasuredBreaks: [] }, dps: 4.5 },
				{ type: 'heading', heading: 'set_potential' },
				{ type: 'line', label: { kind: 'pieces', form: 'increment', pieces: ['Lightbringer Breastplate'], threshold: 2, broken: [] }, dps: 26 },
				totalLine(30.5),
			]);
		});

		it('lists a bonus that would lose DPS in both states, under a heading that says why it is not counted', () => {
			const row = bonusGearRow({ futureBonuses: [future({ bonusGearDps: 2.5 })] });
			const off = setBonusPopoverLines(row, context);
			const on = setBonusPopoverLines(row, { ...context, withSetPotential: true });
			expect(off?.entries).toEqual([totalLine(4.5), { type: 'heading', heading: 'not_counted_off' }, reachable(-2)]);
			expect(on?.entries).toEqual([totalLine(4.5), { type: 'heading', heading: 'not_counted_no_gain' }, reachable(-2)]);
			expect(on?.subLine).toBe('hover_hint');
		});

		it('values a reachable bonus against the row’s own swap, not against its figure after replication', () => {
			const popover = setBonusPopoverLines(bonusGearRow({ singleDeltaDps: 2, futureBonuses: [future()] }), context);
			expect(lines(popover).at(-1)).toEqual(reachable(28.5));
		});

		it('names only the bonus when the bonus-gear ranking measured no partner choice for it', () => {
			const row = bonusGearRow({ futureBonuses: [future({ pieces: undefined, breaks: undefined, bonusGearDps: undefined })] });
			expect(setBonusPopoverLines(row, context)?.entries).toEqual([
				totalLine(4.5),
				{ type: 'heading', heading: 'not_counted_off' },
				{ type: 'line', label: { kind: 'reachable', set: LIGHTBRINGER, threshold: 2, worn: 0, pieces: [], broken: [] }, dps: undefined, outcome: true },
			]);
		});

		it.each([
			['outside-band', false],
			['exact-zero', false],
			['below-zero', false],
			['outside-band', true],
			['below-zero', true],
		] as const)('names a set the screen dropped (%s), toggle on: %s', (reason, withSetPotential) => {
			const popover = setBonusPopoverLines(bonusGearRow({ futureBonuses: [] }), { ranking: screenedRanking(reason), withSetPotential });
			expect(popover?.subLine).toBe('hover_hint');
			expect(popover?.entries).toEqual([
				totalLine(4.5),
				{ type: 'heading', heading: 'not_counted' },
				{ type: 'line', label: { kind: 'screened', set: LIGHTBRINGER, reason }, dps: undefined },
			]);
		});

		it('names no screened line for a set the screen kept', () => {
			const popover = setBonusPopoverLines(bonusGearRow({ futureBonuses: [] }), { ranking: screenedRanking('top-k', true) });
			expect(popover).toBeNull();
		});

		it('names each bonus within the noise, with no figure, in both states', () => {
			const row = bonusGearRow({
				futureBonuses: [
					future({ belowNoise: true, bonusGearDps: undefined }),
					future({ threshold: 4, piecesNeeded: 3, sameGearDps: 0, belowNoise: true, bonusGearDps: undefined }),
				],
			});
			const noise = (threshold: number) => ({ type: 'line', label: { kind: 'noise', set: LIGHTBRINGER, threshold }, dps: undefined });
			const expected = [totalLine(4.5), { type: 'heading', heading: 'not_counted' }, noise(2), noise(4)];
			for (const withSetPotential of [false, true]) {
				const popover = setBonusPopoverLines(row, { ...context, withSetPotential });
				expect(popover).toMatchObject({ subLine: 'hover_hint', kind: 'receipt' });
				expect(popover?.entries).toEqual(expected);
			}
		});

		it('names no bonus within the noise when another bonus of the set clears the noise check', () => {
			const row = bonusGearRow({ futureBonuses: [future(), future({ threshold: 4, piecesNeeded: 3, belowNoise: true, bonusGearDps: undefined })] });
			expect(setBonusPopoverLines(row, context)?.entries).toEqual([totalLine(4.5), { type: 'heading', heading: 'not_counted_off' }, reachable(26)]);
		});

		describe('a bonus past the credited bonus, with the toggle on', () => {
			const PIECES_4PC = ['Lightbringer Breastplate', 'Lightbringer Greaves', 'Lightbringer Shoulderbraces'];
			const fourPiece = (bonusGearDps: number, over: Partial<FutureBonus> = {}): FutureBonus =>
				future({
					threshold: 4,
					piecesNeeded: 3,
					bonusGearDps,
					pieces: [
						{ itemId: 30990, name: PIECES_4PC[0]! },
						{ itemId: 30993, name: PIECES_4PC[1]! },
						{ itemId: 30997, name: PIECES_4PC[2]! },
					],
					...over,
				});
			const reachable4 = (dps: number, broken: Array<{ setName: string; threshold: number }> = []) => ({
				type: 'line',
				label: { kind: 'reachable', set: LIGHTBRINGER, threshold: 4, worn: 0, pieces: PIECES_4PC, broken },
				dps,
				outcome: true,
			});
			const pastCredited4 = (dps: number | undefined, broken: Array<{ setName: string; threshold: number }> = []) => ({
				...reachable4(dps as number, broken),
				againstCreditedGear: true,
				...(dps === undefined ? { belowNoise: true } : {}),
			});

			it('lists the 4pc past a credited 2pc like the toggle-off line, valued against the credited bonus’s gear', () => {
				const row = bonusGearRow({ futureBonuses: [future(), fourPiece(20)] });
				expect(setBonusPopoverLines(row, { ...context, withSetPotential: true })?.entries).toEqual([
					{ type: 'line', label: { kind: 'item_stats', unmeasuredBreaks: [] }, dps: 4.5 },
					{ type: 'heading', heading: 'set_potential' },
					{ type: 'line', label: { kind: 'pieces', form: 'increment', pieces: ['Lightbringer Breastplate'], threshold: 2, broken: [] }, dps: 26 },
					totalLine(30.5),
					{ type: 'heading', heading: 'not_counted' },
					pastCredited4(-10.5),
				]);
				expect(setBonusPopoverLines(row, context)?.entries).toEqual([
					totalLine(4.5),
					{ type: 'heading', heading: 'not_counted_off' },
					reachable(26),
					reachable4(15.5),
				]);
			});

			it('gives a bonus past the credited bonus no figure when its difference from the credited bonus’s gear is within the noise', () => {
				for (const bonusGearDps of [30.5, 27.5]) {
					const row = bonusGearRow({ futureBonuses: [future(), fourPiece(bonusGearDps)] });
					const popover = setBonusPopoverLines(row, { ...context, withSetPotential: true });
					expect(popover?.entries.slice(-2)).toEqual([{ type: 'heading', heading: 'not_counted' }, pastCredited4(undefined)]);
				}
				const row = bonusGearRow({ futureBonuses: [future(), fourPiece(27)] });
				expect(setBonusPopoverLines(row, { ...context, withSetPotential: true })?.entries.at(-1)).toEqual(pastCredited4(-3.5));
			});

			it('compares the gap with twice the two bonus gears’ standard errors added in quadrature', () => {
				for (const [creditedSe, pastCreditedSe, expected] of [
					[6, 0, pastCredited4(undefined)],
					[0, 6, pastCredited4(undefined)],
					[4, 4, pastCredited4(undefined)],
					[3, 3, pastCredited4(-10.5)],
				] as const) {
					const row = bonusGearRow({ futureBonuses: [future({ bonusGearSe: creditedSe }), fourPiece(20, { bonusGearSe: pastCreditedSe })] });
					expect(setBonusPopoverLines(row, { ...context, withSetPotential: true })?.entries.at(-1)).toEqual(expected);
				}
			});

			it('lists nothing under "Not counted" when the credited bonus is the last bonus', () => {
				const row = bonusGearRow({ futureBonuses: [future({ bonusGearDps: 10 }), fourPiece(40)] });
				const popover = setBonusPopoverLines(row, { ...context, withSetPotential: true });
				expect(popover?.entries.at(-1)).toEqual(totalLine(40));
				expect(popover?.entries.filter(e => e.type === 'heading')).toEqual([{ type: 'heading', heading: 'set_potential' }]);
				expect(addsUp(popover)).toBe(true);
			});

			it('names the worn bonuses the later bonus breaks beyond the row’s own swap, as the toggle-off line does', () => {
				const justicar = { setId: 626, setName: 'Justicar Battlegear', threshold: 2 as const, dps: 30 };
				const row = bonusGearRow({ futureBonuses: [future(), fourPiece(20, { breaks: [justicar] })] });
				const popover = setBonusPopoverLines(row, { ...context, withSetPotential: true });
				expect(popover?.entries.at(-1)).toEqual(pastCredited4(-10.5, [{ setName: 'Justicar Battlegear', threshold: 2 }]));
			});
		});

		it('keeps the receipt of the row’s own break and does not name that break again in a reachable line', () => {
			const crystalforge = { setId: 629, setName: 'Crystalforge Battlegear', threshold: 2 as const };
			const justicar = { setId: 626, setName: 'Justicar Battlegear', threshold: 2 as const };
			const row = bonusGearRow({ singleBreaks: [{ ...crystalforge, dps: 18.43 }], futureBonuses: [future({ breaks: [crystalforge, justicar] })] });
			const popover = setBonusPopoverLines(row, context);
			expect(popover?.entries).toEqual([
				{ type: 'line', label: { kind: 'item_stats', unmeasuredBreaks: [] }, dps: 22.9 },
				{ type: 'line', label: { kind: 'breaks', broken: [{ setName: 'Crystalforge Battlegear', threshold: 2 }] }, dps: -18.4 },
				totalLine(4.5),
				{ type: 'heading', heading: 'not_counted_off' },
				reachable(26, [{ setName: 'Justicar Battlegear', threshold: 2 }]),
			]);
			expect(addsUp(popover)).toBe(true);
		});
	});

	it('adds the measured set-potential lines so they add up to the new total', () => {
		const row: RankedItem = {
			...fixtureRow(10),
			setContext: { ...fixtureRow(10).setContext!, futureBonuses: [future({ bonusGearDps: 24.46 })] },
		};
		const popover = setBonusPopoverLines(row, { ...context, withSetPotential: true });
		expect(popover?.entries).toContainEqual({ type: 'heading', heading: 'set_potential' });
		expect(lines(popover).at(-1)!.dps).toBeGreaterThan(4.42);
		expect(addsUp(popover)).toBe(true);
	});
});

describe('spreadTenths', () => {
	it('rounds each value to tenths so the parts add up to the target, moving the fewest', () => {
		expect(spreadTenths([1.04, 1.04, 1.04], 31)).toEqual([11, 10, 10]);
		expect(spreadTenths([1.06, 1.06, 1.06], 32)).toEqual([10, 11, 11]);
		expect(spreadTenths([2.5], 25)).toEqual([25]);
	});
});
