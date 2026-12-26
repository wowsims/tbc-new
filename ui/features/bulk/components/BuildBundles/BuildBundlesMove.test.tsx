import { APLRotation } from '@generated/proto/apl';
import { BulkBuildBundle, BulkTalentRef, SavedSettings } from '@generated/proto/ui';
import { SimHostProvider } from '@sim/context/SimHostContext';
import { Stats } from '@sim/proto/stats';
import { compareGearSet, makeBulkCompareHost } from '@testing/storybook/fixtures/bulk-compare';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { BuildBundles } from './BuildBundles';

const move = vi.hoisted(() => vi.fn());
vi.mock('../../model/builds/bundles', async original => ({ ...(await original<object>()), moveBulkBundle: move }));

// Not ready, so the bundle on a gear set is hidden: the database that lists the gear sets has not loaded.
const bundle = (name: string, gearSet?: { name: string }) =>
	BulkBuildBundle.create({ name, checked: true, gearSet, talents: BulkTalentRef.create({ name: '' }) });
const bundles = [bundle('First'), bundle('Hidden', { name: 'Raid' }), bundle('Last')];

vi.mock('../../context/BulkBuildsContext', () => ({
	useBulkBuildsPlan: () => ({
		sources: {
			ready: false,
			current: {
				gear: compareGearSet(1),
				bonusStats: new Stats(),
				talentsString: '',
				rotation: APLRotation.create(),
				settings: SavedSettings.create(),
			},
			parts: { gearSets: [], unavailableGearSets: [], talents: [], rotations: [], character: [], consumables: [], buffs: [] },
			bundles,
			currentChecked: false,
		},
		sameAs: new Map(),
	}),
}));

describe('BuildBundles', () => {
	it('moves a bundle by its stored place when an earlier row is hidden', () => {
		const host = makeBulkCompareHost();
		render(
			<SimHostProvider host={host}>
				<BuildBundles />
			</SimHostProvider>,
		);
		expect(screen.getAllByTestId('bulk-bundle')).toHaveLength(2);

		const [first, last] = screen.getAllByRole('button', { name: 'bulk_tab.builds.bundles.move' });
		fireEvent.keyDown(last!, { key: 'ArrowUp' });
		fireEvent.keyDown(first!, { key: 'ArrowDown' });

		// Up lands before the first; down past the last row shown lands at the end of the stored list.
		expect(move.mock.calls.map(call => call.slice(1))).toEqual([
			[2, 0],
			[0, 3],
		]);
	});
});
