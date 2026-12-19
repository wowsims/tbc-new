import { loadEnglishBundles } from '@features/upgrades/testing/locales';
import { ItemQuality } from '@generated/proto/common';
import { render, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { RankedItem } from '../../model/engine/rank';
import { type GearSetOption, type RowBadge, rowBadgeIndex } from '../../model/settings_pool';
import { fixtureRow } from '../../testing/ranking_fixture';

vi.mock('@ui-kit/hooks/useActionId', () => ({ useActionId: () => ({ iconUrl: '', name: '', href: '', ready: true }) }));

const { ItemNameCell } = await import('./ItemNameCell');

loadEnglishBundles();

const set = (key: string, name: string, phase: number | undefined, itemIds: number[]): GearSetOption => ({
	key,
	name,
	label: name,
	phase,
	kind: phase === undefined ? 'saved' : 'preset',
	itemIds,
	inPoolCount: itemIds.length,
});

const badgesOf = (row: RankedItem, gearSetBadges: readonly RowBadge[], bisHeadings: readonly string[] = []) => {
	const { container } = render(
		<table>
			<tbody>
				<tr>
					<ItemNameCell row={row} quality={ItemQuality.ItemQualityEpic} gearSetBadges={gearSetBadges} bisHeadings={bisHeadings} />
				</tr>
			</tbody>
		</table>,
	);
	return within(container)
		.queryAllByTestId('upgrades-row-badge')
		.map(badge => badge.textContent);
};

const torch = fixtureRow(0);

describe('ItemNameCell badges', () => {
	it('shows one badge per selected gear set that holds the item, in place of the BiS tag', () => {
		const gearSetBadgesOf = rowBadgeIndex([set('preset:3:P3', 'P3', 3, [torch.itemId]), set('saved:Mine', 'Mine', undefined, [torch.itemId])]);
		expect(badgesOf(torch, gearSetBadgesOf(torch.itemId))).toEqual(['P3', 'Mine']);
	});

	it('puts the phase in front when two selected gear sets share a name', () => {
		const gearSetBadgesOf = rowBadgeIndex([set('preset:2:BiS', 'BiS', 2, [torch.itemId]), set('preset:3:BiS', 'BiS', 3, [torch.itemId])]);
		expect(badgesOf(torch, gearSetBadgesOf(torch.itemId))).toEqual(['P2 BiS', 'P3 BiS']);
	});

	it('keeps the pool’s own BiS badge on a row in no selected gear set', () => {
		expect(badgesOf(torch, [])).toEqual(['BiS']);
		expect(badgesOf(fixtureRow(1), [])).toEqual([]);
	});

	it('names each heading of the BiS gear sets that hold a row in no selected gear set', () => {
		expect(badgesOf(torch, [], ['Fury'])).toEqual(['BiS (Fury)']);
		expect(badgesOf(torch, [], ['Fury', 'Arms'])).toEqual(['BiS (Fury)', 'BiS (Arms)']);
		expect(badgesOf(fixtureRow(1), [], ['Fury'])).toEqual([]);
	});
});
