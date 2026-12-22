import type { SelectorModalProps } from '@features/gear/components/SelectorModal';
import { ALL_ITEM_SLOTS } from '@features/gear/model/gear_data';
import { SelectorModalTabs } from '@features/gear/types';
import { EquipmentSpec, ItemSlot, Stat } from '@generated/proto/common';
import { SavedGearSet } from '@generated/proto/ui';
import i18n from '@i18n/config';
import { BulkSimItemSlot } from '@sim/bulk/constants_auto_gen';
import { Gear } from '@sim/proto/gear';
import { Stats } from '@sim/proto/stats';
import { patchBulkState } from '@sim/settings/bulk_settings';
import type { BulkSlice } from '@sim/state/sim_store';
import { patchKeyed, PLAYER_FIELDS, seedKeyed, zeroVersions } from '@sim/state/sim_store';
import { renderWithHost } from '@testing/react';
import { makeBulkPlayer } from '@testing/sim/bulk_player';
import { makeEquippedItem } from '@testing/storybook/fixtures/gear';
import { fireEvent, screen, within } from '@testing-library/react';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import english from '../../../../../assets/locales/en/translation.json';
import { BulkGearStrip } from './BulkGearStrip';

const sim = vi.hoisted(() => ({ ready: true }));
vi.mock('@sim/hooks/useSimReady', () => ({ useSimReady: () => sim.ready }));
// A set's load reports itself, and no test page carries the tracker.
vi.mock('../../../../tracking/utils', () => ({ trackEvent: () => {} }));
// A worn item's icon loads the item database, which no test serves.
vi.mock('@ui-kit/hooks/useActionId', () => ({ useActionId: () => ({ iconUrl: '', name: '', href: '', ready: true }) }));
vi.mock('@features/gear/components/SelectorModal', () => ({
	SelectorModal: ({ state }: SelectorModalProps) => (
		<div
			data-testid="selector"
			data-open={state.open}
			data-slot={state.request?.slot}
			data-tab={state.request?.tab}
			data-item={state.request?.gearData.getEquippedItem()?.item.name}
		/>
	),
}));

const WORN = makeEquippedItem({ item: { id: 16863, name: 'Gauntlets of Might', icon: 'inv_gauntlets_10' } });
const HANDS = ALL_ITEM_SLOTS.indexOf(ItemSlot.ItemSlotHands);
const RING = makeEquippedItem({ item: { id: 17713, name: 'Blackstone Ring', icon: 'inv_jewelry_ring_17' } });
const RING_2 = ALL_ITEM_SLOTS.indexOf(ItemSlot.ItemSlotFinger2);
const RING_FROZEN = { frozenItems: new Map([[BulkSimItemSlot.ItemSlotFinger, RING]]) };

const WORN_GEAR = new Gear({ [ItemSlot.ItemSlotHands]: WORN, [ItemSlot.ItemSlotFinger2]: RING });
const ARMS_GEAR = new Gear({ [ItemSlot.ItemSlotHands]: WORN });
const SAVED_GEAR = new Gear({ [ItemSlot.ItemSlotFinger2]: RING });
const SETS = [WORN_GEAR, ARMS_GEAR, SAVED_GEAR];
const SAVED_BONUS = new Stats().withStat(Stat.StatStrength, 10);
const STORAGE_KEY = 'test-savedGearSets';
const armsLoaded = vi.fn();
const PRESETS = [
	{ name: 'Pre-BiS', group: 'Fury', gear: WORN_GEAR.asSpec() },
	{ name: 'Pre-BiS', group: 'Arms', gear: ARMS_GEAR.asSpec(), onLoad: armsLoaded },
];

const worn = { gear: WORN_GEAR, bonusStats: new Stats() };

const mount = (bulk: Partial<BulkSlice> = {}, presets: object[] = []) => {
	worn.gear = WORN_GEAR;
	worn.bonusStats = new Stats();
	const player = makeBulkPlayer({
		sim: { db: { lookupEquipmentSpec: (spec: EquipmentSpec) => SETS.find(set => EquipmentSpec.equals(set.asSpec(), spec)) } },
		getEquippedItem: (slot: ItemSlot) => worn.gear.getEquippedItem(slot),
		getGear: () => worn.gear,
		getBonusStats: () => worn.bonusStats,
		setGear: (gear: Gear) => {
			worn.gear = gear;
			patchKeyed(player.sim.store, 'players', player.storeKey, { gear }, ['gear']);
		},
		setBonusStats: (bonusStats: Stats) => {
			worn.bonusStats = bonusStats;
			patchKeyed(player.sim.store, 'players', player.storeKey, {}, ['bonusStats']);
		},
	});
	seedKeyed(player.sim.store, 'players', player.storeKey, { gear: WORN_GEAR, v: zeroVersions(PLAYER_FIELDS) } as never);
	patchBulkState(player, { mode: 'gear', ...bulk });
	renderWithHost(<BulkGearStrip />, {
		player,
		sim: player.sim,
		individualConfig: { presets: { gear: presets } },
		getSavedGearStorageKey: () => STORAGE_KEY,
	});
	return screen.getAllByTestId('bulk-gear-strip-icon');
};

const saveSet = () =>
	window.localStorage.setItem(
		STORAGE_KEY,
		JSON.stringify({ 'MC farm': SavedGearSet.toJson(SavedGearSet.create({ gear: SAVED_GEAR.asSpec(), bonusStatsStats: SAVED_BONUS.toProto() })) }),
	);
const setButton = () => screen.queryByTestId<HTMLButtonElement>('bulk-gear-set-menu');
const shownAs = (name: string) => screen.getByRole('button', { name: `Gear set: ${name}` }).textContent;
const openSets = async () => {
	fireEvent.click(setButton()!);
	return screen.findAllByTestId('bulk-gear-set-option');
};

// The set menu's button shows the real copy, and the test setup loads no locale, so this suite loads the English one.
beforeAll(() => {
	i18n.addResourceBundle('en', 'translation', english, true, true);
});
afterAll(() => {
	i18n.removeResourceBundle('en', 'translation');
});

describe('BulkGearStrip', () => {
	beforeEach(() => {
		sim.ready = true;
		window.localStorage.clear();
		armsLoaded.mockClear();
	});

	it('shows one icon per gear slot, and names the item a slot holds', () => {
		const icons = mount();

		expect(icons).toHaveLength(ALL_ITEM_SLOTS.length);
		expect(icons[HANDS].getAttribute('aria-label')).toContain('Gauntlets of Might');
		expect(screen.getByTestId('selector').dataset.open).toBe('false');
	});

	it('opens the gear selector on the worn item of the slot whose icon is clicked', () => {
		const icons = mount();

		fireEvent.click(icons[HANDS]);

		const selector = screen.getByTestId('selector');
		expect(selector.dataset.open).toBe('true');
		expect(Number(selector.dataset.slot)).toBe(ItemSlot.ItemSlotHands);
		expect(selector.dataset.tab).toBe(SelectorModalTabs.Items);
		expect(selector.dataset.item).toBe('Gauntlets of Might');
	});

	it('locks the icon of a frozen slot and describes it as frozen', () => {
		const icons = mount(RING_FROZEN);

		const locks = screen.getAllByTestId('bulk-gear-strip-frozen');
		expect(locks).toHaveLength(1);
		expect(icons[RING_2].parentElement!.contains(locks[0])).toBe(true);
		expect(document.getElementById(icons[RING_2].getAttribute('aria-describedby')!)).toBeTruthy();
		expect(icons[HANDS].hasAttribute('aria-describedby')).toBe(false);
	});

	it('locks the frozen hand', () => {
		const icons = mount({ frozenWeaponSlot: ItemSlot.ItemSlotMainHand });

		const mainHand = icons[ALL_ITEM_SLOTS.indexOf(ItemSlot.ItemSlotMainHand)];
		expect(mainHand.parentElement!.contains(screen.getByTestId('bulk-gear-strip-frozen'))).toBe(true);
	});

	it('shows no lock in Drops mode, whose runs send no frozen slots', () => {
		mount({ ...RING_FROZEN, mode: 'drops' });

		expect(screen.queryByTestId('bulk-gear-strip-frozen')).toBeNull();
	});

	it('keeps the selector closed while the sim is not ready', () => {
		sim.ready = false;
		const icons = mount();

		fireEvent.click(icons[0]);

		expect(screen.getByTestId('selector').dataset.open).toBe('false');
	});

	describe('gear set menu', () => {
		it('names the preset the worn gear is, and lists the presets before the saved sets', async () => {
			saveSet();
			mount({}, PRESETS);

			expect(shownAs('Pre-BiS (Fury)')).toBe('Pre-BiS (Fury)');
			const options = await openSets();
			expect(options.map(option => option.textContent)).toEqual(['Pre-BiS (Fury)', 'Pre-BiS (Arms)', 'MC farm']);
			expect(options.map(option => option.getAttribute('aria-current'))).toEqual(['true', null, null]);
			expect(within(screen.getByRole('group', { name: 'Presets' })).getAllByRole('menuitem')).toHaveLength(2);
			expect(within(screen.getByRole('group', { name: 'Saved' })).getAllByRole('menuitem')).toHaveLength(1);
		});

		it('loads a preset onto the character with no bonus stats and runs its onLoad', async () => {
			mount({}, PRESETS);
			worn.bonusStats = SAVED_BONUS;

			fireEvent.click((await openSets())[1]);

			expect(worn.gear).toBe(ARMS_GEAR);
			expect(worn.bonusStats.equals(new Stats())).toBe(true);
			expect(armsLoaded).toHaveBeenCalledTimes(1);
			expect(shownAs('Pre-BiS (Arms)')).toBe('Pre-BiS (Arms)');
		});

		it('loads a saved set with its bonus stats', async () => {
			saveSet();
			mount({}, PRESETS);

			fireEvent.click((await openSets())[2]);

			expect(worn.gear).toBe(SAVED_GEAR);
			expect(worn.bonusStats.equals(SAVED_BONUS)).toBe(true);
			expect(shownAs('MC farm')).toBe('MC farm');
		});

		it('reads Custom while the worn gear is no set', () => {
			saveSet();
			mount();

			expect(shownAs('Custom')).toBe('Custom');
		});

		it('is not shown with no preset and no saved set', () => {
			mount();

			expect(setButton()).toBeNull();
		});

		it('is disabled while the sim is not ready', () => {
			sim.ready = false;
			saveSet();
			mount();

			expect(setButton()!.disabled).toBe(true);
		});
	});
});
