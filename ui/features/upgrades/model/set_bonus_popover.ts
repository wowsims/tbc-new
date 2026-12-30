import type { Cutoff } from './engine/cutoff';
import type { RankedItem, Ranking, SetContext } from './engine/rank';
import { clearsSameGearNoise } from './engine/set-less-copies';
import {
	bonusGearUnmeasured,
	canBeCredited,
	crossingLabelCount,
	ownSwapBreaks,
	rankableSetPotential,
	setBonusSubLine,
	setCreditUnmeasured,
	setPotentialBreakdown,
	setPotentialIncrements,
} from './engine/set-potential';
import type { ScreenReason } from './engine/set-screen';
import { bonusKey } from './engine/set-value';
import type { SpecId } from './engine/types';
import { shownTenths, tenthsOf } from './shown_figure';

export type BonusRef = { setName: string; threshold: number };

export type PopoverLabel =
	| { kind: 'item_stats'; bonus?: BonusRef; unmeasuredBreaks: BonusRef[] }
	| { kind: 'breaks'; broken: BonusRef[] }
	| { kind: 'bonus'; set: string; threshold: number; worn: number }
	| { kind: 'pieces'; form: 'outcome' | 'increment'; pieces: string[]; threshold: number; broken: BonusRef[] }
	| { kind: 'item_alone'; name: string; broken: BonusRef[] }
	| { kind: 'reachable'; set: string; threshold: number; worn: number; pieces: string[]; broken: BonusRef[] }
	| { kind: 'screened'; set: string; reason: ScreenedReason }
	| { kind: 'noise'; set: string; threshold: number }
	| { kind: 'total' };

const SCREENED_REASONS = ['outside-band', 'exact-zero', 'below-zero'] as const satisfies readonly ScreenReason[];
export type ScreenedReason = (typeof SCREENED_REASONS)[number];

export type PopoverEntry =
	| { type: 'heading'; heading: 'set_potential' | 'set_potential_outcomes' | 'not_counted_off' | 'not_counted_no_gain' | 'not_counted' }
	| { type: 'line'; label: PopoverLabel; dps: number | undefined; marker?: true; outcome?: true; againstCreditedGear?: true; belowNoise?: true };

export type SetBonusPopoverContent = { subLine: 'hover_hint' | 'not_counted'; kind: 'receipt' | 'outcomes'; entries: PopoverEntry[] };

export type RankingContext = {
	ranking?: Pick<Ranking, 'cutoff' | 'brokenSetValues' | 'setScreen'>;
	wornItemIds?: readonly number[];
	specId?: SpecId;
	withSetPotential?: boolean;
};

type Line = { label: PopoverLabel; dps: number | undefined; marker?: boolean };

const shownValue = (v: number, cutoffDps: number | undefined): number => (shownTenths(v, cutoffDps) === tenthsOf(v) ? v : shownTenths(v, cutoffDps) / 10);

export function spreadTenths(values: readonly number[], target: number): number[] {
	const out = values.map(tenthsOf);
	const diff = target - out.reduce((a, b) => a + b, 0);
	if (diff === 0 || out.length === 0) return out;
	const rem = values.map((v, i) => v * 10 - out[i]!);
	const order = values.map((_, i) => i).sort((a, b) => (diff > 0 ? rem[b]! - rem[a]! : rem[a]! - rem[b]!));
	for (let k = 0; k < Math.abs(diff); k++) out[order[k % order.length]!]! += Math.sign(diff);
	return out;
}

const ref = (b: BonusRef): BonusRef => ({ setName: b.setName, threshold: b.threshold });
const line = (label: PopoverLabel, dps: number | undefined, marker?: boolean): PopoverEntry => ({
	type: 'line',
	label,
	dps,
	...(marker ? { marker: true as const } : {}),
});
const piecesLabel = (
	form: 'outcome' | 'increment',
	term: { pieces: ReadonlyArray<{ name: string }>; threshold: number; broken: readonly BonusRef[] },
): PopoverLabel => ({
	kind: 'pieces',
	form,
	pieces: term.pieces.map(p => p.name),
	threshold: term.threshold,
	broken: term.broken.map(ref),
});

type SetPotentialSection = { lines: Line[]; kind: 'unmeasured' | 'none' | 'increments' | 'outcomes'; creditedThreshold?: number };
const NO_SET_POTENTIAL: SetPotentialSection = { lines: [], kind: 'none' };

function potentialLines(ctx: SetContext, cutoff: Cutoff, credit: number): SetPotentialSection {
	const futureBonuses = [...(ctx.futureBonuses ?? [])].sort((a, b) => a.threshold - b.threshold);
	const bonusLabel = (threshold: number): PopoverLabel => ({ kind: 'bonus', set: ctx.setName, threshold, worn: ctx.piecesWornBefore });
	if (setCreditUnmeasured(ctx)) {
		return { lines: futureBonuses.filter(bonusGearUnmeasured).map(f => ({ label: bonusLabel(f.threshold), dps: undefined })), kind: 'unmeasured' };
	}
	if (credit === 0) return NO_SET_POTENTIAL;
	const increments = setPotentialIncrements(ctx, cutoff);
	if (increments !== null) {
		const lines = increments.flatMap((s): Line[] =>
			s.breaksLineDps === undefined || s.piecesLineDps === undefined
				? [{ label: piecesLabel('increment', s), dps: s.dps }]
				: [
						{ label: { kind: 'breaks', broken: s.broken.map(ref) }, dps: s.breaksLineDps },
						{ label: piecesLabel('increment', { ...s, broken: [] }), dps: s.piecesLineDps },
					],
		);
		return { lines, kind: 'increments', creditedThreshold: increments.at(-1)!.threshold };
	}
	const lines = setPotentialBreakdown(ctx, cutoff).terms.map(term => ({
		label: piecesLabel('outcome', term),
		dps: term.bonusGearDps,
		marker: term.isCredited,
	}));
	return { lines, kind: 'outcomes' };
}

function reachableLines(row: RankedItem, ctx: SetContext, cutoff: Cutoff, creditedThreshold?: number): PopoverEntry[] {
	const own = new Set((ctx.singleBreaks ?? []).map(bonusKey));
	const credited = creditedThreshold === undefined ? undefined : ctx.futureBonuses?.find(f => f.threshold === creditedThreshold);
	if (creditedThreshold !== undefined && credited?.bonusGearDps === undefined) return [];
	const reference = credited?.bonusGearDps ?? ctx.singleDeltaDps ?? row.deltaDps;
	return [...(ctx.futureBonuses ?? [])]
		.sort((a, b) => a.threshold - b.threshold)
		.filter(f => f.threshold > (creditedThreshold ?? 0) && canBeCredited(f, cutoff))
		.map((f): PopoverEntry => {
			const dps = f.bonusGearDps === undefined ? undefined : f.bonusGearDps - reference;
			const belowNoise =
				credited !== undefined &&
				dps !== undefined &&
				!clearsSameGearNoise(Math.abs(dps), Math.hypot(f.bonusGearSe ?? 0, credited.bonusGearSe ?? 0), cutoff);
			return {
				type: 'line',
				label: {
					kind: 'reachable',
					set: ctx.setName,
					threshold: f.threshold,
					worn: ctx.piecesWornBefore,
					pieces: (f.pieces ?? []).map(p => p.name),
					broken: (f.breaks ?? []).filter(b => !own.has(bonusKey(b))).map(ref),
				},
				dps: belowNoise ? undefined : dps,
				outcome: true,
				...(credited ? { againstCreditedGear: true as const } : {}),
				...(belowNoise ? { belowNoise: true as const } : {}),
			};
		});
}

function noiseLines(ctx: SetContext, cutoff: Cutoff): PopoverEntry[] {
	const futureBonuses = ctx.futureBonuses ?? [];
	if (futureBonuses.some(f => canBeCredited(f, cutoff))) return [];
	return futureBonuses
		.filter(f => f.belowNoise)
		.sort((a, b) => a.threshold - b.threshold)
		.map(f => line({ kind: 'noise', set: ctx.setName, threshold: f.threshold }, undefined));
}

function notCountedHeading(hasReachable: boolean, on: boolean): Extract<PopoverEntry, { type: 'heading' }>['heading'] {
	if (!hasReachable) return 'not_counted';
	return on ? 'not_counted_no_gain' : 'not_counted_off';
}

function screenedLine(ctx: SetContext, ranking: RankingContext['ranking']): PopoverEntry | null {
	const screen = ranking?.setScreen?.mode === 'on' ? ranking.setScreen.sets.find(s => s.setId === ctx.setId) : undefined;
	if (screen?.kept !== false) return null;
	const reason = SCREENED_REASONS.find(r => r === screen.reason) ?? 'outside-band';
	return line({ kind: 'screened', set: ctx.setName, reason }, undefined);
}

function outcomesEntries(row: RankedItem, ctx: SetContext, outcomes: readonly Line[], cutoffDps: number | undefined): PopoverEntry[] {
	const shift = row.deltaDps - (ctx.singleDeltaDps ?? row.deltaDps);
	return [
		{ type: 'heading', heading: 'set_potential_outcomes' },
		line({ kind: 'item_alone', name: row.name, broken: (ctx.singleBreaks ?? []).map(ref) }, shownValue(row.deltaDps, cutoffDps)),
		...outcomes.map(o => line(o.label, o.marker ? shownValue((o.dps ?? 0) + shift, cutoffDps) : (o.dps ?? 0) + shift, o.marker)),
	];
}

export function setBonusPopoverLines(row: RankedItem, context: RankingContext = {}): SetBonusPopoverContent | null {
	const ctx = row.setContext;
	const cutoff = context.ranking?.cutoff;
	const cutoffDps = cutoff?.absDps;
	const setPotentialOn = (context.withSetPotential ?? false) && cutoff !== undefined;
	const credit = setPotentialOn ? rankableSetPotential(row, cutoff) : 0;
	const ownBreaks =
		ctx || !context.ranking || !context.specId ? [] : ownSwapBreaks(row, context.ranking.brokenSetValues, context.wornItemIds, context.specId);
	if (!ctx && ownBreaks.length === 0) return null;

	const screened = ctx ? screenedLine(ctx, context.ranking) : null;
	const subLine = setBonusSubLine(ctx ?? { singleBreaks: ownBreaks }, setPotentialOn) ?? (screened ? 'hover_hint' : null);
	if (subLine === null) return null;

	const potential = ctx && setPotentialOn && (ctx.futureBonuses ?? []).length > 0 ? potentialLines(ctx, cutoff, credit) : NO_SET_POTENTIAL;
	if (ctx && potential.kind === 'outcomes') return { subLine, kind: 'outcomes', entries: outcomesEntries(row, ctx, potential.lines, cutoffDps) };

	const singleBreaks = ctx ? (ctx.singleBreaks ?? []) : ownBreaks;
	const measuredBreaks = singleBreaks.flatMap(b => (b.dps === undefined ? [] : [{ ...b, dps: b.dps }]));
	const unmeasuredBreaks = singleBreaks.filter(b => b.dps === undefined).map(ref);
	const crossing = crossingLabelCount(ctx);
	const bonus = ctx && crossing !== null ? { setName: ctx.setName, threshold: crossing } : undefined;
	const total = row.deltaDps + credit;
	const breakTenths = measuredBreaks.map(b => tenthsOf(-b.dps));
	const itemStatsTenths = shownTenths(row.deltaDps, cutoffDps) - breakTenths.reduce((a, b) => a + b, 0);

	const entries: PopoverEntry[] = [];
	if (bonus !== undefined || unmeasuredBreaks.length > 0 || itemStatsTenths !== shownTenths(total, cutoffDps)) {
		entries.push(line({ kind: 'item_stats', ...(bonus ? { bonus } : {}), unmeasuredBreaks }, itemStatsTenths / 10));
	}
	measuredBreaks.forEach((b, i) => entries.push(line({ kind: 'breaks', broken: [ref(b)] }, breakTenths[i]! / 10)));

	if (potential.kind !== 'none') entries.push({ type: 'heading', heading: 'set_potential' });
	if (potential.kind === 'unmeasured') {
		for (const l of potential.lines) entries.push(line(l.label, undefined));
	} else if (potential.kind === 'increments') {
		const shown = spreadTenths(
			potential.lines.map(l => l.dps ?? 0),
			shownTenths(total, cutoffDps) - shownTenths(row.deltaDps, cutoffDps),
		);
		potential.lines.forEach((l, i) => entries.push(line(l.label, shown[i]! / 10)));
	}

	const notCounted: PopoverEntry[] = [];
	if (ctx && cutoff !== undefined) {
		const pastCredited = setPotentialOn && potential.creditedThreshold !== undefined;
		const reachable = !setPotentialOn || potential.kind === 'none' || pastCredited ? reachableLines(row, ctx, cutoff, potential.creditedThreshold) : [];
		const section = [...reachable, ...(screened ? [screened] : []), ...noiseLines(ctx, cutoff)];
		if (section.length > 0)
			notCounted.push({ type: 'heading', heading: notCountedHeading(reachable.length > 0 && !pastCredited, setPotentialOn) }, ...section);
	}
	if (entries.length === 0 && notCounted.length === 0) return null;
	entries.push(line({ kind: 'total' }, shownValue(total, cutoffDps)), ...notCounted);
	return { subLine, kind: 'receipt', entries };
}
