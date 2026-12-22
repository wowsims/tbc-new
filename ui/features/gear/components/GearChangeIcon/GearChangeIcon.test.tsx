import { ItemSlot } from '@generated/proto/common';
import { SimHostProvider } from '@sim/context/SimHostContext';
import { createSimStore } from '@sim/state/sim_store';
import { fakeHost } from '@testing/sim/fake_host';
import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@sim/hooks/useActionId', () => ({ useActionId: () => ({ iconUrl: 'icon.png', name: 'Item', href: 'https://wowhead/item', ready: true }) }));
vi.mock('@sim/proto/action_id/tooltip_data', () => ({
	equippedItemWowheadTooltipData: () => Promise.resolve(''),
	actionIdWowheadTooltipData: () => Promise.resolve(''),
}));
vi.mock('../../model/empty_slot_icons', () => ({ getEmptySlotIconUrl: () => 'empty-slot.png' }));
vi.mock('@sim/proto/gems', () => ({ getEmptyGemSocketIconUrl: (color: number) => `socket-${color}.png` }));

const { GearChangeIcon } = await import('./GearChangeIcon');
const { enchantChanged, gearChangeSockets } = await import('./utils');

const host = fakeHost({ player: { sim: { store: createSimStore() } } });

const item = ({ gems = [], sockets = [] }: { gems?: Array<{ id: number; name: string } | null>; sockets?: number[] }) =>
	({
		gems,
		gemSockets: sockets,
		allSocketColors: () => sockets,
		asActionId: () => ({}),
	}) as any;

const renderIcon = (props: Parameters<typeof GearChangeIcon>[0]) =>
	render(
		<SimHostProvider host={host}>
			<GearChangeIcon {...props} />
		</SimHostProvider>,
	);

describe('GearChangeIcon', () => {
	it('renders the empty frame for a slot with no item', () => {
		const { container } = renderIcon({ slot: ItemSlot.ItemSlotHead });

		expect(container.querySelector('[data-testid="item-picker-icon-wrapper"]')?.getAttribute('style')).toContain('empty-slot.png');
		expect(container.querySelector('[data-testid="gear-change-icon-link"]')?.getAttribute('href')).toBeNull();
		expect(container.querySelectorAll('[data-testid="gem-socket-container"]')).toHaveLength(0);
	});

	it('paints the item icon, its wowhead link and the no-tooltip-icon marker', () => {
		const { container } = renderIcon({ slot: ItemSlot.ItemSlotHead, item: item({}) });

		expect(container.querySelector('[data-testid="item-picker-icon-wrapper"]')?.getAttribute('style')).toContain('icon.png');
		const link = container.querySelector('[data-testid="gear-change-icon-link"]')!;
		expect(link.getAttribute('href')).toBe('https://wowhead/item');
		expect(link.getAttribute('data-whtticon')).toBe('false');
	});

	it('draws the enchant marker when asked, marked once the enchant differs from the previous item’s', () => {
		// A copy of the enchant on each read, as an `EquippedItem` gives.
		const enchanted = (effectId: number) => ({
			...item({}),
			get enchant() {
				return { effectId, name: `Enchant ${effectId}` };
			},
		});
		const marker = (props: Partial<Parameters<typeof GearChangeIcon>[0]>) => {
			const { container } = renderIcon({ slot: ItemSlot.ItemSlotHead, item: enchanted(1), ...props });
			return container.querySelector('[data-testid="gear-change-icon-enchant"]');
		};

		expect(marker({})).toBeNull();
		expect(marker({ showEnchant: true, previousItem: enchanted(1) })!.hasAttribute('data-changed')).toBe(false);
		expect(marker({ showEnchant: true, previousItem: enchanted(2) })!.hasAttribute('data-changed')).toBe(true);
		expect(marker({ showEnchant: true, previousItem: item({}) })!.hasAttribute('data-changed')).toBe(true);
	});

	it('marks only the sockets whose gem moved', () => {
		const { container } = renderIcon({
			slot: ItemSlot.ItemSlotHead,
			item: item({
				gems: [
					{ id: 1, name: 'Bold' },
					{ id: 9, name: 'Delicate' },
				],
				sockets: [1, 2],
			}),
			previousItem: item({
				gems: [
					{ id: 1, name: 'Bold' },
					{ id: 2, name: 'Precise' },
				],
				sockets: [1, 2],
			}),
		});

		const sockets = [...container.querySelectorAll('[data-testid="gem-socket-container"]')];
		expect(sockets).toHaveLength(2);
		expect(sockets[0].hasAttribute('data-interactive')).toBe(false);
		expect(sockets[0].querySelector('svg[data-icon="circle-exclamation"]')).toBeNull();
		expect(sockets[1].hasAttribute('data-interactive')).toBe(true);
		expect(sockets[1].querySelector('svg[data-icon="circle-exclamation"]')).not.toBeNull();
		expect(sockets[1].getAttribute('data-tooltip-id')).toBeTruthy();
	});
});

describe('gearChangeSockets', () => {
	it('walks the previous item, so a slot that gained a socket does not report it changed', () => {
		const result = gearChangeSockets(
			item({
				gems: [
					{ id: 1, name: 'Bold' },
					{ id: 5, name: 'New' },
				],
				sockets: [1, 2],
			}),
			item({ gems: [{ id: 1, name: 'Bold' }], sockets: [1] }),
		);

		expect(result.map(entry => entry.changed)).toEqual([false, false]);
		expect(result.map(entry => entry.gemName)).toEqual(['Bold', 'New']);
	});

	it('reports nothing without a previous item', () => {
		expect(gearChangeSockets(item({ gems: [{ id: 1, name: 'Bold' }], sockets: [1] }), undefined).map(entry => entry.changed)).toEqual([false]);
	});

	it('reports an empty list when there is no item', () => {
		expect(gearChangeSockets(undefined, item({ gems: [], sockets: [1] }))).toEqual([]);
	});
});

describe('enchantChanged', () => {
	const withEnchant = (effectId?: number) => ({ ...item({}), enchant: effectId ? { effectId, name: `Enchant ${effectId}` } : null }) as any;

	it.each([
		['the same enchant', withEnchant(7), withEnchant(7), false],
		['no enchant before or after', withEnchant(), withEnchant(), false],
		['an enchant that differs from the previous item', withEnchant(8), withEnchant(7), true],
		['an enchant the previous item did not have', withEnchant(8), withEnchant(), true],
		['a removed enchant', withEnchant(), withEnchant(7), false],
		['no previous item', withEnchant(8), undefined, false],
		['no item', undefined, withEnchant(7), false],
	])('answers %s', (_, after, before, expected) => {
		expect(enchantChanged(after, before)).toBe(expected);
	});
});
