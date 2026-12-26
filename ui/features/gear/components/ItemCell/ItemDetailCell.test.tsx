import { ItemSlot, Spec } from '@generated/proto/common';
import { SimHostProvider } from '@sim/context/SimHostContext';
import { fakeHost } from '@testing/sim/fake_host';
import { makeGemmedHelm } from '@testing/storybook/fixtures/gear';
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { SelectorModalTabs } from '../../types';
import { ItemDetailCell } from './ItemDetailCell';

// The real one loads the item database to fill each icon.
vi.mock('@sim/hooks/useActionId', () => ({ useActionId: () => ({ iconUrl: '', name: '', href: '', ready: true }) }));

it('keeps an empty item-level badge and an empty sockets container in the icon of an empty slot', () => {
	render(
		<SimHostProvider host={fakeHost({})}>
			<ItemDetailCell slot={ItemSlot.ItemSlotHead} item={null} />
		</SimHostProvider>,
	);

	const icon = screen.getByTestId('item-picker-icon-wrapper');
	expect(icon.contains(screen.getByTestId('item-picker-sockets-container'))).toBe(true);
	expect(screen.getByTestId('item-picker-sockets-container').children).toHaveLength(0);
	expect(screen.getByTestId('item-picker-ilvl').textContent).toBe('');
});

// What the equipped item's tooltip reads from its wearer.
const wearer = { getSpec: () => Spec.SpecDpsWarrior, getLevel: () => 70, getGear: () => ({ asArray: () => [] }) };

it('opens the selector on the gem tab of the socket clicked', () => {
	const onOpen = vi.fn();
	render(
		<SimHostProvider host={fakeHost({ player: wearer })}>
			<ItemDetailCell slot={ItemSlot.ItemSlotHead} item={makeGemmedHelm()} onOpen={onOpen} />
		</SimHostProvider>,
	);

	fireEvent.click(screen.getByTestId('item-picker-sockets-container').children[1]);

	expect(onOpen.mock.calls).toEqual([[SelectorModalTabs.Gem2]]);
});
