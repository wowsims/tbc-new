import type { RunNote } from './disclosure';
import type { SimSlotName } from './pool';
import type { SetThreshold } from './set-value';

export function oneHandBlockedNotes(count: number): RunNote[] {
	if (count === 0) return [];
	return [
		{
			field: 'One-handed weapons',
			detail:
				count === 1
					? '1 one-handed weapon was not ranked, because you wear a two-handed weapon.'
					: `${count} one-handed weapons were not ranked, because you wear a two-handed weapon.`,
		},
	];
}

export function offHandBlockedNotes(count: number): RunNote[] {
	if (count === 0) return [];
	return [
		{
			field: 'Off-hand items',
			detail:
				count === 1
					? '1 off-hand item was not ranked, because you wear a two-handed weapon.'
					: `${count} off-hand items were not ranked, because you wear a two-handed weapon.`,
		},
	];
}

export type CandidateSkip = {
	kind: 'sim' | 'repair';
	itemId: number;
	name: string;
	slot: SimSlotName;
	reason: string;
};

export function candidateSkipNote(skip: CandidateSkip): RunNote {
	const where = `item ${skip.itemId}, slot ${skip.slot}`;
	const line = { field: skip.name, slot: skip.slot };
	return skip.kind === 'sim'
		? {
				...line,
				detail: `This item was not ranked in this slot, because its sim failed.\n${where}`,
				error: skip.reason,
			}
		: {
				...line,
				detail: `This item was not ranked in this slot, because no gem swap could turn your meta gem on with it equipped.\n${where}: ${skip.reason}`,
			};
}

export type SkipReason = { because: string; error?: string };

export const SET_BONUS_SKIP_REASONS = {
	simFailed: (error: string): SkipReason => ({
		because: 'its sim failed.',
		error,
	}),
	rowSimsFailed: (error: string): SkipReason => ({
		because: 'their sim failed.',
		error,
	}),
	metaOff: (repairMessage: string): SkipReason => ({
		because: `no gem swap could turn your meta gem on.\n${repairMessage}`,
	}),
	measuringSimsNotBuilt: {
		because: 'the sims that measure it could not be built.',
	} as SkipReason,
	notBuilt: (error: string): SkipReason => ({
		because: 'the sims that measure it could not be built.',
		error,
	}),
	rowsNotBuilt: (error: string): SkipReason => ({
		because: 'their sims could not be built.',
		error,
	}),
	bonusListNotBuilt: (error: string): SkipReason => ({
		because: "the check that lists the set's bonuses could not be built.",
		error,
	}),
	bonusListFailed: (error: string): SkipReason => ({
		because: "the sim could not list the set's bonuses.",
		error,
	}),
} as const;

const withError = (line: { field: string; detail: string }, error: string | undefined): RunNote => (error === undefined ? line : { ...line, error });

export type SetBonusSkip = {
	setName: string;
	threshold: SetThreshold;
	reason: SkipReason;
	onSomeRows?: true;
};

export function setBonusSkipNote(skip: SetBonusSkip): RunNote {
	return withError(
		{
			field: `${skip.setName} ${skip.threshold}-piece set bonus`,
			detail: `The ${skip.setName} ${skip.threshold}-piece set bonus was not measured${skip.onSomeRows ? ' on some rows' : ''}, because ${skip.reason.because}`,
		},
		skip.reason.error,
	);
}

export function setBonusCountsSkipNote(skip: { setName: string; reason: SkipReason }): RunNote {
	return withError(
		{
			field: `${skip.setName} set`,
			detail: `The ${skip.setName} set bonuses were not all measured, because ${skip.reason.because}`,
		},
		skip.reason.error,
	);
}

export function breakSplitSkipNote(skip: { setName: string; threshold: SetThreshold; error: string; notBuilt?: true }): RunNote {
	return {
		field: `${skip.setName} ${skip.threshold}-piece set bonus`,
		detail: `On some rows, the cost of breaking the ${skip.setName} ${skip.threshold}-piece set bonus was not measured apart from the pieces that break it, because their sim ${skip.notBuilt ? 'could not be built' : 'failed'}.`,
		error: skip.error,
	};
}

export type SetScreenSkip = {
	setName: string;
	error: string;
	notBuilt?: true;
};

export function setScreenSkipNote(skip: SetScreenSkip): RunNote {
	return {
		field: `${skip.setName} set`,
		detail: `The ${skip.setName} set was kept without the quick check that can skip it, because the check's sim ${skip.notBuilt ? 'could not be built' : 'failed'}.`,
		error: skip.error,
	};
}

export function wornSetSkipNote(skip: { setName: string; error: string; notBuilt?: true }): RunNote {
	return {
		field: `${skip.setName} set`,
		detail: `The value of the ${skip.setName} set on your gear was not fully measured, because its sim ${skip.notBuilt ? 'could not be built' : 'failed'}.`,
		error: skip.error,
	};
}

export function uniqueNotes(notes: readonly RunNote[]): RunNote[] {
	const placeOf = new Map<string, number>();
	const out: RunNote[] = [];
	for (const s of notes) {
		const key = `${s.field}|${s.slot ?? ''}|${s.detail.split('\n', 1)[0]}`;
		const at = placeOf.get(key);
		if (at === undefined) {
			placeOf.set(key, out.length);
			out.push(s);
		} else if (out[at]!.error === undefined && s.error !== undefined) {
			out[at] = s;
		}
	}
	return out;
}

export function hitCapUnknownNote(): RunNote {
	return {
		field: 'Meta gem swaps and the hit cap',
		detail:
			'If gems were swapped to turn your meta gem on, hit rating was ' +
			'treated as always useful, because this tab works out the hit cap ' +
			'only when every target is level 73.',
	};
}

export function hitCapFullWeightNote(): RunNote {
	return {
		field: 'Meta gem swaps and the hit cap',
		detail: 'If gems were swapped to turn your meta gem on, hit rating was ' + 'counted at full value, with no hit cap applied for this spec.',
	};
}

export function hitCapPerSpellTalentNote(talent: string): RunNote {
	return {
		field: 'Meta gem swaps and the hit cap',
		detail:
			'If gems were swapped to turn your meta gem on, hit rating was valued ' + `as if your ${talent} talent added no hit, so it may be valued too high.`,
	};
}
