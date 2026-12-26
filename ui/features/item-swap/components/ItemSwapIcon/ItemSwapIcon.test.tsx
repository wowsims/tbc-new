import { OpenSelectorModalContext } from '@features/gear/hooks/useSelectorModal';
import type { GearData } from '@features/gear/types';
import { GemColor, ItemSlot } from '@generated/proto/common';
import { SimHostProvider } from '@sim/context/SimHostContext';
import type { Player } from '@sim/player/player';
import type { EquippedItem } from '@sim/proto/equipped_item';
import { ItemSwapGear } from '@sim/proto/gear';
import { createSimStore, PLAYER_FIELDS, seedKeyed, type SimStore, zeroVersions } from '@sim/state/sim_store';
import { fakeHost } from '@testing/sim/fake_host';
import { render, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const trackReleases = (store: SimStore) => {
	const releases: Array<ReturnType<typeof vi.fn>> = [];
	const real = store.subscribe.bind(store) as (...args: Array<unknown>) => () => void;
	vi.spyOn(store, 'subscribe').mockImplementation(((...args: Array<unknown>) => {
		const release = vi.fn(real(...args));
		releases.push(release);
		return release;
	}) as unknown as SimStore['subscribe']);
	return releases;
};

vi.mock('@sim/hooks/useActionId', () => ({
	useActionId: (actionId?: { itemId: number }) =>
		actionId
			? { iconUrl: `icon-${actionId.itemId}.jpg`, name: `Item ${actionId.itemId}`, href: `https://wowhead.test/item=${actionId.itemId}`, ready: true }
			: { iconUrl: '', name: '', href: '', ready: true },
}));

const tooltip = { settles: [] as Array<(url: string) => void> };
vi.mock('@sim/proto/action_id/tooltip_data', () => ({
	equippedItemWowheadTooltipData: () => new Promise<string>(resolve => tooltip.settles.push(resolve)),
}));

const { ItemSwapIcon } = await import('./ItemSwapIcon');

const SLOTS = [ItemSlot.ItemSlotMainHand, ItemSlot.ItemSlotOffHand, ItemSlot.ItemSlotTrinket1, ItemSlot.ItemSlotTrinket2];

const equippedItem = (itemId: number, ilvl = 63, socketColors: GemColor[] = []) =>
	({
		id: itemId,
		ilvl,
		asActionId: () => ({ itemId }),
		// The selector modal reads a swap item through the same decorators the gear picker uses, so the
		// double has to answer them or `createItemSwapGearData` throws.
		withDynamicStats() {
			return this;
		},
		allSocketColors: () => socketColors,
		gems: socketColors.map(() => null),
	}) as unknown as EquippedItem;

const setup = (swap: Map<ItemSlot, EquippedItem> = new Map(), slots: ItemSlot[] = SLOTS) => {
	const equipItem = vi.fn();
	const openTab = vi.fn();
	const store = createSimStore();
	const releases = trackReleases(store);
	const storeKey = 0;
	seedKeyed(store, 'players', storeKey, {
		itemSwapGear: new ItemSwapGear(Object.fromEntries(swap)),
		v: zeroVersions(PLAYER_FIELDS),
	} as never);
	const player = {
		storeKey,
		sim: { store },
		itemSwapSettings: { getItem: (slot: ItemSlot) => swap.get(slot) ?? null, equipItem },
	} as unknown as Player<any>;
	const host = fakeHost({ player });
	const view = render(
		<SimHostProvider host={host}>
			<OpenSelectorModalContext value={openTab}>
				{slots.map(slot => (
					<ItemSwapIcon key={slot} slot={slot} />
				))}
			</OpenSelectorModalContext>
		</SimHostProvider>,
	);
	return { view, equipItem, openTab, releases };
};

const icons = (container: Element) => [
	...container.querySelectorAll<HTMLAnchorElement>('[data-testid="item-picker-icon-wrapper"] > a[data-testid="item-picker-icon"]'),
];
const ilvlOf = (anchor: Element) => anchor.parentElement!.querySelector('[data-testid="item-picker-ilvl"]')!.textContent;

beforeEach(() => {
	tooltip.settles.length = 0;
});

describe('ItemSwapIcon', () => {
	it('draws a filled slot with its item level and links it to the item, and leaves an empty slot without one', () => {
		const { view } = setup(new Map([[ItemSlot.ItemSlotMainHand, equippedItem(1234, 63)]]));

		const [mainHand, offHand] = icons(view.container);
		expect([ilvlOf(mainHand), ilvlOf(offHand)]).toEqual(['63', '']);
		expect(mainHand.getAttribute('href')).toBe('https://wowhead.test/item=1234');
		expect(mainHand.style.backgroundImage).toContain('icon-1234.jpg');
	});

	it('opens the Wowhead tooltip of the item with its own icon, and none on an empty slot', async () => {
		const { view } = setup(new Map([[ItemSlot.ItemSlotMainHand, equippedItem(1234)]]));
		expect(tooltip.settles).toHaveLength(1);

		tooltip.settles[0]('item=1234');
		await waitFor(() => expect(icons(view.container)[0].dataset.wowhead).toBe('item=1234'));
		expect(icons(view.container).map(icon => icon.dataset.whtticon)).toEqual(['false', undefined, undefined, undefined]);
	});

	it("draws the item's sockets beside the icon link, not inside it", () => {
		const { view } = setup(new Map([[ItemSlot.ItemSlotMainHand, equippedItem(1234, 63, [GemColor.GemColorRed, GemColor.GemColorBlue])]]));

		expect(view.getAllByTestId('gem-socket-container')).toHaveLength(2);
		expect(icons(view.container)[0].querySelector('a')).toBeNull();
	});

	it('opens one shared modal on the slot the icon was clicked for', () => {
		const { view, openTab } = setup();

		icons(view.container).forEach(icon => icon.click());

		expect(openTab).toHaveBeenCalledTimes(SLOTS.length);
		expect(openTab.mock.calls.map(([slot]) => slot)).toEqual(SLOTS);
		expect(openTab.mock.calls.map(([, tab]) => tab)).toEqual(['Items', 'Items', 'Items', 'Items']);
	});

	it('hands the modal gear data that reads and writes the swap set, not the equipped one', () => {
		const item = equippedItem(1234);
		const { view, openTab, equipItem } = setup(new Map([[ItemSlot.ItemSlotOffHand, item]]));

		icons(view.container)[1].click();

		const gearData = openTab.mock.calls[0][2] as GearData;
		expect(gearData.getEquippedItem()).toBe(item);
		gearData.equipItem(null);
		expect(equipItem).toHaveBeenCalledWith(ItemSlot.ItemSlotOffHand, null);
	});

	it('holds a live store listener per mounted icon, and releases every one of them on unmount', () => {
		const { view, releases } = setup();

		expect(releases.length).toBeGreaterThan(0);
		expect(releases.filter(release => release.mock.calls.length > 0)).toHaveLength(0);

		view.unmount();

		expect(releases.filter(release => release.mock.calls.length === 0)).toHaveLength(0);
	});
});
