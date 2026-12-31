import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { CastItem, ResourceItem, RowItem, TickItem } from '../../../model/timeline/rotation';
import { RowItemView } from './RotationRow';

const mount = (item: RowItem, index = 3, iconUrl = 'bolt.png', cssName = 'mana') =>
	render(<RowItemView item={item} index={index} iconUrl={iconUrl} cssName={cssName} />).container.firstElementChild as HTMLElement;

const cast = (item: Partial<CastItem>) =>
	({ kind: 'cast', outcome: 'hit', cancelled: false, travelStart: null, travelDuration: null, stack: [], ...item }) as CastItem;

const vars = (element: HTMLElement) => ({ t: element.style.getPropertyValue('--t'), dur: element.style.getPropertyValue('--dur') });

describe('RowItemView', () => {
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
