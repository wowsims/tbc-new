import { ItemQuality, type ItemSpec } from '@generated/proto/common';
import { UIEnchant as Enchant, type UIItem as Item } from '@generated/proto/ui';
import { renderWithHost } from '@testing/react';
import { fireEvent } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import type { ItemData, ItemListType } from '../../types';
import { SelectorModalTabs } from '../../types';

// The batch seam is mocked: the row only asks whether the item is in the batch and calls one of two writes.
const batch = vi.hoisted(() => ({
	hasItem: vi.fn((_spec?: unknown) => false),
	addItem: vi.fn((_spec?: unknown) => undefined),
	removeItem: vi.fn((_spec?: unknown) => undefined),
}));

const store = vi.hoisted(() => {
	const listeners = new Set<() => void>();
	const state = {};
	return {
		subscribe: (callback: () => void) => {
			listeners.add(callback);
			return () => listeners.delete(callback);
		},
		getState: () => state,
		getInitialState: () => state,
		notify: () => listeners.forEach(listener => listener()),
	};
});

vi.mock('@sim/hooks/useActionId', () => ({
	useActionId: () => ({ iconUrl: 'icon-url.png', name: 'item-name', href: 'https://example.com/item', ready: true }),
}));
vi.mock('@sim/state/subscriptions', async () => (await import('@testing/sim/subscriptions')).mockSubscriptions(store.subscribe));
vi.mock('@features/bulk/model/gear/items', () => ({
	hasBulkItem: (_player: unknown, spec: ItemSpec) => batch.hasItem(spec),
	addBulkItem: (_player: unknown, spec: ItemSpec) => batch.addItem(spec),
	removeBulkItem: (_player: unknown, spec: ItemSpec) => batch.removeItem(spec),
}));
vi.mock('../../../../tracking/utils', () => ({ trackEvent: vi.fn() }));
vi.mock('./ItemSource', () => ({
	ItemSource: ({ item, faction }: { item: Pick<Item, 'id' | 'sources'>; faction?: number }) => (
		<div data-testid="item-source-marker" data-item-id={item.id} data-source-count={item.sources?.length} data-faction={faction} />
	),
}));
vi.mock('../GearPicker/ItemNoticeIcon', () => ({
	ItemNoticeIcon: ({ itemId, enchantId, additionalInfo }: { itemId?: number; enchantId?: number; additionalInfo?: ReactNode }) => (
		<div data-testid="item-notice-marker" data-item-id={itemId} data-enchant-id={enchantId} data-info={additionalInfo ? '' : undefined} />
	),
}));

vi.mock('../VersusChips', () => ({
	VersusChips: ({ item }: { item: Pick<Item, 'id'> }) => <div data-testid="versus-chips-marker" data-item-id={item.id} />,
}));

const { ItemListRow } = await import('./ItemListRow');
type ItemListRowProps = Parameters<typeof ItemListRow>[0];

const makeItemData = (overrides: Partial<ItemData<ItemListType, ReactNode>> = {}): ItemData<ItemListType, ReactNode> => ({
	item: { id: 1, ilvl: 0 } as Item,
	searchText: '',
	id: 1,
	actionId: {} as ItemData<ItemListType, ReactNode>['actionId'],
	quality: ItemQuality.ItemQualityEpic,
	phase: 1,
	ignoreEPFilter: false,
	nameDescription: '',
	onEquip: vi.fn(),
	name: 'Test Item',
	...overrides,
});

// A row on the enchants tab holds an enchant.
const makeEnchantData = (overrides: Partial<ItemData<ItemListType, ReactNode>> = {}) =>
	makeItemData({ item: Enchant.create({ effectId: 1 }) as unknown as ItemListType, ...overrides });

// A row's data for the tab: an enchant on the enchants tab, an item elsewhere.
const rowData = (label: SelectorModalTabs | undefined, overrides: Partial<ItemData<ItemListType, ReactNode>> = {}) =>
	(label === SelectorModalTabs.Enchants ? makeEnchantData : makeItemData)(overrides);

const renderRow = (
	overrides: Partial<ItemListRowProps> = {},
	batchOverrides: Partial<{ hasItem: ReturnType<typeof vi.fn>; addItem: ReturnType<typeof vi.fn>; removeItem: ReturnType<typeof vi.fn> }> = {},
) => {
	Object.assign(batch, { hasItem: vi.fn(() => false), addItem: vi.fn(), removeItem: vi.fn() }, batchOverrides);

	const props: ItemListRowProps = {
		itemData: rowData(overrides.label),
		label: SelectorModalTabs.Items,
		active: false,
		ep: { ep: 0, equippedEP: null },
		favourited: false,
		favouriteTooltipId: 'fav-tooltip',
		compareTooltipId: 'compare-tooltip',
		onEquip: vi.fn(),
		onToggleFavourite: vi.fn(),
		...overrides,
	};

	const { container, rerender } = renderWithHost(<ItemListRow {...props} />, { sim: { store }, player: {} });

	return {
		container,
		batch,
		props,
		rerender: (next: Partial<ItemListRowProps>) => rerender(<ItemListRow {...props} {...next} />),
	};
};

describe('ItemListRow', () => {
	it.each([
		['the enchants tab', SelectorModalTabs.Enchants],
		['the random suffix tab', SelectorModalTabs.RandomSuffixes],
	])('omits the level cell on %s', (_name, label) => {
		const { container } = renderRow({ label });
		expect(container.querySelector('[data-testid="selector-modal-list-item-ilvl-container"]')).toBeNull();
	});

	it.each([
		['prefers the itemData ilvl over the item ilvl', 500, 400, '500'],
		['falls back to the item ilvl when the itemData ilvl is unset', 0, 450, '450'],
	])('%s', (_name, ilvl, itemIlvl, shown) => {
		const { container } = renderRow({ itemData: makeItemData({ ilvl, item: { id: 1, ilvl: itemIlvl } as Item }) });
		expect(container.querySelector('[data-testid="selector-modal-list-item-ilvl-container"]')?.textContent).toBe(shown);
	});

	it('renders the source cell on the items and enchants tabs alone', () => {
		const sourceCell = '[data-testid="selector-modal-list-item-source-container"]';
		expect(renderRow({ label: SelectorModalTabs.Items }).container.querySelector(sourceCell)).not.toBeNull();
		expect(renderRow({ label: SelectorModalTabs.Enchants }).container.querySelector(sourceCell)).not.toBeNull();
		expect(renderRow({ label: SelectorModalTabs.Gem1 }).container.querySelector(sourceCell)).toBeNull();
		expect(renderRow({ label: SelectorModalTabs.RandomSuffixes }).container.querySelector(sourceCell)).toBeNull();
	});

	it('shows an enchant row the sources of the enchant, under its own item id', () => {
		const enchant = Enchant.create({
			effectId: 1900,
			itemId: 16252,
			sources: [{ source: { oneofKind: 'drop', drop: { zoneId: 28, npcId: 4494, difficulty: 0, otherName: '', category: '' } } }],
		});
		const { container } = renderRow({ label: SelectorModalTabs.Enchants, itemData: makeItemData({ id: 1900, item: enchant as unknown as ItemListType }) });
		const marker = container.querySelector('[data-testid="item-source-marker"]');

		expect(marker?.getAttribute('data-item-id')).toBe('16252');
		expect(marker?.getAttribute('data-source-count')).toBe('1');
	});

	it('shows an item row the sources of the item itself', () => {
		const item = { id: 7, ilvl: 0, sources: [{}, {}] } as unknown as Item;
		const { container } = renderRow({ label: SelectorModalTabs.Items, itemData: makeItemData({ id: 7, item: item as unknown as ItemListType }) });
		const marker = container.querySelector('[data-testid="item-source-marker"]');

		expect(marker?.getAttribute('data-item-id')).toBe('7');
		expect(marker?.getAttribute('data-source-count')).toBe('2');
	});

	// Suffix ids and item ids share one number space, so a suffix id read as an item id finds another item's notice.
	it.each([
		['by enchant id on the enchants tab', SelectorModalTabs.Enchants, 1894, null, '1894'],
		['by item id on the items tab', SelectorModalTabs.Items, 17182, '17182', null],
		['by item id on a gem tab', SelectorModalTabs.Gem2, 32409, '32409', null],
		['by neither id on the random suffix tab', SelectorModalTabs.RandomSuffixes, 13057, null, null],
	])('looks the notice up %s', (_name, label, id, itemId, enchantId) => {
		const { container } = renderRow({ label, itemData: rowData(label, { id }) });
		const notice = container.querySelector('[data-testid="item-notice-marker"]')!;
		expect(notice.getAttribute('data-item-id')).toBe(itemId);
		expect(notice.getAttribute('data-enchant-id')).toBe(enchantId);
	});

	it.each([
		['an item with random suffixes', SelectorModalTabs.Items, [1, 2], true],
		['an item without them', SelectorModalTabs.Items, [], false],
		['a row outside the items tab', SelectorModalTabs.RandomSuffixes, [1, 2], false],
	])('tells whether it equips with its best suffix on %s', (_name, label, randomSuffixOptions, info) => {
		const item = { id: 10267, ilvl: 0, randomSuffixOptions } as unknown as Item;
		const { container } = renderRow({ label, itemData: makeItemData({ item }) });
		expect(container.querySelector('[data-testid="item-notice-marker"]')!.hasAttribute('data-info')).toBe(info);
	});

	it('puts the versus chips of the listed item in the label cell, on the items tab only', () => {
		const chipsOn = (label: SelectorModalTabs) =>
			renderRow({ label, itemData: makeItemData({ id: 23206, item: { id: 23206, ilvl: 0 } as Item }) })
				.container.querySelector('[data-testid="selector-modal-list-label-cell"] [data-testid="versus-chips-marker"]')
				?.getAttribute('data-item-id');

		expect(chipsOn(SelectorModalTabs.Items)).toBe('23206');
		expect(chipsOn(SelectorModalTabs.Gem1)).toBeUndefined();
		expect(chipsOn(SelectorModalTabs.Enchants)).toBeUndefined();
	});
	it('reflects whether the item is already in the bulk batch', () => {
		const inBatch = renderRow({}, { hasItem: vi.fn(() => true) });
		expect(inBatch.container.querySelector('[data-testid="selector-modal-list-item-compare"]')?.getAttribute('data-in-batch')).toBe('true');

		const notInBatch = renderRow({}, { hasItem: vi.fn(() => false) });
		expect(notInBatch.container.querySelector('[data-testid="selector-modal-list-item-compare"]')?.getAttribute('data-in-batch')).toBe('false');
	});

	it('adds the item to the batch when absent, and removes it when present', () => {
		const notInBatch = renderRow({ itemData: makeItemData({ id: 7 }) }, { hasItem: vi.fn(() => false) });
		fireEvent.click(notInBatch.container.querySelector('[data-testid="selector-modal-list-item-compare"]')!);
		expect(notInBatch.batch.addItem).toHaveBeenCalledTimes(1);
		expect(notInBatch.batch.removeItem).not.toHaveBeenCalled();

		const inBatch = renderRow({ itemData: makeItemData({ id: 7 }) }, { hasItem: vi.fn(() => true) });
		fireEvent.click(inBatch.container.querySelector('[data-testid="selector-modal-list-item-compare"]')!);
		expect(inBatch.batch.removeItem).toHaveBeenCalledTimes(1);
		expect(inBatch.batch.addItem).not.toHaveBeenCalled();
	});

	it('re-reads the batch flag when a recycled row is handed a different item', () => {
		const { container, rerender } = renderRow({ itemData: makeItemData({ id: 1 }) }, { hasItem: vi.fn((spec: any) => spec.id === 2) });
		const compare = () => container.querySelector('[data-testid="selector-modal-list-item-compare"]')!;
		expect(compare().getAttribute('data-in-batch')).toBe('false');

		rerender({ itemData: makeItemData({ id: 2 }) });

		expect(compare().getAttribute('data-in-batch')).toBe('true');
	});

	it('acts on the item the recycled row now shows, not the one it showed before', () => {
		const { container, batch, rerender } = renderRow({ itemData: makeItemData({ id: 1 }) }, { hasItem: vi.fn((spec: any) => spec.id === 1) });

		rerender({ itemData: makeItemData({ id: 2 }) });
		fireEvent.click(container.querySelector('[data-testid="selector-modal-list-item-compare"]')!);

		expect(batch.addItem).toHaveBeenCalledTimes(1);
		expect(batch.removeItem).not.toHaveBeenCalled();
	});

	it('renders the compare container on the items tab alone', () => {
		const items = renderRow({ label: SelectorModalTabs.Items });
		expect(items.container.querySelector('[data-testid="selector-modal-list-item-compare"]')).not.toBeNull();

		const enchants = renderRow({ label: SelectorModalTabs.Enchants });
		expect(enchants.container.querySelector('[data-testid="selector-modal-list-item-compare"]')).toBeNull();
	});
});
