import { ResourceType } from '@generated/proto/spell';
import type { ResourceGroupLog } from '@sim/proto/combat_log';
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ResourceTooltip } from './ResourceTooltip';

const log = (resourceType: ResourceType, over: Partial<ResourceGroupLog> = {}) =>
	({
		resourceType,
		timestamp: 12.345,
		valueBefore: 800,
		valueAfter: 500,
		logs: [
			{ valueBefore: 800, valueAfter: 500, actionId: { name: 'Fireball', iconUrl: 'fireball.png' } },
			{ valueBefore: 500, valueAfter: 700, actionId: { name: 'Evocation', iconUrl: '' } },
		],
		activeAuras: [{ actionId: { name: 'Arcane Power', iconUrl: 'ap.png' } }],
		...over,
	}) as unknown as ResourceGroupLog;

const mount = (resourceType: ResourceType, includeAuras = false) =>
	render(<ResourceTooltip log={log(resourceType)} maxValue={1000} includeAuras={includeAuras} />).container.firstElementChild as HTMLElement;

describe('ResourceTooltip', () => {
	it('shows mana as a share of the maximum and everything else as a plain number', () => {
		const mana = mount(ResourceType.ResourceTypeMana).querySelectorAll('[data-testid="timeline-tooltip-body-row"]');
		expect(mana[0].textContent).toContain('800.0 (80%)');
		expect(mana[1].textContent).toContain('500.0 (50%)');

		const rage = mount(ResourceType.ResourceTypeRage).querySelectorAll('[data-testid="timeline-tooltip-body-row"]');
		expect(rage[0].textContent).toContain('800.0');
		expect(rage[0].textContent).not.toContain('%');
	});

	it('signs each event by its direction', () => {
		const events = [...mount(ResourceType.ResourceTypeRage).querySelectorAll('[data-testid="timeline-mana-events"] li')];
		expect(events.map(event => event.querySelector('[data-testid="series-color"]')!.textContent)).toEqual(['-300.0', '+200.0']);
	});

	it('names its resource the way the stylesheet does, which is what colours its numbers', () => {
		expect(mount(ResourceType.ResourceTypeMana).dataset.resource).toBe('mana');
		expect(mount(ResourceType.ResourceTypeComboPoints).dataset.resource).toBe('combo-points');
	});

	it('lists the active auras only when asked, which the rotation’s own blocks are not', () => {
		expect(mount(ResourceType.ResourceTypeRage).textContent).not.toContain('Arcane Power');
		expect(mount(ResourceType.ResourceTypeRage, true).textContent).toContain('Arcane Power');
	});
});
