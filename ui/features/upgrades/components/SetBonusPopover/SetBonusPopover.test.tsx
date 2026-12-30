import { loadEnglishBundles } from '@features/upgrades/testing/locales';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { SetBonusPopoverContent } from '../../model/set_bonus_popover';
import { fixtureRow, RANKING_FIXTURE } from '../../testing/ranking_fixture';

vi.mock('../../model/engine/items', async importOriginal => ({
	...(await importOriginal<typeof import('../../model/engine/items')>()),
	getItem: () => ({ setId: null, setName: null }),
}));
vi.mock('../../../../shared/pointer', () => ({ hasTouch: vi.fn(() => false) }));

const { SetBonusPopover } = await import('./SetBonusPopover');
const { setBonusPopoverLines } = await import('../../model/set_bonus_popover');
const { hasTouch } = await import('../../../../shared/pointer');

loadEnglishBundles();

const FACEGUARD_POPOVER = setBonusPopoverLines(fixtureRow(10), { ranking: RANKING_FIXTURE });

const show = (popover: SetBonusPopoverContent | null, figure = '+4.4') => {
	if (!popover) throw new Error('the fixture row has no popover');
	render(
		<table>
			<tbody>
				<tr>
					<td>
						<SetBonusPopover content={popover}>{figure}</SetBonusPopover>
					</td>
				</tr>
			</tbody>
		</table>,
	);
	return screen.getByRole('button', { name: figure });
};

const hover = (trigger: HTMLElement) => {
	vi.useFakeTimers();
	fireEvent.pointerEnter(trigger);
	fireEvent.mouseEnter(trigger);
	fireEvent.mouseMove(trigger);
	act(() => vi.advanceTimersByTime(1000));
};
afterEach(() => {
	vi.useRealTimers();
	vi.mocked(hasTouch).mockReturnValue(false);
});

const popup = () => screen.getByRole('dialog', { name: 'Set-bonus breakdown' });
const popupLines = () =>
	within(popup())
		.getAllByRole('term')
		.map(term => `${term.textContent} ${term.nextElementSibling?.textContent}`);

describe('SetBonusPopover', () => {
	it.each([
		{ device: 'a touch screen', touch: true, marks: 1 },
		{ device: 'a screen with no touch', touch: false, marks: 0 },
	])('on $device, puts $marks mark(s) on the figure', ({ touch, marks }) => {
		vi.mocked(hasTouch).mockReturnValue(touch);
		const trigger = show(FACEGUARD_POPOVER);

		expect(within(trigger).queryAllByTestId('upgrades-set-bonus-mark')).toHaveLength(marks);
		expect(trigger.textContent).toBe('+4.4');
	});

	it('opens when the pointer rests on the figure', () => {
		const trigger = show(FACEGUARD_POPOVER);
		expect(screen.queryByRole('dialog')).toBeNull();

		hover(trigger);
		expect(popup()).toBeTruthy();
	});

	it('opens from the keyboard, because the figure is the popover’s button', () => {
		const trigger = show(FACEGUARD_POPOVER);
		trigger.focus();
		fireEvent.click(trigger);
		expect(popup()).toBeTruthy();
	});

	it('itemizes the figure: the item’s stats, the bonus its swap breaks, and the total', () => {
		hover(show(FACEGUARD_POPOVER));

		expect(popupLines()).toEqual(['Item stats +22.8', 'Breaks Crystalforge Battlegear 2pc -18.4', 'Total +4.4']);
		expect(screen.getByTestId('upgrades-set-bonus-popover-total').textContent).toBe('Total+4.4');
		const [term, value] = screen.getByTestId('upgrades-set-bonus-popover-total').children;
		expect([term, value].map(cell => cell?.hasAttribute('data-rule-above'))).toEqual([true, true]);
	});

	it('keeps the total marked when not-counted lines follow it', () => {
		const popover: SetBonusPopoverContent = {
			subLine: 'hover_hint',
			kind: 'receipt',
			entries: [
				{ type: 'line', label: { kind: 'total' }, dps: 26.3 },
				{ type: 'heading', heading: 'not_counted_off' },
				{
					type: 'line',
					label: { kind: 'reachable', set: 'Thunderheart Harness', threshold: 4, worn: 2, pieces: ['Thunderheart Pauldrons'], broken: [] },
					dps: 74.1,
					outcome: true,
				},
			],
		};
		hover(show(popover, '+26.3'));

		expect(within(popup()).getByText('Not counted (Set potential is off)')).toBeTruthy();
		expect(popupLines()).toEqual(['Total +26.3', 'Thunderheart Harness 4pc with Thunderheart Pauldrons 74.1 DPS more']);
		expect(screen.getAllByTestId('upgrades-set-bonus-popover-total').map(total => total.textContent)).toEqual(['Total+26.3']);
		const [totalTerm, totalValue] = screen.getByTestId('upgrades-set-bonus-popover-total').children;
		expect([totalTerm, totalValue].map(cell => cell?.hasAttribute('data-rule-above'))).toEqual([false, false]);
		const [total, reachable] = within(popup()).getAllByRole('term');
		expect([total, total?.nextElementSibling].map(cell => (cell as HTMLElement).dataset.muted)).toEqual([undefined, undefined]);
		expect([reachable, reachable?.nextElementSibling].map(cell => (cell as HTMLElement).dataset.muted)).toEqual(['', '']);
	});

	describe('opens right of the figure when the popup fits there, above it otherwise', () => {
		const withRoom = (trigger: HTMLElement, room: number) => {
			const right = window.innerWidth - room;
			trigger.getBoundingClientRect = () => DOMRect.fromRect({ x: right - 40, y: 100, width: 40, height: 20 });
		};
		const side = () => screen.getByTestId('sim-popover-positioner').getAttribute('data-side');

		it.each([
			{ when: 'right, with room for the widest popup', room: 600, opens: 'right' },
			{ when: 'above, when the widest popup would not fit to the right', room: 300, opens: 'top' },
			{ when: 'right, at exactly the room the widest popup needs past Base UI’s collision margin', room: 496, opens: 'right' },
			{ when: 'above, one pixel short of that room, where Base UI would flip a right-side popup to the left', room: 495, opens: 'top' },
		])('$when', ({ room, opens }) => {
			const trigger = show(FACEGUARD_POPOVER);
			withRoom(trigger, room);
			hover(trigger);
			expect(side()).toBe(opens);
		});

		it('measures from the keyboard too: right when opened with Enter and there is room', () => {
			const trigger = show(FACEGUARD_POPOVER);
			withRoom(trigger, 600);
			trigger.focus();
			fireEvent.click(trigger);
			expect(side()).toBe('right');
		});
	});

	it('marks the outcome a bonus-gear ranking row’s figure uses, and adds no total', () => {
		const popover: SetBonusPopoverContent = {
			subLine: 'hover_hint',
			kind: 'outcomes',
			entries: [
				{ type: 'heading', heading: 'set_potential_outcomes' },
				{ type: 'line', label: { kind: 'item_alone', name: 'Lightbringer Faceguard', broken: [] }, dps: 4.4 },
				{
					type: 'line',
					label: { kind: 'pieces', form: 'outcome', pieces: ['Lightbringer Chestguard'], threshold: 2, broken: [] },
					dps: 30.1,
					marker: true,
				},
			],
		};
		hover(show(popover));

		expect(within(popup()).getByText('Separate outcomes with this item, not added')).toBeTruthy();
		expect(popupLines()).toEqual(['Lightbringer Faceguard alone 4.4 DPS more', "With Lightbringer Chestguard (2pc)this row's figure 30.1 DPS more"]);
		expect(screen.queryByTestId('upgrades-set-bonus-popover-total')).toBeNull();
	});
});
