import { ItemSlot } from '@generated/proto/common';
import { SimHostProvider } from '@sim/context/SimHostContext';
import { fakeHost } from '@testing/sim/fake_host';
import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';

import { ItemDetailCell } from './ItemDetailCell';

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
