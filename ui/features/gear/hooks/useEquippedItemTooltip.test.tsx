import { SimHostProvider } from '@sim/context/SimHostContext';
import type { EquippedItem } from '@sim/proto/equipped_item';
import { Gear } from '@sim/proto/gear';
import { fakeHost } from '@testing/sim/fake_host';
import { makeEquippedItem } from '@testing/storybook/fixtures/gear';
import { render, waitFor } from '@testing-library/react';
import { expect, it } from 'vitest';

import { useEquippedItemTooltip } from './useEquippedItemTooltip';

const Probe = ({ item }: { item: EquippedItem | null }) => <a {...useEquippedItemTooltip(item)} />;

const anchorOf = (item: EquippedItem | null) =>
	render(
		<SimHostProvider host={fakeHost({ player: { getGear: () => new Gear({}) } })}>
			<Probe item={item} />
		</SimHostProvider>,
	).container.querySelector('a')!;

it('opens the item’s Wowhead tooltip, and none for an empty slot', async () => {
	const anchor = anchorOf(makeEquippedItem({ item: { id: 28830 } }));
	await waitFor(() => expect(anchor.dataset.wowhead).toContain('item=28830'));

	expect(anchorOf(null).hasAttribute('data-wowhead')).toBe(false);
});
