import '@i18n/config';

import { OpenSelectorModalContext } from '@features/gear/hooks/useSelectorModal';
import { ItemSlot } from '@generated/proto/common';
import { SimHostProvider } from '@sim/context/SimHostContext';
import type { Player } from '@sim/player/player';
import { ItemSwapGear } from '@sim/proto/gear';
import { createSimStore, patchKeyed, PLAYER_FIELDS, seedKeyed, zeroVersions } from '@sim/state/sim_store';
import { fakeHost } from '@testing/sim/fake_host';
import { act, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@sim/state/subscriptions', async () => (await import('@testing/sim/subscriptions')).mockSubscriptions());
vi.mock('@sim/hooks/useActionId', () => ({ useActionId: () => ({ iconUrl: '', name: '', href: '', ready: true }) }));
vi.mock('@features/inputs/components/ConnectedBooleanPicker', () => ({ ConnectedBooleanPicker: () => <div className="boolean-picker-root" /> }));

const { ItemSwapPicker } = await import('./ItemSwapPicker');

const SLOTS = [ItemSlot.ItemSlotMainHand, ItemSlot.ItemSlotOffHand, ItemSlot.ItemSlotTrinket1];

const setup = () => {
	const store = createSimStore();
	const storeKey = 0;
	seedKeyed(store, 'players', storeKey, { itemSwapEnabled: true, itemSwapGear: new ItemSwapGear({}), v: zeroVersions(PLAYER_FIELDS) } as never);
	const player = {
		storeKey,
		sim: { store },
		itemSwapSettings: { getEnableItemSwap: () => true, getItem: () => null },
	} as unknown as Player<any>;
	const host = fakeHost({ player });
	render(
		<SimHostProvider host={host}>
			<OpenSelectorModalContext value={vi.fn()}>
				<ItemSwapPicker itemSlots={SLOTS}>
					<div data-testid="swap-rows" />
				</ItemSwapPicker>
			</OpenSelectorModalContext>
		</SimHostProvider>,
	);
	const setEnabled = (next: boolean) => act(() => patchKeyed(store, 'players', storeKey, { itemSwapEnabled: next }, ['itemSwap']));
	return { setEnabled };
};

describe('ItemSwapPicker', () => {
	it('shows one icon per swap slot, and none while item swap is off', () => {
		const { setEnabled } = setup();
		expect(screen.getByTestId('item-swap-icon-grid').children).toHaveLength(SLOTS.length);

		setEnabled(false);
		expect(screen.queryByTestId('item-swap-icon-grid')).toBeNull();
	});

	it('keeps the extra rows mounted as item swap turns off and on', () => {
		const { setEnabled } = setup();
		const rows = screen.getByTestId('swap-rows');

		setEnabled(false);
		expect(screen.getByTestId('item-swap-box').hasAttribute('hidden')).toBe(true);
		expect(screen.getByTestId('swap-rows')).toBe(rows);

		setEnabled(true);
		expect(screen.getByTestId('item-swap-box').hasAttribute('hidden')).toBe(false);
		expect(screen.getByTestId('swap-rows')).toBe(rows);
	});
});
