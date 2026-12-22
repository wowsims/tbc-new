import { EnchantType, ItemQuality, ItemSlot } from '@generated/proto/common';
import { DatabaseFilters, UIEnchant } from '@generated/proto/ui';
import { SimHostProvider } from '@sim/context/SimHostContext';
import type { Player } from '@sim/player/player';
import { bulkState } from '@sim/settings/bulk_settings';
import { patchSlice } from '@sim/state/sim_store';
import { makeBulkPlayer } from '@testing/sim/bulk_player';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@ui-kit/hooks/useActionId', () => ({
	useActionId: () => ({ iconUrl: 'icon.jpg', name: '', href: 'https://www.wowhead.com/tbc/spell=1' }),
}));
vi.mock('@sim/proto/enchants', () => ({ getEnchantDescription: async (enchant: UIEnchant) => enchant.name }));

const { EnchantPresets } = await import('./EnchantPresets');
const { saveEnchantPreset } = await import('../../model/enchant_presets');

const AGILITY = UIEnchant.create({ effectId: 849, spellId: 13882, name: 'Lesser Agility', quality: ItemQuality.ItemQualityUncommon });
const GREATER_RESISTANCE = UIEnchant.create({ effectId: 1888, itemId: 6, name: 'Greater Resistance' });
const LESSER_IMPACT = UIEnchant.create({ effectId: 1897, itemId: 2, name: 'Lesser Impact' });
const SUPERIOR_STRIKING = UIEnchant.create({ effectId: 1897, itemId: 3, name: 'Superior Striking' });

const SHIELD_SPIKE = UIEnchant.create({ effectId: 1704, itemId: 4, name: 'Thorium Shield Spike', enchantType: EnchantType.EnchantTypeShield });
const HEALING = UIEnchant.create({ effectId: 2566, itemId: 5, name: 'Healing Power' });
// The game database lists every weapon enchant, shield ones included, under both hands.
const ENCHANTS = new Map<ItemSlot, UIEnchant[]>([
	[ItemSlot.ItemSlotBack, [AGILITY, HEALING, GREATER_RESISTANCE]],
	[ItemSlot.ItemSlotMainHand, [LESSER_IMPACT, SUPERIOR_STRIKING, SHIELD_SPIKE]],
	[ItemSlot.ItemSlotOffHand, [LESSER_IMPACT, SUPERIOR_STRIKING, SHIELD_SPIKE]],
]);

// `loaded: false` stands for the page before the game database arrives, when `getEnchants` cannot run.
const mount = ({ loaded = true } = {}) => {
	const player: Player<any> = makeBulkPlayer({
		storeKey: 1,
		sim: {
			waitForInit: () => (loaded ? Promise.resolve() : new Promise(() => {})),
			getFilters: () => DatabaseFilters.clone(player.sim.store.getState().sim.filters),
			setFilters: (filters: DatabaseFilters) => patchSlice(player.sim.store, 'sim', { filters: DatabaseFilters.clone(filters) }),
		},
		isEnchantRelevant: (enchant: UIEnchant) => enchant !== HEALING,
		getEnchants: (slot: ItemSlot) => {
			if (!loaded) throw new TypeError("Cannot read properties of null (reading 'getEnchants')");
			return ENCHANTS.get(slot) ?? [];
		},
	});
	render(
		<SimHostProvider host={{ player, sim: player.sim } as never}>
			<EnchantPresets />
		</SimHostProvider>,
	);
	return player;
};

const nameInput = () => screen.getByLabelText('bulk_tab.settings.enchant_presets.name') as HTMLInputElement;
const saveButton = () => screen.getByTestId('bulk-enchant-preset-save') as HTMLButtonElement;
// Base UI's buttons and accordions take a plain click.
const openNewPreset = async () => {
	await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'bulk_tab.settings.enchant_presets.new' })));
};
const press = async (element: Element) => {
	await act(async () => void fireEvent.click(element));
};
const type = (element: Element, value: string) => act(() => void fireEvent.input(element, { target: { value } }));
const expandSlots = async () => {
	for (const trigger of screen.getAllByTestId('bulk-enchant-slot-trigger')) await press(trigger);
};
const showAllToggle = () => screen.getByRole('checkbox', { name: 'bulk_tab.settings.enchant_presets.show_all' });
const searchField = () => screen.getByTestId('bulk-enchant-search');
const tileNames = (slot: HTMLElement) =>
	within(slot)
		.getAllByRole('checkbox')
		.map(tile => tile.textContent);

describe('EnchantPresets', () => {
	it('creates a preset through the dialog, and a tick puts it in the batch', async () => {
		const player = mount();

		await openNewPreset();
		type(nameInput(), 'Beasts');
		await expandSlots();
		await press(screen.getByRole('checkbox', { name: /Lesser Agility/ }));
		await press(saveButton());

		expect(bulkState(player).enchantPresets.map(preset => [preset.name, preset.checked])).toEqual([['Beasts', false]]);
		expect(bulkState(player).enchantPresets[0].slots).toEqual([{ slot: ItemSlot.ItemSlotBack, effectIds: [AGILITY.effectId] }]);

		fireEvent.click(screen.getByRole('checkbox', { name: 'Beasts' }));

		expect(bulkState(player).enchantPresets[0].checked).toBe(true);
	});

	it('shows a tile per row of an effect id, and ticks them together', async () => {
		const player = mount();

		await openNewPreset();
		type(nameInput(), 'Weapons');
		await expandSlots();
		await press(screen.getByRole('checkbox', { name: /Superior Striking/ }));

		expect(screen.getByRole('checkbox', { name: /Lesser Impact/ }).getAttribute('aria-checked')).toBe('true');

		await press(saveButton());

		expect(bulkState(player).enchantPresets[0].slots).toEqual([{ slot: ItemSlot.ItemSlotMainHand, effectIds: [1897] }]);
	});

	it('links a tile to the enchant, whose Wowhead tooltip it then shows', async () => {
		mount();

		await openNewPreset();
		await expandSlots();

		expect(screen.getByRole('checkbox', { name: /Lesser Agility/ }).getAttribute('href')).toBe('https://www.wowhead.com/tbc/spell=1');
	});

	it('colors a tile’s name by the enchant’s quality, as a row of the gear picker’s Enchants tab does', async () => {
		mount();

		await openNewPreset();
		await expandSlots();

		expect(within(screen.getByRole('checkbox', { name: /Lesser Agility/ })).getByText('Lesser Agility').className).toContain('text-quality-uncommon');
	});

	it('opens the slots with ticked enchants when editing, each with its tick count', async () => {
		const player = mount();
		saveEnchantPreset(player, { name: 'Undead', slots: [{ slot: ItemSlot.ItemSlotBack, effectIds: [AGILITY.effectId] }] });

		await press(await screen.findByRole('button', { name: /enchant_presets\.edit/ }));

		expect(screen.getByRole('checkbox', { name: /Lesser Agility/ }).getAttribute('aria-checked')).toBe('true');
		expect(screen.queryByRole('checkbox', { name: /Superior Striking/ })).toBeNull();
		expect(screen.getAllByTestId('bulk-enchant-slot-count').map(pill => pill.textContent)).toEqual(['1']);
	});

	it('narrows the slots to the enchants a search matches, opened, and restores the slots opened by hand when cleared', async () => {
		mount();

		await openNewPreset();
		await press(screen.getAllByTestId('bulk-enchant-slot-trigger')[0]);
		type(searchField(), 'strik');

		expect(screen.getByRole('checkbox', { name: /Superior Striking/ })).toBeTruthy();
		expect(screen.queryByRole('checkbox', { name: /Lesser Impact/ })).toBeNull();
		expect(screen.getAllByTestId('bulk-enchant-slot')).toHaveLength(1);

		type(searchField(), '');

		expect(screen.getAllByTestId('bulk-enchant-slot')).toHaveLength(3);
		expect(screen.queryByRole('checkbox', { name: /Superior Striking/ })).toBeNull();
		expect(screen.getByRole('checkbox', { name: /Lesser Agility/ })).toBeTruthy();
	});

	it('matches every search term on its own, in any order', async () => {
		mount();

		await openNewPreset();
		type(searchField(), 'striking superior');

		expect(tileNames(screen.getByTestId('bulk-enchant-slot'))).toEqual(['Superior Striking']);
	});

	it('keeps a slot closed by hand during a search closed until the search changes', async () => {
		mount();

		await openNewPreset();
		type(searchField(), 'superior');
		await press(screen.getByTestId('bulk-enchant-slot-trigger'));

		expect(screen.queryByRole('checkbox', { name: /Superior Striking/ })).toBeNull();

		type(searchField(), 'superior strik');

		expect(screen.getByRole('checkbox', { name: /Superior Striking/ })).toBeTruthy();
	});

	it('says so when a search matches no enchant', async () => {
		mount();

		await openNewPreset();
		type(searchField(), 'mongoose');

		expect(screen.queryAllByTestId('bulk-enchant-slot')).toHaveLength(0);
		expect(screen.getByText('bulk_tab.search.no_results')).toBeTruthy();
	});

	it('groups weapon enchants under Weapons and shield enchants under the non-weapon off hand only', async () => {
		mount();

		await openNewPreset();
		await expandSlots();

		const [, weapons, offHand] = screen.getAllByTestId('bulk-enchant-slot');
		expect(within(weapons).getByText('bulk_tab.settings.enchant_presets.slot_weapons')).toBeTruthy();
		expect(within(weapons).queryByRole('checkbox', { name: /Shield Spike/ })).toBeNull();
		expect(within(weapons).getByRole('checkbox', { name: /Superior Striking/ })).toBeTruthy();
		expect(within(offHand).getByText('bulk_tab.settings.enchant_presets.slot_off_hand')).toBeTruthy();
		expect(tileNames(offHand)).toEqual(['Thorium Shield Spike']);
	});

	it('opens the slots Show all brings into a search', async () => {
		mount();

		await openNewPreset();
		type(searchField(), 'healing');

		expect(screen.queryAllByTestId('bulk-enchant-slot')).toHaveLength(0);

		await press(showAllToggle());

		expect(screen.getByRole('checkbox', { name: /Healing Power/ })).toBeTruthy();
	});

	it('hides enchants worth nothing to the spec until Show all is on, which it saves to the gear picker’s filter', async () => {
		const player = mount();

		await openNewPreset();
		await expandSlots();

		expect(screen.queryByRole('checkbox', { name: /Healing Power/ })).toBeNull();
		expect(screen.getByRole('checkbox', { name: /Lesser Agility/ })).toBeTruthy();

		await press(showAllToggle());

		expect(screen.getByRole('checkbox', { name: /Healing Power/ })).toBeTruthy();
		expect(player.sim.getFilters().showAllEnchants).toBe(true);
	});

	it('lists every enchant when the gear picker’s Show all filter is saved on', async () => {
		const player = mount();
		act(() => player.sim.setFilters(DatabaseFilters.create({ showAllEnchants: true })));

		await openNewPreset();
		await expandSlots();

		expect(showAllToggle().getAttribute('aria-checked')).toBe('true');
		expect(screen.getByRole('checkbox', { name: /Healing Power/ })).toBeTruthy();
	});

	it('keeps a ticked enchant visible even when it is worth nothing to the spec', async () => {
		const player = mount();
		saveEnchantPreset(player, { name: 'Healer', slots: [{ slot: ItemSlot.ItemSlotBack, effectIds: [HEALING.effectId] }] });

		await press(await screen.findByRole('button', { name: /enchant_presets\.edit/ }));

		expect(screen.getByRole('checkbox', { name: /Healing Power/ }).getAttribute('aria-checked')).toBe('true');
	});

	it('lists each slot by name', async () => {
		mount();

		await openNewPreset();
		await expandSlots();

		const [back, weapons] = screen.getAllByTestId('bulk-enchant-slot');
		expect(tileNames(back)).toEqual(['Greater Resistance', 'Lesser Agility']);
		expect(tileNames(weapons)).toEqual(['Lesser Impact', 'Superior Striking']);
	});

	it('renders the presets before the game database has loaded', () => {
		mount({ loaded: false });

		expect(screen.getByRole('button', { name: 'bulk_tab.settings.enchant_presets.new' })).toBeTruthy();
	});

	it('disables Save while the name is taken by another preset', async () => {
		const player = mount();
		saveEnchantPreset(player, { name: 'Undead', slots: [] });

		await openNewPreset();
		type(nameInput(), 'Undead');

		expect(saveButton().disabled).toBe(true);
		expect(nameInput().getAttribute('aria-invalid')).toBe('true');
		expect(screen.getByText('bulk_tab.settings.enchant_presets.name_duplicate')).toBeTruthy();

		type(nameInput(), 'Undead 2');

		expect(saveButton().disabled).toBe(false);
	});
});
