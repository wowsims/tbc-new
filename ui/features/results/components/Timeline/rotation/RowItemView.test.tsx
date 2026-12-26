import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { AuraItem, CastItem, ResourceItem, RowItem, TickItem } from '../../../model/timeline/rotation';
import { RowItemView } from './RotationRow';

const mount = (item: RowItem, index = 3, iconUrl = 'bolt.png', cssName = 'mana') =>
	render(<RowItemView item={item} index={index} iconUrl={iconUrl} cssName={cssName} />).container.firstElementChild as HTMLElement;

const cast = (item: Partial<CastItem>) =>
	({ kind: 'cast', outcome: 'hit', cancelled: false, travelStart: null, travelDuration: null, stack: [], ...item }) as CastItem;

const vars = (element: HTMLElement) => ({ t: element.style.getPropertyValue('--t'), dur: element.style.getPropertyValue('--dur') });

describe('RowItemView', () => {
	it('draws a cast as a bar carrying its outcome, its span and the row’s icon', () => {
		const element = mount(cast({ start: 2, end: 3.5, outcome: 'crit' }));
		expect(element.dataset.outcome).toBe('crit');
		expect(vars(element)).toEqual({ t: '2', dur: '1.5' });
		expect(element.dataset.itemIndex).toBe('3');
		expect(element.querySelector<HTMLElement>('[data-testid="rotation-item-icon"]')!.style.backgroundImage).toContain('bolt.png');
		expect(element.querySelector<HTMLElement>('[data-testid="rotation-item-travel"]')!.hidden).toBe(true);
	});

	it('marks a cancelled cast and shows the travel leg when there is one', () => {
		const element = mount(cast({ start: 0, end: 1, outcome: 'none', cancelled: true, travelStart: 1, travelDuration: 0.4 }));
		expect(element.dataset.outcome).toBe('cancelled');
		const travel = element.querySelector<HTMLElement>('[data-testid="rotation-item-travel"]')!;
		expect(travel.hidden).toBe(false);
		expect(vars(travel)).toEqual({ t: '1', dur: '0.4' });
	});

	it('counts the casts a stack hides under its icon, and leaves a lone cast unmarked', () => {
		const stacked = (count: number) =>
			mount(cast({ start: 2, end: 2, stack: Array(count).fill({ damageDealtLogs: [] }) })).querySelector('[data-testid="rotation-item-stack-count"]');
		expect(stacked(3)!.textContent).toBe('3');
		expect(stacked(1)).toBeNull();
	});

	it('draws a tick as a mark at its own time, with no span', () => {
		const element = mount({ kind: 'tick', start: 7, end: 7, log: {} } as TickItem);
		expect(element.dataset.testid).toBe('rotation-item-tick');
		expect(vars(element)).toEqual({ t: '7', dur: '' });
	});

	// The marks are drawn always; the timeline's "Show versus bonuses" toggle hides them with CSS.
	it('marks a cast with a hit that took a versus bonus with a corner, and such a tick with a cap', () => {
		const versus = { mobType: 8, sources: [] };
		const corner = (damageDealtLogs: Array<object>) =>
			mount(cast({ start: 2, end: 3, stack: [{ damageDealtLogs }] as unknown as CastItem['stack'] })).querySelector('.ui-timeline-versus-corner');
		expect(corner([{}, { versus }])).not.toBeNull();
		expect(corner([{}])).toBeNull();

		const cap = (log: object) => mount({ kind: 'tick', start: 7, end: 7, log } as TickItem).querySelector('.ui-timeline-versus-cap');
		expect(cap({ versus })).not.toBeNull();
		expect(cap({})).toBeNull();
	});

	it('draws an aura as a span, with one block per stack segment', () => {
		const element = mount({
			kind: 'aura',
			start: 1,
			end: 5,
			sharesRowWithCast: true,
			stacks: [
				{ offset: 0, duration: 2, stacks: 3 },
				{ offset: 2, duration: 2, stacks: 5 },
			],
		} as AuraItem);
		expect(element.hasAttribute('data-shares-row')).toBe(true);
		const stacks = [...element.querySelectorAll<HTMLElement>('[data-testid="rotation-item-stacks"]')];
		expect(stacks.map(stack => stack.textContent)).toEqual(['3', '5']);
		expect(vars(stacks[1])).toEqual({ t: '2', dur: '2' });
	});

	it('draws a resource block in the row’s colour, filling it only when the row asks for a fill', () => {
		const numeric = mount({ kind: 'resource', start: 0, end: 2, display: 'number', fillPercent: 0, text: '42' } as ResourceItem);
		expect(numeric.dataset.testid).toBe('series-color');
		expect(numeric.classList.contains('mana')).toBe(true);
		expect(numeric.querySelector<HTMLElement>('[data-testid="rotation-item-resource-fill"]')!.hidden).toBe(true);
		expect(numeric.querySelector('[data-testid="rotation-item-resource-text"]')!.textContent).toBe('42');

		const filled = mount({ kind: 'resource', start: 0, end: 2, display: 'fill', fillPercent: 65, text: '65%' } as ResourceItem);
		const fill = filled.querySelector<HTMLElement>('[data-testid="rotation-item-resource-fill"]')!;
		expect(fill.hidden).toBe(false);
		expect(fill.style.getPropertyValue('--fill')).toBe('65');
	});
});
