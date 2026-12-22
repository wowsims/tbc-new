import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { BulkTalentsGrid, bulkTalentsText } from './BulkTalentsGrid';

vi.mock('@ui-kit/hooks/useActionId', () => ({
	useActionId: (actionId: { spellId: number }) => ({ iconUrl: `icon-${actionId.spellId}` }),
}));

const talent = (fancyName: string, spellIds: number[]) => ({ fancyName, spellIds, maxPoints: spellIds.length });
const config = [
	{ name: 'Arms', talents: [talent('Deflection', [101, 102, 103]), talent('Tactical Mastery', [201])] },
	{ name: 'Fury', talents: [talent('Cruelty', [301, 302])] },
] as never;

describe('BulkTalentsGrid', () => {
	it('shows each taken talent with the icon of the rank taken, and leaves out a tree with no points', () => {
		render(<BulkTalentsGrid config={config} talentsString="21" />);

		expect(screen.getAllByTestId('bulk-talents-grid-tree')).toHaveLength(1);
		const icons = screen.getAllByTestId('bulk-talents-grid-talent').map(item => (item.firstElementChild as HTMLElement).style.backgroundImage);
		expect(icons.map(image => image.replace(/['"]/g, ''))).toEqual(['url(icon-102)', 'url(icon-201)']);
		expect(bulkTalentsText({ config, talentsString: '21' })).toBe('Arms 3: Deflection 2/3, Tactical Mastery 1/1.');
	});
});
