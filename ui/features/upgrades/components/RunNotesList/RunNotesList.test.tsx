import { loadEnglishBundles } from '@features/upgrades/testing/locales';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { notesFromMetaRepair } from '../../model/engine/disclosure';
import {
	breakSplitSkipNote,
	candidateSkipNote,
	hitCapFullWeightNote,
	hitCapPerSpellTalentNote,
	hitCapUnknownNote,
	offHandBlockedNotes,
	oneHandBlockedNotes,
	SET_BONUS_SKIP_REASONS,
	setBonusCountsSkipNote,
	setBonusSkipNote,
	setScreenSkipNote,
	uniqueNotes,
	wornSetSkipNote,
} from '../../model/engine/run-notes';
import { RANKING_FIXTURE } from '../../testing/ranking_fixture';
import { RunNotesList } from './RunNotesList';

loadEnglishBundles({ character: true });

const terms = () =>
	within(screen.getByTestId('upgrades-run-notes'))
		.getAllByRole('term')
		.map(term => term.textContent);
const cells = () =>
	within(screen.getByTestId('upgrades-run-notes'))
		.getAllByRole('definition')
		.map(definition => definition.textContent);

describe('RunNotesList', () => {
	it('lists each left-out item with the first line of the reason the engine gave', () => {
		render(<RunNotesList notes={RANKING_FIXTURE.substitutions} />);

		expect(screen.getByText(`Items left out and other notes (${RANKING_FIXTURE.substitutions.length})`)).toBeTruthy();
		expect(terms()).toEqual(['Warglaive of Azzinoth (Main Hand)']);
		expect(cells()).toEqual(['This item was not ranked in this slot, because its sim failed.']);
	});

	it("shows only the tab's sentence, in every state of the failed call's error", () => {
		const sentence = 'The Justicar Battlegear 2-piece set bonus was not measured, because its sim failed.';
		const line = (error?: string) => ({ field: 'Justicar Battlegear 2-piece set bonus', detail: sentence, ...(error === undefined ? {} : { error }) });
		const errors = [
			'HTTP 500 from /raidSimAsync: injected failure',
			`HTTP 500 from /raidSimAsync: ${'x'.repeat(300)}`,
			'panic: boom\nStack Trace:\ngoroutine 7 [running]:',
			'panic: boom\\ngoroutine 7',
			'',
			undefined,
		];
		for (const error of errors) {
			const { unmount } = render(<RunNotesList notes={[line(error)]} />);
			expect(cells()).toEqual([sentence]);
			unmount();
		}
	});

	it('cuts a trace whose line breaks are written out as backslash-n', () => {
		render(<RunNotesList notes={[{ field: 'candidate 30900', detail: 'sim panicked: index out of range\\ngoroutine 1 [running]:\\nmain.go:12' }]} />);
		expect(cells()).toEqual(['sim panicked: index out of range']);
	});

	it("shows a failed sim's line once when only the stack trace differs between the sims", () => {
		const failed = (goroutine: number) =>
			setBonusSkipNote({
				setName: 'Justicar Battlegear',
				threshold: 4,
				reason: SET_BONUS_SKIP_REASONS.rowSimsFailed(`interface conversion: panic\nStack Trace:\ngoroutine ${goroutine} [running]:`),
				onSomeRows: true,
			});
		render(<RunNotesList notes={uniqueNotes([failed(41), failed(57)])} />);
		expect(cells()).toEqual(['The Justicar Battlegear 4-piece set bonus was not measured on some rows, because their sim failed.']);
	});

	it("keeps a failed call's error when an earlier line with the same sentence has none", () => {
		const setBonus = { setName: 'Justicar Battlegear', threshold: 4 as const };
		const noError = setBonusSkipNote({ ...setBonus, reason: SET_BONUS_SKIP_REASONS.measuringSimsNotBuilt });
		const withError = setBonusSkipNote({ ...setBonus, reason: SET_BONUS_SKIP_REASONS.notBuilt('the request database has no row for item 30987') });
		const other = hitCapUnknownNote();
		expect(uniqueNotes([noError, other, withError])).toEqual([withError, other]);
		expect(uniqueNotes([withError, other, noError])).toEqual([withError, other]);
	});

	it('shows every engine line as one plain sentence', () => {
		const ring = { itemId: 29283, name: 'Violet Signet of the Master Assassin', reason: 'panic: runtime error' };
		const setBonus = { setName: 'Justicar Battlegear', threshold: 4 as const };
		render(
			<RunNotesList
				notes={[
					...notesFromMetaRepair([{ itemId: 30987, itemIndex: 0, socketIndex: 1, from: 24027, to: 24054 }]),
					hitCapUnknownNote(),
					hitCapFullWeightNote(),
					hitCapPerSpellTalentNote('Suppression'),
					...oneHandBlockedNotes(2),
					...offHandBlockedNotes(1),
					candidateSkipNote({ ...ring, kind: 'sim', slot: 'finger1' }),
					candidateSkipNote({ ...ring, kind: 'sim', slot: 'finger2' }),
					candidateSkipNote({
						kind: 'repair',
						itemId: 32461,
						name: 'Furious Gizmatic Goggles',
						slot: 'head',
						reason: 'no gem layout activates meta 32409',
					}),
					setBonusSkipNote({ ...setBonus, reason: SET_BONUS_SKIP_REASONS.simFailed('sim error: boom') }),
					setBonusSkipNote({ ...setBonus, reason: SET_BONUS_SKIP_REASONS.metaOff('no gem layout activates meta 32409') }),
					setBonusSkipNote({ ...setBonus, reason: SET_BONUS_SKIP_REASONS.rowSimsFailed('sim error: boom'), onSomeRows: true }),
					breakSplitSkipNote({ ...setBonus, error: 'sim error: boom' }),
					setBonusSkipNote({ ...setBonus, reason: SET_BONUS_SKIP_REASONS.measuringSimsNotBuilt }),
					setScreenSkipNote({ setName: 'Justicar Battlegear', error: 'sim error: boom' }),
					wornSetSkipNote({ setName: 'Justicar Battlegear', error: 'sim error: boom' }),
					setBonusCountsSkipNote({ setName: 'Justicar Battlegear', reason: SET_BONUS_SKIP_REASONS.bonusListFailed('computeStats error: boom') }),
					setBonusCountsSkipNote({
						setName: 'Justicar Battlegear',
						reason: SET_BONUS_SKIP_REASONS.metaOff('no gem layout activates meta 32409'),
					}),
					setBonusSkipNote({ ...setBonus, reason: SET_BONUS_SKIP_REASONS.notBuilt('the request database has no row for item 30987') }),
					setScreenSkipNote({ setName: 'Justicar Battlegear', error: 'the request database has no row for item 30987', notBuilt: true }),
					setBonusSkipNote({
						...setBonus,
						reason: SET_BONUS_SKIP_REASONS.rowsNotBuilt('the request database has no row for item 30987'),
						onSomeRows: true,
					}),
					breakSplitSkipNote({ ...setBonus, error: 'the request database has no row for item 30987', notBuilt: true }),
					wornSetSkipNote({ setName: 'Justicar Battlegear', error: 'the request database has no row for item 30987', notBuilt: true }),
					setBonusCountsSkipNote({
						setName: 'Justicar Battlegear',
						reason: SET_BONUS_SKIP_REASONS.bonusListNotBuilt('the request database has no row for item 30987'),
					}),
				]}
			/>,
		);
		expect(terms()).toEqual([
			'Meta gem',
			'Meta gem swaps and the hit cap',
			'Meta gem swaps and the hit cap',
			'Meta gem swaps and the hit cap',
			'One-handed weapons',
			'Off-hand items',
			'Violet Signet of the Master Assassin (Ring 1)',
			'Violet Signet of the Master Assassin (Ring 2)',
			'Furious Gizmatic Goggles (Head)',
			'Justicar Battlegear 4-piece set bonus',
			'Justicar Battlegear 4-piece set bonus',
			'Justicar Battlegear 4-piece set bonus',
			'Justicar Battlegear 4-piece set bonus',
			'Justicar Battlegear 4-piece set bonus',
			'Justicar Battlegear set',
			'Justicar Battlegear set',
			'Justicar Battlegear set',
			'Justicar Battlegear set',
			'Justicar Battlegear 4-piece set bonus',
			'Justicar Battlegear set',
			'Justicar Battlegear 4-piece set bonus',
			'Justicar Battlegear 4-piece set bonus',
			'Justicar Battlegear set',
			'Justicar Battlegear set',
		]);
		expect(cells()).toEqual([
			'Your meta gem was not active, so the ranking swapped 1 gem in its own copy of your gear to turn it on; your gear itself was not changed.',
			'If gems were swapped to turn your meta gem on, hit rating was treated as always useful, because this tab works out the hit cap only when every target is level 73.',
			'If gems were swapped to turn your meta gem on, hit rating was counted at full value, with no hit cap applied for this spec.',
			'If gems were swapped to turn your meta gem on, hit rating was valued as if your Suppression talent added no hit, so it may be valued too high.',
			'2 one-handed weapons were not ranked, because you wear a two-handed weapon.',
			'1 off-hand item was not ranked, because you wear a two-handed weapon.',
			'This item was not ranked in this slot, because its sim failed.',
			'This item was not ranked in this slot, because its sim failed.',
			'This item was not ranked in this slot, because no gem swap could turn your meta gem on with it equipped.',
			'The Justicar Battlegear 4-piece set bonus was not measured, because its sim failed.',
			'The Justicar Battlegear 4-piece set bonus was not measured, because no gem swap could turn your meta gem on.',
			'The Justicar Battlegear 4-piece set bonus was not measured on some rows, because their sim failed.',
			'On some rows, the cost of breaking the Justicar Battlegear 4-piece set bonus was not measured apart from the pieces that break it, because their sim failed.',
			'The Justicar Battlegear 4-piece set bonus was not measured, because the sims that measure it could not be built.',
			"The Justicar Battlegear set was kept without the quick check that can skip it, because the check's sim failed.",
			'The value of the Justicar Battlegear set on your gear was not fully measured, because its sim failed.',
			"The Justicar Battlegear set bonuses were not all measured, because the sim could not list the set's bonuses.",
			'The Justicar Battlegear set bonuses were not all measured, because no gem swap could turn your meta gem on.',
			'The Justicar Battlegear 4-piece set bonus was not measured, because the sims that measure it could not be built.',
			"The Justicar Battlegear set was kept without the quick check that can skip it, because the check's sim could not be built.",
			'The Justicar Battlegear 4-piece set bonus was not measured on some rows, because their sims could not be built.',
			'On some rows, the cost of breaking the Justicar Battlegear 4-piece set bonus was not measured apart from the pieces that break it, because their sim could not be built.',
			'The value of the Justicar Battlegear set on your gear was not fully measured, because its sim could not be built.',
			"The Justicar Battlegear set bonuses were not all measured, because the check that lists the set's bonuses could not be built.",
		]);
		expect([...terms(), ...cells()].join(' ')).not.toMatch(/\d{4,}|\bEP\b|repair|candidate|priced|\bpool\b|worker died|panic|unlisted|console|boom/i);
	});
});
