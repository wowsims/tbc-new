import { loadEnglishBundles } from '@features/upgrades/testing/locales';
import { describe, expect, it } from 'vitest';

import { type PopoverLabel, type SetBonusPopoverContent, setBonusPopoverLines } from '../model/set_bonus_popover';
import { fixtureRow, RANKING_FIXTURE } from '../testing/ranking_fixture';
import { popoverLabelId, popoverLabelText, popoverSections, setBonusPopoverText } from './set_bonus_labels';

loadEnglishBundles();

const NBSP = ' ';
const crystalforge = { setName: 'Crystalforge Battlegear', threshold: 2 };
const lightbringer = { setName: 'Lightbringer Battlegear', threshold: 4 };

describe('setBonusPopoverText', () => {
	it('prints a receipt with signed figures and a marked total', () => {
		const popover = setBonusPopoverLines(fixtureRow(10), { ranking: RANKING_FIXTURE })!;
		expect(setBonusPopoverText(popover)).toEqual([
			{ type: 'line', id: 'item_stats', label: 'Item stats', value: '+22.8', total: false },
			{ type: 'line', id: 'breaks:Crystalforge Battlegear:2', label: `Breaks Crystalforge Battlegear${NBSP}2pc`, value: '-18.4', total: false },
			{ type: 'line', id: 'total', label: 'Total', value: '+4.4', total: true, ruleAbove: true },
		]);
	});

	it('prints separate outcomes as more or less, with no sign, and the marker on the row’s figure', () => {
		const rows = setBonusPopoverText({
			subLine: 'hover_hint',
			kind: 'outcomes',
			entries: [
				{ type: 'heading', heading: 'set_potential_outcomes' },
				{ type: 'line', label: { kind: 'item_alone', name: 'Lightbringer Faceguard', broken: [] }, dps: -2.04 },
				{ type: 'line', label: { kind: 'pieces', form: 'outcome', pieces: ['A', 'B'], threshold: 4, broken: [] }, dps: 12.96, marker: true },
			],
		});
		expect(rows).toEqual([
			{ type: 'heading', id: 'set_potential_outcomes', text: 'Separate outcomes with this item, not added' },
			{ type: 'line', id: 'item_alone', label: 'Lightbringer Faceguard alone', value: '2.0 DPS less', total: false },
			{ type: 'line', id: 'pieces:outcome:4:A+B', label: 'With A and B (4pc)', value: '13.0 DPS more', marker: "this row's figure", total: false },
		]);
	});

	it('says a figure that was not measured could not be', () => {
		const rows = setBonusPopoverText({
			subLine: 'not_counted',
			kind: 'receipt',
			entries: [
				{ type: 'heading', heading: 'set_potential' },
				{ type: 'line', label: { kind: 'bonus', set: 'Lightbringer Battlegear', threshold: 2, worn: 1 }, dps: undefined },
				{ type: 'line', label: { kind: 'total' }, dps: 4.42 },
			],
		});
		expect(rows.slice(0, 2)).toEqual([
			{ type: 'heading', id: 'set_potential', text: 'Set potential' },
			{ type: 'line', id: 'bonus:Lightbringer Battlegear:2', label: `Lightbringer Battlegear${NBSP}2pc (1/2)`, value: "couldn't measure", total: false },
		]);
	});
});

describe('the rule above the total', () => {
	const total = { type: 'line' as const, label: { kind: 'total' as const }, dps: 4.5 };
	const itemStats = { type: 'line' as const, label: { kind: 'item_stats' as const, unmeasuredBreaks: [] }, dps: 4.5 };
	const reachableLine = {
		type: 'line' as const,
		label: { kind: 'reachable' as const, set: 'Lightbringer Battlegear', threshold: 2, worn: 0, pieces: ['Lightbringer Breastplate'], broken: [] },
		dps: 26,
		outcome: true as const,
	};
	const totalRow = (entries: SetBonusPopoverContent['entries']) =>
		setBonusPopoverText({ subLine: 'hover_hint', kind: 'receipt', entries }).find(row => row.type === 'line' && row.total);

	it.each<[string, boolean, SetBonusPopoverContent['entries']]>([
		[
			'a swap that breaks a worn bonus, with not-counted lines after the total',
			true,
			[
				itemStats,
				{ type: 'line', label: { kind: 'breaks', broken: [crystalforge] }, dps: -18.4 },
				total,
				{ type: 'heading', heading: 'not_counted_off' },
				reachableLine,
			],
		],
		['a set piece that only reaches bonuses, Set potential off', false, [total, { type: 'heading', heading: 'not_counted_off' }, reachableLine]],
		[
			'the same row with Set potential on and the bonus credited',
			true,
			[
				itemStats,
				{ type: 'heading', heading: 'set_potential' },
				{ type: 'line', label: { kind: 'pieces', form: 'increment', pieces: ['Lightbringer Breastplate'], threshold: 2, broken: [] }, dps: 26 },
				total,
			],
		],
		['a bonus that would lose DPS, Set potential on', false, [total, { type: 'heading', heading: 'not_counted_no_gain' }, reachableLine]],
		[
			'an unmeasured figure, Set potential on',
			true,
			[
				{ type: 'heading', heading: 'set_potential' },
				{ type: 'line', label: { kind: 'bonus', set: 'Lightbringer Battlegear', threshold: 2, worn: 1 }, dps: undefined },
				total,
			],
		],
	])('%s: a rule above the total is %s', (_state, ruled, entries) => {
		const row = totalRow(entries);
		if (ruled) expect(row).toMatchObject({ ruleAbove: true });
		else expect(row).not.toHaveProperty('ruleAbove');
	});
});

describe('the not-counted section', () => {
	const malorne2 = { setName: 'Malorne Harness', threshold: 2 };
	const reachable = (set: string, threshold: number, pieces: string[], broken: Array<{ setName: string; threshold: number }> = []): PopoverLabel => ({
		kind: 'reachable',
		set,
		threshold,
		worn: 0,
		pieces,
		broken,
	});

	it('names only the bonus, with no figure, when a reachable line has no partner pieces', () => {
		const [row] = setBonusPopoverText({
			subLine: 'hover_hint',
			kind: 'receipt',
			entries: [{ type: 'line', label: reachable('Lightbringer Battlegear', 2, []), dps: undefined, outcome: true }],
		});
		expect(row).toMatchObject({ label: `Lightbringer Battlegear${NBSP}2pc`, value: "couldn't measure" });
	});

	it('names a bonus within the noise, muted, with words in place of a figure', () => {
		const [row] = setBonusPopoverText({
			subLine: 'hover_hint',
			kind: 'receipt',
			entries: [{ type: 'line', label: { kind: 'noise', set: 'Lightbringer Battlegear', threshold: 4 }, dps: undefined }],
		});
		expect(row).toEqual({
			type: 'line',
			id: 'noise:Lightbringer Battlegear:4',
			label: `Lightbringer Battlegear${NBSP}4pc`,
			value: 'too small to measure',
			total: false,
			muted: true,
		});
	});

	it('prints each heading, and every line under it muted, as more or less than the item alone', () => {
		const rows = setBonusPopoverText({
			subLine: 'hover_hint',
			kind: 'receipt',
			entries: [
				{ type: 'line', label: { kind: 'total' }, dps: 1.5 },
				{ type: 'heading', heading: 'not_counted_off' },
				{ type: 'line', label: reachable('Thunderheart Harness', 2, ['Thunderheart Leggings']), dps: 55.07, outcome: true },
				{ type: 'heading', heading: 'not_counted_no_gain' },
				{ type: 'line', label: reachable('Malorne Harness', 4, ['Greaves of Malorne']), dps: -19.5, outcome: true },
				{ type: 'heading', heading: 'not_counted' },
				{ type: 'line', label: reachable('Malorne Harness', 2, ['Breastplate of Malorne']), dps: undefined, outcome: true },
			],
		});
		expect(rows).toEqual([
			{ type: 'line', id: 'total', label: 'Total', value: '+1.5', total: true },
			{ type: 'heading', id: 'not_counted_off', text: 'Not counted (Set potential is off)' },
			{
				type: 'line',
				id: 'reachable:Thunderheart Harness:2',
				label: `Thunderheart Harness${NBSP}2pc with Thunderheart Leggings`,
				value: '55.1 DPS more',
				total: false,
				muted: true,
			},
			{ type: 'heading', id: 'not_counted_no_gain', text: 'Not counted (no gain over the item alone)' },
			{
				type: 'line',
				id: 'reachable:Malorne Harness:4',
				label: `Malorne Harness${NBSP}4pc with Greaves of Malorne`,
				value: '19.5 DPS less',
				total: false,
				muted: true,
			},
			{ type: 'heading', id: 'not_counted', text: 'Not counted' },
			{
				type: 'line',
				id: 'reachable:Malorne Harness:2',
				label: `Malorne Harness${NBSP}2pc with Breastplate of Malorne`,
				value: "couldn't measure",
				total: false,
				muted: true,
			},
		]);
	});

	it('prints a bonus past the credited bonus as a signed figure like the receipt’s, and one within the noise in words', () => {
		const malorne4 = reachable('Malorne Harness', 4, ['Mantle of Malorne', 'Breastplate of Malorne', 'Greaves of Malorne']);
		const rows = setBonusPopoverText({
			subLine: 'hover_hint',
			kind: 'receipt',
			entries: [
				{ type: 'line', label: { kind: 'total' }, dps: 30.5 },
				{ type: 'heading', heading: 'not_counted' },
				{ type: 'line', label: malorne4, dps: -11.54, outcome: true, againstCreditedGear: true },
				{ type: 'line', label: malorne4, dps: undefined, outcome: true, againstCreditedGear: true, belowNoise: true },
			],
		});
		expect(rows.slice(2)).toEqual([
			{
				type: 'line',
				id: 'reachable:Malorne Harness:4',
				label: `Malorne Harness${NBSP}4pc with Mantle of Malorne, Breastplate of Malorne and Greaves of Malorne`,
				value: '-11.5',
				total: false,
				muted: true,
			},
			{
				type: 'line',
				id: 'reachable:Malorne Harness:4#2',
				label: `Malorne Harness${NBSP}4pc with Mantle of Malorne, Breastplate of Malorne and Greaves of Malorne`,
				value: 'too small to measure',
				total: false,
				muted: true,
			},
		]);
	});

	it.each([
		[
			reachable('Thunderheart Harness', 4, ['Thunderheart Pauldrons', 'Thunderheart Chestguard', 'Thunderheart Leggings'], [malorne2]),
			`Thunderheart Harness${NBSP}4pc with Thunderheart Pauldrons, Thunderheart Chestguard and Thunderheart Leggings, breaks Malorne Harness${NBSP}2pc`,
		],
		[
			reachable('Malorne Harness', 4, ['Mantle of Malorne', 'Breastplate of Malorne', 'Greaves of Malorne']),
			`Malorne Harness${NBSP}4pc with Mantle of Malorne, Breastplate of Malorne and Greaves of Malorne`,
		],
		[{ kind: 'screened', set: 'Nordrassil Harness', reason: 'outside-band' } as PopoverLabel, 'Nordrassil Harness set bonuses (screened out)'],
	])('prints %j', (label, text) => {
		expect(popoverLabelText(label)).toBe(text);
	});

	it.each([
		['outside-band', 'not measured'],
		['exact-zero', 'no effect in the sim'],
		['below-zero', 'a loss with its pieces'],
	] as const)('says what the screen found for a dropped set (%s), with no figure', (reason, value) => {
		const [row] = setBonusPopoverText({
			subLine: 'hover_hint',
			kind: 'receipt',
			entries: [{ type: 'line', label: { kind: 'screened', set: 'Burning Rage', reason }, dps: undefined }],
		});
		expect(row).toEqual({ type: 'line', id: 'screened:Burning Rage', label: 'Burning Rage set bonuses (screened out)', value, total: false, muted: true });
	});
});

describe('popoverLabelText', () => {
	const cases: Array<[PopoverLabel, string]> = [
		[{ kind: 'item_stats', bonus: lightbringer, unmeasuredBreaks: [] }, `Item stats + Lightbringer Battlegear${NBSP}4pc`],
		[{ kind: 'item_stats', unmeasuredBreaks: [crystalforge] }, `Item stats − Crystalforge Battlegear${NBSP}2pc`],
		[
			{ kind: 'item_stats', bonus: lightbringer, unmeasuredBreaks: [crystalforge] },
			`Item stats + Lightbringer Battlegear${NBSP}4pc − Crystalforge Battlegear${NBSP}2pc`,
		],
		[{ kind: 'breaks', broken: [crystalforge, lightbringer] }, `Breaks Crystalforge Battlegear${NBSP}2pc and Lightbringer Battlegear${NBSP}4pc`],
		[
			{ kind: 'pieces', form: 'increment', pieces: ['A', 'B', 'C'], threshold: 4, broken: [crystalforge] },
			`A, B and C (4pc, breaks Crystalforge Battlegear${NBSP}2pc)`,
		],
		[{ kind: 'item_alone', name: 'X', broken: [crystalforge] }, `X alone (breaks Crystalforge Battlegear${NBSP}2pc)`],
	];
	it.each(cases)('prints %j', (label, text) => {
		expect(popoverLabelText(label)).toBe(text);
	});
});

describe('popoverSections', () => {
	it('starts a new section at each heading and keeps the lines before the first heading in an untitled one', () => {
		const line = (label: string) => ({ type: 'line' as const, id: label, label, value: '+1.0', total: false });
		const sections = popoverSections([line('a'), { type: 'heading', id: 'set_potential', text: 'Set potential' }, line('b'), line('c')]);
		expect(sections).toEqual([
			{ id: 'lines', lines: [line('a')] },
			{ id: 'set_potential', heading: 'Set potential', lines: [line('b'), line('c')] },
		]);
	});

	it('gives a popover that opens on a heading no untitled section', () => {
		expect(popoverSections([{ type: 'heading', id: 'set_potential_outcomes', text: 'Outcomes' }])).toEqual([
			{ id: 'set_potential_outcomes', heading: 'Outcomes', lines: [] },
		]);
	});
});

describe('popoverLabelId', () => {
	it('names a line by the bonuses it is about', () => {
		expect(popoverLabelId({ kind: 'breaks', broken: [crystalforge, lightbringer] })).toBe('breaks:Crystalforge Battlegear:2+Lightbringer Battlegear:4');
	});

	it('numbers a second line about the same thing, so every row of a popover has its own id', () => {
		const breaks = { type: 'line' as const, label: { kind: 'breaks' as const, broken: [crystalforge] }, dps: -1 };
		const rows = setBonusPopoverText({
			subLine: 'hover_hint',
			kind: 'receipt',
			entries: [breaks, breaks, { type: 'line', label: { kind: 'total' }, dps: -2 }],
		});
		expect(rows.map(row => row.id)).toEqual(['breaks:Crystalforge Battlegear:2', 'breaks:Crystalforge Battlegear:2#2', 'total']);
	});
});
