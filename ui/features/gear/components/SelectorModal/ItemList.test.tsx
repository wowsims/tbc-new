import {
	Class,
	EnchantType,
	Faction,
	GemColor,
	HandType,
	ItemQuality,
	ItemSlot,
	ItemType,
	MobType,
	Race,
	ScalingItemProperties,
	Stat,
	Target,
} from '@generated/proto/common';
import { DatabaseFilters, SourceFilterOption, UIEnchant as Enchant, UIItem as Item } from '@generated/proto/ui';
import { SimHostProvider } from '@sim/context/SimHostContext';
import type { EquippedItem } from '@sim/proto/equipped_item';
import { Sim } from '@sim/sim';
import type { IndividualSimHost } from '@sim/sim_host';
import { createSimStore, patchKeyed, patchSlice, PLAYER_FIELDS, seedKeyed, type SimStore, zeroVersions } from '@sim/state/sim_store';
import { storeSource as store } from '@testing/gear';
import { fakeHost } from '@testing/sim/fake_host';
import { act, fireEvent, render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { type ItemData, type ItemListType, SelectorModalTabs } from '../../types';
import type { SelectorTab } from './utils';

vi.mock('@sim/state/subscriptions', async () =>
	(await import('@testing/sim/subscriptions')).mockSubscriptions((await import('@testing/gear')).storeSource.subscribe),
);

// Every row, so the assertions are about what the list selected rather than what it windowed.
vi.mock('@ui-kit/VirtualList', () => ({
	VirtualList: ({ count, rowClassName, renderRow }: any) => (
		<div className="virtual-list">
			{Array.from({ length: count }, (_unused, index) => (
				<div key={index} data-testid="virtual-list-row" className={rowClassName?.(index)}>
					{renderRow(index)}
				</div>
			))}
		</div>
	),
}));

vi.mock('./ItemListRow', () => ({
	ItemListRow: ({ itemData, active, ep, favourited, faction, onToggleFavourite }: any) => (
		<span
			data-row={itemData.name}
			data-faction={faction}
			data-active={active ? '' : undefined}
			data-ep={ep?.ep}
			data-equipped-ep={String(ep?.equippedEP)}
			data-favourited={String(favourited)}>
			<button type="button" data-toggle={itemData.name} onClick={onToggleFavourite} />
		</span>
	),
}));

const filtersMenu = vi.hoisted(() => ({ opens: [] as boolean[], setOpen: null as ((open: boolean) => void) | null }));
vi.mock('../FiltersMenu', async importOriginal => ({
	...(await importOriginal<typeof import('../FiltersMenu')>()),
	FiltersMenu: ({ open, onOpenChange, slot }: any) => {
		filtersMenu.opens.push(open);
		filtersMenu.setOpen = onOpenChange;
		return <span data-filters-menu={String(open)} data-filters-slot={slot} />;
	},
}));

const { ItemList } = await import('./ItemList');
const { Player } = await import('@sim/player/player');
const { Stats } = await import('@sim/proto/stats');
const { isEnchantRelevantFor } = await import('@sim/settings/enchant_relevance');

// `sortItemIdxs` reads the base scaling entry, not `ilvl`, whenever it sorts by item level.
const item = (id: number, name: string, ilvl: number) =>
	Item.create({
		id,
		name,
		ilvl,
		quality: ItemQuality.ItemQualityEpic,
		scalingOptions: { 0: ScalingItemProperties.create({ ilvl }) },
	});

const row = (id: number, name: string, ilvl: number, phase = 1): ItemData<ItemListType, string> => ({
	item: item(id, name, ilvl) as unknown as ItemListType,
	name,
	searchText: name,
	id,
	actionId: { itemId: id } as any,
	quality: ItemQuality.ItemQualityEpic,
	phase,
	ilvl,
	ignoreEPFilter: false,
	nameDescription: '',
	onEquip: () => undefined,
});

const ROWS = [row(1, 'Alpha', 500), row(2, 'Beta', 520), row(3, 'Gamma', 510)];

const enchantRow = (enchant: Enchant): ItemData<ItemListType, string> => ({
	item: enchant as unknown as ItemListType,
	name: enchant.name,
	searchText: enchant.name,
	id: enchant.effectId,
	actionId: { spellId: enchant.effectId } as any,
	quality: ItemQuality.ItemQualityEpic,
	phase: 1,
	ilvl: 0,
	ignoreEPFilter: false,
	nameDescription: '',
	onEquip: () => undefined,
});

describe('ItemList', () => {
	let filters: DatabaseFilters;
	let host: IndividualSimHost<any>;
	let setFilters: ReturnType<typeof vi.fn>;
	let realStore: SimStore;

	const tab = (label: SelectorModalTabs, over: Partial<SelectorTab> = {}): SelectorTab =>
		({
			label,
			socketColor: GemColor.GemColorRed,
			itemData: ROWS,
			computeEP: (candidate: any) => candidate?.ilvl ?? 0,
			equippedToItem: (equipped: EquippedItem | null) => equipped?.item ?? null,
			onRemove: () => undefined,
			...over,
		}) as SelectorTab;

	const setup = ({
		label = SelectorModalTabs.Items,
		slot = ItemSlot.ItemSlotHead,
		equipped = null as EquippedItem | null,
		over = {} as Partial<SelectorTab>,
		itemSlots = undefined as readonly ItemSlot[] | undefined,
	} = {}) =>
		render(
			<SimHostProvider host={host}>
				<ItemList tab={tab(label, over)} slot={slot} itemSlots={itemSlots} equippedItem={equipped} />
			</SimHostProvider>,
		);

	const names = (container: HTMLElement) => Array.from(container.querySelectorAll('[data-row]')).map(node => (node as HTMLElement).dataset.row);

	const headers = (container: HTMLElement) =>
		Array.from(container.querySelectorAll('[data-testid="selector-modal-list-labels"] h6')).map(node => node.getAttribute('data-testid'));

	beforeEach(() => {
		filtersMenu.opens.length = 0;
		filters = DatabaseFilters.create({});
		setFilters = vi.fn((next: DatabaseFilters) => {
			filters = next;
		});
		realStore = createSimStore();
		patchSlice(realStore, 'sim', { phase: 5 });
		patchSlice(realStore, 'ui', { showEPValues: true });
		host = fakeHost({
			sim: { store: realStore },
			player: {
				sim: {
					store: realStore,
					db: { getNpc: () => undefined, getRaidDropZones: () => [] },
					getFilters: () => DatabaseFilters.clone(filters),
					setFilters,
					getPhase: () => 5,
					getShowEPValues: () => true,
				},
				getPlayerClass: () => ({ armorTypes: [], weaponTypes: [{ weaponType: 1 }], rangedWeaponTypes: [] }),
				getPlayerSpec: () => ({ canDualWield: false }),
				getClass: () => Class.ClassWarrior,
				filterItemData: (idxs: number[]) => idxs,
				filterEnchantData: (idxs: number[]) => idxs,
				filterGemData: (idxs: number[]) => idxs,
				getFaction: () => (realStore.getState().players[0]?.race == Race.RaceOrc ? Faction.Horde : Faction.Alliance),
			},
		});
	});

	it('keeps a row of a list over several slots when it passes the filters in a slot it fits', () => {
		const weapon = (id: number, name: string, handType: HandType) => ({
			...row(id, name, 500),
			item: Item.create({ id, name, type: ItemType.ItemTypeWeapon, handType, scalingOptions: { 0: ScalingItemProperties.create({ ilvl: 500 }) } }),
		});
		(host.player as any).filterItemData = (idxs: number[], _itemAt: unknown, slot: ItemSlot) => (slot === ItemSlot.ItemSlotMainHand ? [] : idxs);

		const { container } = setup({
			slot: ItemSlot.ItemSlotMainHand,
			itemSlots: [ItemSlot.ItemSlotMainHand, ItemSlot.ItemSlotOffHand],
			over: {
				itemData: [
					weapon(1, 'Right Claw', HandType.HandTypeMainHand),
					weapon(2, 'Left Claw', HandType.HandTypeOffHand),
					weapon(3, 'Dagger', HandType.HandTypeOneHand),
				],
			},
		});

		expect(names(container)?.sort()).toEqual(['Dagger', 'Left Claw']);
	});

	it('offers the filters button and its dialog only on the items tab', () => {
		const { container, unmount } = setup();
		expect(container.querySelector('[data-testid="selector-modal-filters-button"]')).not.toBeNull();
		expect(container.querySelector('[data-filters-menu]')?.getAttribute('data-filters-slot')).toBe(String(ItemSlot.ItemSlotHead));
		unmount();

		const enchants = setup({ label: SelectorModalTabs.Enchants });
		expect(enchants.container.querySelector('[data-testid="selector-modal-filters-button"]')).toBeNull();
		expect(enchants.container.querySelector('[data-filters-menu]')).toBeNull();
	});

	it('shows the count of filters off their default on the filters button, and none while all stand on it', () => {
		const button = (container: HTMLElement) => container.querySelector('[data-testid="selector-modal-filters-button"]')!.textContent;
		const defaults = { sources: Sim.ALL_SOURCES.slice() };
		filters = DatabaseFilters.create(defaults);
		const plain = setup();
		expect(button(plain.container)).toBe('gear_tab.gear_picker.filters_button');
		plain.unmount();

		filters = DatabaseFilters.create({ ...defaults, minIlvl: 100, maxIlvl: 141 });
		expect(button(setup().container)).toBe('gear_tab.gear_picker.filters_button_active');
	});

	it('opens the filters dialog from the filters button', () => {
		const { container } = setup();
		expect(container.querySelector('[data-filters-menu]')?.getAttribute('data-filters-menu')).toBe('false');

		act(() => container.querySelector<HTMLButtonElement>('[data-testid="selector-modal-filters-button"]')!.click());
		expect(container.querySelector('[data-filters-menu]')?.getAttribute('data-filters-menu')).toBe('true');

		act(() => filtersMenu.setOpen!(false));
		expect(container.querySelector('[data-filters-menu]')?.getAttribute('data-filters-menu')).toBe('false');
	});

	it('withholds the EP option and the EP column from a trinket slot, which it computes no EP for', () => {
		const { container, unmount } = setup({ slot: ItemSlot.ItemSlotTrinket1 });
		expect(container.querySelector('[data-testid="selector-modal-show-ep-values"]')).toBeNull();
		expect(container.querySelector('#show-ep-values-selector-items')).toBeNull();
		unmount();

		const head = setup();
		expect(head.container.querySelector('[data-testid="selector-modal-show-ep-values"]')).not.toBeNull();
		expect(head.container.querySelector('#show-ep-values-selector-items')).not.toBeNull();
		expect(head.container.querySelector('[data-testid="ep-label"]')).not.toBeNull();
	});

	it('lists enchants by EP, highest first, with the EP column and toggle, and no level column', () => {
		const enchants = [
			Enchant.create({ effectId: 1, name: 'Low', lvl: 60 }),
			Enchant.create({ effectId: 2, name: 'High', lvl: 20 }),
			Enchant.create({ effectId: 3, name: 'TieFirst', lvl: 40 }),
			Enchant.create({ effectId: 4, name: 'TieSecond', lvl: 40 }),
		];
		const eps: Record<number, number> = { 1: 5, 2: 90, 3: 30, 4: 30 };
		const { container } = setup({
			label: SelectorModalTabs.Enchants,
			slot: ItemSlot.ItemSlotMainHand,
			over: { itemData: enchants.map(enchantRow), computeEP: (candidate: any) => eps[candidate.effectId] },
		});
		expect(names(container)).toEqual(['High', 'TieFirst', 'TieSecond', 'Low']);
		expect(container.querySelector('[data-testid="ep-label"]')).not.toBeNull();
		expect(Array.from(container.querySelectorAll<HTMLElement>('[data-row]')).map(node => node.dataset.ep)).toEqual(['90', '30', '30', '5']);
		expect(container.querySelector('[data-testid="selector-modal-show-ep-values"]')).not.toBeNull();
		expect(container.querySelector('[data-testid="selector-modal-show-all-enchants"]')).not.toBeNull();
		expect(container.querySelector('[data-testid="ilvl-label"]')).toBeNull();
	});

	it('gives the toggles of the items and enchants panes ids of their own, each label pointing into its pane', () => {
		const items = setup({ slot: ItemSlot.ItemSlotMainHand });
		const enchants = setup({ label: SelectorModalTabs.Enchants, slot: ItemSlot.ItemSlotMainHand });
		const ids = Array.from(document.querySelectorAll('[id]')).map(node => node.id);
		expect(new Set(ids).size).toBe(ids.length);

		for (const [pane, { container }] of [
			['items', items],
			['enchants', enchants],
		] as const) {
			const toggle = container.querySelector('[data-testid="selector-modal-show-ep-values"]')!;
			expect(toggle.querySelector('input')!.id).toBe(`show-ep-values-selector-${pane}`);
			expect(toggle.querySelector('label')!.getAttribute('for')).toBe(`show-ep-values-selector-${pane}`);
		}
	});

	it('shows an EP difference only between two rows whose EP is their whole worth', () => {
		const first = Enchant.create({ effectId: 1, name: 'Static' });
		const second = Enchant.create({ effectId: 2, name: 'Proc' });
		const comparable = (candidate: any) => candidate.effectId === 1;
		const equippedEps = (equipped: Enchant) =>
			Array.from(
				setup({
					label: SelectorModalTabs.Enchants,
					slot: ItemSlot.ItemSlotMainHand,
					equipped: { enchant: equipped } as unknown as EquippedItem,
					over: { itemData: [first, second].map(enchantRow), computeEP: () => 10, equippedToItem: (e: any) => e?.enchant, epComparable: comparable },
				}).container.querySelectorAll<HTMLElement>('[data-row]'),
			).map(node => node.dataset.equippedEp);

		expect(equippedEps(first)).toEqual(['10', 'null']);
		expect(equippedEps(second)).toEqual(['null', 'null']);
	});

	it('offers the weapon options in a main hand and, for a warrior, an off hand — never in another slot', () => {
		const shown = (slot: ItemSlot, label = SelectorModalTabs.Items) => {
			const { container, unmount } = setup({ slot, label });
			const box = !!container.querySelector('[data-testid="selector-modal-show-1h-weapons"]');
			expect(!!container.querySelector('#show-1h-weapons-selector-items')).toBe(box);
			unmount();
			return box;
		};

		expect(shown(ItemSlot.ItemSlotMainHand)).toBe(true);
		expect(shown(ItemSlot.ItemSlotOffHand)).toBe(true);
		expect(shown(ItemSlot.ItemSlotHead)).toBe(false);
		expect(shown(ItemSlot.ItemSlotMainHand, SelectorModalTabs.Enchants)).toBe(false);
	});

	it('withholds the off hand weapon options from a class that is not a warrior', () => {
		(host.player as any).getClass = () => Class.ClassRogue;
		const { container } = setup({ slot: ItemSlot.ItemSlotOffHand });
		expect(container.querySelector('[data-testid="selector-modal-show-2h-weapons"]')).toBeNull();
	});

	it('narrows the rows to the search, without losing the sort the user chose', () => {
		const { container } = setup();
		expect(names(container)).toEqual(['Beta', 'Gamma', 'Alpha']);

		act(() => container.querySelector<HTMLElement>('[data-testid="ilvl-label"] button')!.click());
		expect(names(container)).toEqual(['Beta', 'Gamma', 'Alpha']);
		act(() => container.querySelector<HTMLElement>('[data-testid="ilvl-label"] button')!.click());
		expect(names(container)).toEqual(['Alpha', 'Gamma', 'Beta']);

		fireEvent.input(container.querySelector('[data-testid="selector-modal-search"]')!, { target: { value: 'a' } });
		expect(names(container)).toEqual(['Alpha', 'Gamma', 'Beta']);

		fireEvent.input(container.querySelector('[data-testid="selector-modal-search"]')!, { target: { value: 'bet' } });
		expect(names(container)).toEqual(['Beta']);
	});

	it("sorts again when the targets' mob types change", () => {
		const eps: Record<string, number> = { Alpha: 1, Beta: 2, Gamma: 3 };
		const { container } = setup({ over: { computeEP: (candidate: any) => eps[candidate.name] } });
		expect(names(container)).toEqual(['Gamma', 'Beta', 'Alpha']);

		eps.Alpha = 9;
		act(() => patchSlice(realStore, 'encounter', { targets: [Target.create({ mobType: MobType.MobTypeUndead })] }));
		expect(names(container)).toEqual(['Alpha', 'Gamma', 'Beta']);
	});

	it('drops a row from a later phase than the one the sim is on', () => {
		(host.player.sim as any).getPhase = () => 2;
		patchSlice(realStore, 'sim', { phase: 2 });
		const { container } = setup({ over: { itemData: [row(1, 'Alpha', 500, 1), row(2, 'Beta', 520, 5)] } });
		expect(names(container)).toEqual(['Alpha']);
	});

	it('lists the rows again when the race changes, since the faction filter follows the race', () => {
		const STORE_KEY = 0;
		seedKeyed(realStore, 'players', STORE_KEY, { race: Race.RaceOrc, v: zeroVersions(PLAYER_FIELDS) } as never);
		Object.assign(host.player, {
			storeKey: STORE_KEY,
			filterItemData: (idxs: number[]) => (realStore.getState().players[STORE_KEY].race == Race.RaceOrc ? idxs.slice(1) : idxs),
		});
		const { container } = setup();
		expect(names(container)).toEqual(['Beta', 'Gamma']);

		act(() => patchKeyed(realStore, 'players', STORE_KEY, { race: Race.RaceHuman }, ['race']));
		expect(names(container)).toEqual(['Beta', 'Gamma', 'Alpha']);
	});

	it('marks the equipped row active and hands the row its EP against the equipped one', () => {
		const equipped = { item: item(2, 'Beta', 520) } as unknown as EquippedItem;
		const { container } = setup({ equipped });

		const rows = Array.from(container.querySelectorAll('[data-testid="virtual-list-row"]'));
		expect(rows.map(node => node.querySelector('[data-row]')!.hasAttribute('data-active'))).toEqual([true, false, false]);
		expect(Array.from(container.querySelectorAll('[data-row]')).map(node => (node as HTMLElement).dataset.equippedEp)).toEqual(['520', '520', '520']);
	});

	it('floats a favourited row to the top and writes a toggle back through the sim', () => {
		filters = DatabaseFilters.create({ favoriteItems: [1] });
		const { container } = setup();
		expect(names(container)).toEqual(['Alpha', 'Beta', 'Gamma']);
		expect(Array.from(container.querySelectorAll('[data-row]')).map(node => (node as HTMLElement).dataset.favourited)).toEqual(['true', 'false', 'false']);

		act(() => container.querySelector<HTMLButtonElement>('[data-toggle=Beta]')!.click());
		expect(setFilters.mock.calls[0][0].favoriteItems).toEqual([1, 2]);

		act(() => container.querySelector<HTMLButtonElement>('[data-toggle=Alpha]')!.click());
		expect(setFilters.mock.calls[1][0].favoriteItems).toEqual([2]);
	});

	it('lists the enchants that fit the item the open gear set holds, not the one the main gear holds', () => {
		const weapon = (effectId: number, name: string, enchantType: EnchantType) =>
			Enchant.create({ effectId, name, type: ItemType.ItemTypeWeapon, enchantType });
		const twoHand = weapon(1, 'Two-Hand', EnchantType.EnchantTypeTwoHand);
		const anyWeapon = weapon(2, 'Any Weapon', EnchantType.EnchantTypeNormal);
		const held = (handType: HandType) => ({ item: Item.create({ type: ItemType.ItemTypeWeapon, handType }), enchant: null }) as unknown as EquippedItem;
		Object.assign(host.player, {
			getEquippedItem: () => held(HandType.HandTypeMainHand),
			filterEnchantData: Player.prototype.filterEnchantData,
			isEnchantRelevant: () => true,
		});

		const { container } = setup({
			label: SelectorModalTabs.Enchants,
			slot: ItemSlot.ItemSlotMainHand,
			equipped: held(HandType.HandTypeTwoHand),
			over: { itemData: [twoHand, anyWeapon].map(enchantRow) },
		});
		expect(names(container).sort()).toEqual(['Any Weapon', 'Two-Hand']);
	});

	it('lists the enchants worth something to the spec, the procs and the equipped one, and every enchant once Show All is ticked', () => {
		const head = (effectId: number, name: string, over: Partial<Enchant> = {}) => Enchant.create({ effectId, name, type: ItemType.ItemTypeHead, ...over });
		const granting = (stat: Stat) => ({ stats: new Stats().withStat(stat, 3).asProtoArray() });
		const relevant = head(1, 'Relevant', granting(Stat.StatStrength));
		const worthless = head(2, 'Worthless', granting(Stat.StatIntellect));
		const proc = head(3, 'Proc');
		const equipped = head(4, 'Equipped', granting(Stat.StatIntellect));
		Object.assign(host.player, {
			filterEnchantData: Player.prototype.filterEnchantData,
			isEnchantRelevant: (enchant: Enchant) => isEnchantRelevantFor(enchant, { epStats: [Stat.StatStrength], displayStats: [] }),
		});

		const { container } = setup({
			label: SelectorModalTabs.Enchants,
			equipped: { item: Item.create({ type: ItemType.ItemTypeHead }), enchant: equipped } as unknown as EquippedItem,
			over: { itemData: [relevant, worthless, proc, equipped].map(enchantRow) },
		});
		expect(names(container).sort()).toEqual(['Equipped', 'Proc', 'Relevant']);

		act(() => container.querySelector<HTMLElement>('#show-all-enchants-selector-enchants')!.click());
		expect(setFilters.mock.calls[0][0].showAllEnchants).toBe(true);
		act(() => store.notify());
		expect(names(container).sort()).toEqual(['Equipped', 'Proc', 'Relevant', 'Worthless']);
	});

	it('renders the matching-gems option on a gem tab and nowhere else', () => {
		const { container, unmount } = setup();
		expect(container.querySelector('[data-testid="selector-modal-show-matching-gems"]')).toBeNull();
		unmount();

		const gems = setup({ label: SelectorModalTabs.Gem2 });
		expect(gems.container.querySelector('[data-testid="selector-modal-show-matching-gems"]')).not.toBeNull();
	});
	it('narrows a gem tab to the gems matching the socket while Matching gems only is on', () => {
		Object.assign(host.player, { filterGemData: Player.prototype.filterGemData, hasProfession: () => false });
		const gemRow = (id: number, name: string, color: GemColor) => ({ ...row(id, name, 100), item: { color } as unknown as ItemListType });
		const itemData = [gemRow(1, 'Red', GemColor.GemColorRed), gemRow(2, 'Blue', GemColor.GemColorBlue)];

		const all = setup({ label: SelectorModalTabs.Gem1, over: { itemData } });
		expect(names(all.container)).toHaveLength(2);
		all.unmount();

		filters = DatabaseFilters.create({ matchingGemsOnly: true });
		expect(names(setup({ label: SelectorModalTabs.Gem1, over: { itemData } }).container)).toEqual(['Red']);
	});
	it('keeps a row while one of its quest, vendor and reputation sources is ticked', () => {
		Object.assign(host.player, { filterItemData: Player.prototype.filterItemData });
		const sourced = Item.create({
			id: 1,
			sources: [
				{ source: { oneofKind: 'quest', quest: { id: 1, name: 'Quest', faction: 0, zoneId: 0 } } },
				{ source: { oneofKind: 'soldBy', soldBy: { npcId: 2, npcName: 'Vendor', zoneId: 0, faction: 0 } } },
				{ source: { oneofKind: 'rep', rep: { repFactionId: 1015, repLevel: 0, factionId: 0 } } },
			],
		});
		const itemData = [{ ...row(1, 'Sourced', 100), item: sourced as unknown as ItemListType }];
		const shownWith = (...sources: SourceFilterOption[]) => {
			filters = DatabaseFilters.create({ sources });
			const { container, unmount } = setup({ slot: ItemSlot.ItemSlotTrinket1, over: { itemData } });
			const shown = names(container).length;
			unmount();
			return shown;
		};

		expect(shownWith(SourceFilterOption.SourceQuest)).toBe(1);
		expect(shownWith(SourceFilterOption.SourceSoldBy)).toBe(1);
		expect(shownWith(SourceFilterOption.SourceReputation)).toBe(1);
		expect(shownWith(SourceFilterOption.SourceCrafting)).toBe(0);
	});
	it('names the remove button after the tab it is on', () => {
		const labelFor = (label: SelectorModalTabs) => {
			const { container, unmount } = setup({ label });
			const text = container.querySelector('[data-testid="selector-modal-remove-button"]')!.textContent;
			unmount();
			return text;
		};

		expect(labelFor(SelectorModalTabs.Items)).toContain('unequip_item');
		expect(labelFor(SelectorModalTabs.Enchants)).toContain('remove_enchant');
		expect(labelFor(SelectorModalTabs.Gem3)).toContain('remove_gem');
	});
	it('gives the ilvl and compare columns to the items tab alone, and the source column to the items and enchants tabs', () => {
		const { container, unmount } = setup();
		expect(headers(container)).toEqual(['ilvl-label', 'item-label', 'source-label', 'ep-label', 'favorite-label', 'compare-label']);
		unmount();

		const enchants = setup({ label: SelectorModalTabs.Enchants });
		expect(headers(enchants.container)).toEqual(['item-label', 'source-label', 'ep-label', 'favorite-label']);
		enchants.unmount();

		expect(headers(setup({ label: SelectorModalTabs.Gem1 }).container)).toEqual(['item-label', 'ep-label', 'favorite-label']);
	});
	it('hides the EP column through the list class when EP values are off', () => {
		patchSlice(realStore, 'ui', { showEPValues: false });
		const { container } = setup();
		expect(container.querySelector('[data-testid="selector-modal-list"]')!.hasAttribute('data-hide-ep')).toBe(true);
		expect(container.querySelector<HTMLElement>('[data-testid="ep-label"]')!.style.display).toBe('none');
	});
	it('re-reads the rows when the sim announces a filter change', () => {
		const { container } = setup();
		expect(names(container)).toEqual(['Beta', 'Gamma', 'Alpha']);

		act(() => {
			filters = DatabaseFilters.create({ favoriteItems: [3] });
			store.notify();
		});
		expect(names(container)).toEqual(['Gamma', 'Beta', 'Alpha']);
	});
});
