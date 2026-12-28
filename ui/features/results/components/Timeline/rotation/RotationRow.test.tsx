import { castItem, castRow } from '@testing/timeline_rotation';
import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { ContentRow } from '../../../model/timeline/rotation';
import { RotationRow } from './RotationRow';

vi.mock('./RotationRowIcon', () => ({
	RotationRowIcon: ({ tooltip }: { tooltip?: string }) => <a data-testid="rotation-row-icon" data-tooltip-kind={tooltip ?? 'none'} />,
}));

const ROW = castRow('cast:a', 'Fire Bolt', [castItem(0, 1)]);

const mount = (row: ContentRow, items: Array<number>) => render(<RotationRow row={row} items={items} onHide={() => {}} />);

describe('RotationRow', () => {
	it('resolves an aura row’s icon against the buff aura rather than the spell', () => {
		const aura = { ...ROW, kind: 'aura' } as ContentRow;
		expect(mount(aura, []).container.querySelector<HTMLElement>('[data-testid="rotation-row-icon"]')!.dataset.tooltipKind).toBe('buffAura');
		expect(mount(ROW, []).container.querySelector<HTMLElement>('[data-testid="rotation-row-icon"]')!.dataset.tooltipKind).toBe('spell');
	});
});
