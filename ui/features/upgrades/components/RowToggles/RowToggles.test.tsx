import { addBulkItems, hasBulkItem, seedBulkPickerGroups } from '@features/bulk/model/items';
import { loadEnglishBundles } from '@features/upgrades/testing/locales';
import { ItemSlot, ItemSpec } from '@generated/proto/common';
import { DatabaseFilters } from '@generated/proto/ui';
import { SimHostProvider } from '@sim/context/SimHostContext';
import { seedBulkSettings } from '@sim/settings/bulk_settings';
import { createSimStore, PLAYER_FIELDS, seedKeyed, zeroVersions } from '@sim/state/sim_store';
import { fakeHost } from '@sim/testing';
import { act, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { BatchToggle, FavoriteToggle } from '.';

vi.mock('@sim/proto/items', async () => ({
	...(await vi.importActual<typeof import('@sim/proto/items')>('@sim/proto/items')),
	getEligibleItemSlots: () => [ItemSlot.ItemSlotFinger1],
	canEquipItem: () => true,
}));
vi.mock('@sim/bulk/utils', async () => ({
	...(await vi.importActual<typeof import('@sim/bulk/utils')>('@sim/bulk/utils')),
	getBulkPlayerCanDualWield: () => false,
}));

loadEnglishBundles();

const STORE_KEY = 4;
const ITEM_ID = 32332;

const fakeEquippedItem = (id: number) => {
	const item = { id, item: { id, name: `Item ${id}`, unique: false }, _item: { id, name: `Item ${id}`, unique: false } };
	return { ...item, asSpec: () => ItemSpec.create({ id }), withDynamicStats: () => item };
};

const mount = (ui: ReactNode) => {
	const store = createSimStore();
	const sim = {
		store,
		isNative: false,
		db: { lookupItemSpec: (spec: ItemSpec) => fakeEquippedItem(spec.id) },
		getFilters: () => DatabaseFilters.clone(store.getState().sim.filters),
		setFilters: (next: DatabaseFilters) => store.setState(state => ({ sim: { ...state.sim, filters: DatabaseFilters.clone(next) } })),
	};
	const host = fakeHost({ sim, player: { sim, storeKey: STORE_KEY, getPlayerSpec: () => ({ friendlyName: 'test' }) } });
	seedKeyed(store, 'players', STORE_KEY, { gear: { getEquippedItem: () => null }, v: zeroVersions(PLAYER_FIELDS) } as never);
	seedBulkSettings(host.player);
	seedBulkPickerGroups(host.player);
	render(<SimHostProvider host={host}>{ui}</SimHostProvider>);
	return host;
};

const toggle = (name: string) => screen.getByRole('button', { name });
const pressed = (name: string) => toggle(name).getAttribute('aria-pressed');

describe('FavoriteToggle', () => {
	it('adds the item to the sim’s favorites and reads pressed, and a second click takes it out', () => {
		const host = mount(<FavoriteToggle itemId={ITEM_ID} />);
		expect(pressed('Favorite')).toBe('false');

		fireEvent.click(toggle('Favorite'));
		expect(host.sim.getFilters().favoriteItems).toEqual([ITEM_ID]);
		expect(pressed('Favorite')).toBe('true');
		expect(toggle('Favorite').title).toBe('Remove from favorites');

		fireEvent.click(toggle('Favorite'));
		expect(host.sim.getFilters().favoriteItems).toEqual([]);
		expect(pressed('Favorite')).toBe('false');
	});

	it('follows a favorite set elsewhere on the page', () => {
		const host = mount(<FavoriteToggle itemId={ITEM_ID} />);
		const next = host.sim.getFilters();
		next.favoriteItems = [ITEM_ID];
		act(() => host.sim.setFilters(next));
		expect(pressed('Favorite')).toBe('true');
	});
});

describe('BatchToggle', () => {
	it('adds the plain item to the Bulk list and reads pressed, and a second click removes it', () => {
		const host = mount(<BatchToggle itemId={ITEM_ID} />);
		const spec = ItemSpec.create({ id: ITEM_ID });
		expect(pressed('Batch sim')).toBe('false');

		fireEvent.click(toggle('Batch sim'));
		expect(hasBulkItem(host.player, spec)).toBe(true);
		expect(pressed('Batch sim')).toBe('true');
		expect(toggle('Batch sim').title).toBe('Remove from Batch Sim');

		fireEvent.click(toggle('Batch sim'));
		expect(hasBulkItem(host.player, spec)).toBe(false);
		expect(pressed('Batch sim')).toBe('false');
	});

	it('adds a random-suffix row with the suffix its row names, so Batch Sim sims the same item', () => {
		const OF_THE_TIGER = -14;
		const host = mount(<BatchToggle itemId={ITEM_ID} randomSuffix={OF_THE_TIGER} />);
		fireEvent.click(toggle('Batch sim'));
		expect(hasBulkItem(host.player, ItemSpec.create({ id: ITEM_ID, randomSuffix: OF_THE_TIGER }))).toBe(true);
		expect(hasBulkItem(host.player, ItemSpec.create({ id: ITEM_ID }))).toBe(false);
		expect(pressed('Batch sim')).toBe('true');
	});

	it('does not read a gemmed copy of the item in the Bulk list as this row’s, because a click could not remove it', () => {
		const host = mount(<BatchToggle itemId={ITEM_ID} />);
		addBulkItems(host.player, [ItemSpec.create({ id: ITEM_ID, gems: [24027] })], true);
		expect(pressed('Batch sim')).toBe('false');
	});
});
