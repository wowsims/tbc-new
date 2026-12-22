import { Spec } from '@generated/proto/common';
import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ENCHANT_NOTICES, ITEM_NOTICES } from './item_notices';

vi.mock('@sim/constants/missing_effects_auto_gen', () => ({
	MISSING_ITEM_EFFECTS: new Map([[1, ['Does a thing.', '']]]),
	MISSING_ENCHANT_EFFECTS: new Map([[2, ['Enchants a thing.']]]),
}));

describe('the item notice table', () => {
	it.each([
		['item', ITEM_NOTICES, 1, 'Does a thing.'],
		['enchant', ENCHANT_NOTICES, 2, 'Enchants a thing.'],
	] as const)('lists the tooltips a missing %s effect carries', (kind, table, id, tooltip) => {
		const { container } = render(<>{table.get(id)?.[Spec.SpecUnknown]}</>);

		expect(container.querySelector('p')?.textContent).toBe(`gear_tab.item_notices.missing_effect.${kind}_listed`);
		expect([...container.querySelectorAll('li')].map(item => item.textContent)).toEqual([tooltip]);
	});
});
