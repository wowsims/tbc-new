import { GemColor, ItemSlot } from '@generated/proto/common';
import { makeEquippedItem } from '@testing/storybook/fixtures/gear';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { getEmptySlotIconUrl } from '../../model/empty_slot_icons';
import { EquippedItemIcon } from './EquippedItemIcon';
import { GemSocket } from './GemSocket';

describe('EquippedItemIcon', () => {
	it('lays the sockets over the framed icon, whose own link opens the item', () => {
		const onOpen = vi.fn();
		const onOpenGem = vi.fn();
		const item = makeEquippedItem();
		render(
			<EquippedItemIcon
				slot={ItemSlot.ItemSlotHead}
				item={item}
				iconUrl="helm.jpg"
				href=""
				tooltip={{ 'data-wowhead': 'item=1' }}
				onOpen={onOpen}
				sockets={<GemSocket socketColor={GemColor.GemColorRed} gem={null} onActivate={onOpenGem} />}
			/>,
		);

		const icon = screen.getByTestId('item-picker-icon');
		expect(icon.style.backgroundImage).toContain('helm.jpg');
		expect(icon.dataset.wowhead).toBe('item=1');
		expect(icon.dataset.whtticon).toBe('false');
		expect(screen.getByTestId('item-picker-ilvl').textContent).toBe(item.ilvl.toString());
		expect(screen.getByTestId('item-picker-icon-wrapper').contains(screen.getByTestId('item-picker-sockets-container'))).toBe(true);

		fireEvent.click(icon);
		expect(onOpen).toHaveBeenCalledTimes(1);
		fireEvent.click(screen.getByTestId('gem-socket-container'));
		expect(onOpenGem).toHaveBeenCalledTimes(1);
		expect(onOpen).toHaveBeenCalledTimes(1);
	});

	it('shows the slot’s own art and no socket row when it holds nothing', () => {
		render(<EquippedItemIcon slot={ItemSlot.ItemSlotFeet} item={null} iconUrl="" href="" />);

		expect(screen.getByTestId('item-picker-icon').style.backgroundImage).toContain(getEmptySlotIconUrl(ItemSlot.ItemSlotFeet));
		expect(screen.queryByTestId('item-picker-sockets-container')).toBeNull();
	});
});
