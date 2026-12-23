import { ArmorType, Faction, ItemQuality, ItemRandomSuffix, ItemSlot, MobType, RangedWeaponType, Stat, WeaponType } from '@generated/proto/common';
import { DatabaseFilters, FactionFilter, SourceFilterOption, StatFilters, StatSelection, UIItem, UIZone } from '@generated/proto/ui';
import { SimHostProvider } from '@sim/context/SimHostContext';
import { Sim } from '@sim/sim';
import { storeSource as store } from '@testing/gear';
import { renderWithHost } from '@testing/react';
import { fakeHost } from '@testing/sim/fake_host';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PortalContainerContext } from '@ui-kit/hooks/usePortalContainer';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { filtersMenuRows } from '../../model/active_filters';
import type { FiltersMenuViewProps } from './FiltersMenu';

vi.mock('@sim/state/subscriptions', async () =>
	(await import('@testing/sim/subscriptions')).mockSubscriptions((await import('@testing/gear')).storeSource.subscribe),
);

const { FiltersMenu, FiltersMenuView } = await import('./FiltersMenu');

interface ClassStub {
	weaponTypes?: WeaponType[];
	canDualWield?: boolean;
}

const factionLabel = (label: string) => `gear_tab.gear_picker.filters.faction_labels.${label}`;
const factionOptions = () => screen.getAllByRole('option');
const openBonus = (id: string) => {
	fireEvent.click(within(screen.getByTestId(id)).getByTestId('multi-combo-box-trigger'));
	return within(screen.getAllByTestId('multi-combo-box-list').at(-1)!).getAllByRole('option');
};
const bonusOptions = (id: string) => {
	const names = openBonus(id).map(option => option.textContent);
	fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
	return names;
};
const pickBonus = (id: string, name: string) => fireEvent.click(openBonus(id).find(option => option.textContent === name)!);

describe('FiltersMenu', () => {
	let filters: DatabaseFilters;
	let setFilters: ReturnType<typeof vi.fn>;
	let raceFaction: Faction;
	let items: UIItem[];
	let suffixes: Record<number, ItemRandomSuffix>;
	let rootElem: HTMLElement;

	const setup = ({ weaponTypes = [], canDualWield = false }: ClassStub = {}, { slot = ItemSlot.ItemSlotHead, open = true, onOpenChange = vi.fn() } = {}) => {
		// A fresh root per mount: two mounts in one test compare two class shapes, and React must be
		// left to unmount its own portal rather than have the container emptied under it.
		rootElem = document.createElement('div');
		rootElem.className = 'sim-ui';
		document.body.appendChild(rootElem);
		const host = fakeHost({
			rootElem,
			player: {
				sim: {
					getFilters: () => DatabaseFilters.clone(filters),
					setFilters,
					db: { getAllItems: () => items, getRandomSuffixById: (id: number) => suffixes[id], getRaidDropZones: () => [] },
				},
				getPlayerClass: () => ({
					armorTypes: [ArmorType.ArmorTypeMail, ArmorType.ArmorTypePlate],
					weaponTypes: weaponTypes.map(weaponType => ({ weaponType })),
					rangedWeaponTypes: [],
				}),
				getPlayerSpec: () => ({ canDualWield }),
				getFaction: () => raceFaction,
			},
		});

		render(
			<PortalContainerContext value={rootElem}>
				<SimHostProvider host={host}>
					<FiltersMenu slot={slot} open={open} onOpenChange={onOpenChange} />
				</SimHostProvider>
			</PortalContainerContext>,
		);
		return { onOpenChange };
	};

	const sections = () => Array.from(rootElem.querySelectorAll('[data-testid="menu-section-title"]')).map(node => node.textContent);
	const pickerIds = () => Array.from(rootElem.querySelectorAll<HTMLElement>('[data-testid="filters-menu"] [id^=filter]')).map(node => node.id);

	beforeEach(() => {
		filters = DatabaseFilters.create({});
		raceFaction = Faction.Horde;
		items = [];
		suffixes = {};
		setFilters = vi.fn((next: DatabaseFilters) => {
			filters = next;
		});
	});

	it('adds the off hand speed and ranged sections only for a spec that can dual wield and a class with ranged weapons', () => {
		setup({ weaponTypes: [WeaponType.WeaponTypeAxe] }, { slot: ItemSlot.ItemSlotMainHand });
		expect(pickerIds()).not.toContain('filters-min-oh-weapon-speed');
		expect(sections()).not.toContain('gear_tab.gear_picker.ranged_weapon_type');

		setup({ weaponTypes: [WeaponType.WeaponTypeAxe], canDualWield: true }, { slot: ItemSlot.ItemSlotMainHand });
		expect(pickerIds()).toEqual(expect.arrayContaining(['filters-min-oh-weapon-speed', 'filters-max-oh-weapon-speed']));
	});

	it('offers the mob types the items carry, in enum order, and no picker when no item carries one', () => {
		items = [
			UIItem.create({ id: 1, mobTypes: [MobType.MobTypeUndead, MobType.MobTypeDemon] }),
			UIItem.create({ id: 2, mobTypes: [MobType.MobTypeUndead] }),
		];
		setup();
		expect(bonusOptions('filters-bonus-mob-type')).toEqual(['MobTypeDemon', 'MobTypeUndead']);

		cleanup();
		items = [UIItem.create({ id: 3 })];
		setup();
		expect(screen.queryByTestId('filters-bonus-mob-type')).toBeNull();
	});

	it('offers the stats the items carry by themselves or with a random suffix, in enum order', () => {
		items = [
			UIItem.create({ id: 1, scalingOptions: { 0: { stats: { [Stat.StatStamina]: 8, [Stat.StatStrength]: 12 } } } }),
			UIItem.create({ id: 2, randomSuffixOptions: [7] }),
		];
		const agility = new Array<number>(Stat.StatAgility + 1).fill(0);
		agility[Stat.StatAgility] = 5;
		suffixes = { 7: ItemRandomSuffix.create({ id: 7, stats: agility }) };
		setup();

		expect(bonusOptions('filters-item-stats')).toEqual(['StatStrength', 'StatAgility', 'StatStamina']);
	});

	it('portals into the sim root for the spec theme, writes a source toggle and a faction pick back through the sim, and closes on its own close button', async () => {
		const source = SourceFilterOption.SourceCrafting;
		const { onOpenChange } = setup();

		expect(rootElem.querySelector('[data-testid="filters-menu"]')).not.toBeNull();
		expect(document.body.querySelector(':scope > [data-testid="filters-menu"]')).toBeNull();

		const checkbox = rootElem.querySelector<HTMLInputElement>(`#filters-source-${source}`)!;
		expect(checkbox.checked).toBe(false);

		fireEvent.click(checkbox);
		expect(setFilters).toHaveBeenCalledTimes(1);
		expect(setFilters.mock.calls[0][0].sources).toContain(source);

		act(() => store.notify());
		expect(rootElem.querySelector<HTMLInputElement>(`#filters-source-${source}`)!.checked).toBe(true);

		fireEvent.click(rootElem.querySelector<HTMLInputElement>(`#filters-source-${source}`)!);
		expect(setFilters.mock.calls[1][0].sources).not.toContain(source);

		await userEvent.click(rootElem.querySelector<HTMLElement>('#filters-faction-restriction')!);
		expect(factionOptions().map(option => option.textContent)).toEqual([factionLabel('horde_only'), factionLabel('none')]);

		await userEvent.click(factionOptions()[1]);
		expect(setFilters.mock.lastCall![0].factionFilter).toBe(FactionFilter.FactionFilterAny);

		fireEvent.click(rootElem.querySelector<HTMLButtonElement>('[data-testid="filters-menu"] [data-testid="sim-dialog-close"]')!);
		expect(onOpenChange).toHaveBeenCalledWith(false);
	});

	it("names the race's faction by default, follows a race change, and goes back to it from any", async () => {
		setup();
		const trigger = () => rootElem.querySelector<HTMLElement>('#filters-faction-restriction')!;
		expect(trigger().textContent).toContain(factionLabel('horde_only'));

		raceFaction = Faction.Alliance;
		act(() => store.notify());
		expect(trigger().textContent).toContain(factionLabel('alliance_only'));

		await userEvent.click(trigger());
		await userEvent.click(factionOptions()[1]);
		expect(setFilters.mock.lastCall![0].factionFilter).toBe(FactionFilter.FactionFilterAny);

		act(() => store.notify());
		await userEvent.click(trigger());
		await userEvent.click(factionOptions()[0]);
		expect(setFilters.mock.lastCall![0].factionFilter).toBe(FactionFilter.FactionFilterRace);
	});
});

const renderView = (props: Partial<FiltersMenuViewProps> = {}) => {
	const onFiltersChange = vi.fn<FiltersMenuViewProps['onFiltersChange']>();
	renderWithHost(
		<FiltersMenuView
			rows={filtersMenuRows(ItemSlot.ItemSlotHead)}
			open
			onOpenChange={vi.fn()}
			filters={DatabaseFilters.create({})}
			onFiltersChange={onFiltersChange}
			armorTypes={[ArmorType.ArmorTypeMail, ArmorType.ArmorTypePlate]}
			weaponTypes={[WeaponType.WeaponTypeAxe, WeaponType.WeaponTypeSword]}
			rangedWeaponTypes={[RangedWeaponType.RangedWeaponTypeBow, RangedWeaponType.RangedWeaponTypeGun]}
			mobTypes={[]}
			itemStats={[]}
			itemQualities={[]}
			canDualWield={false}
			raceFaction={Faction.Horde}
			raidZones={[]}
			{...props}
		/>,
	);
	// Applies the last edit to `start`, the way the container applies it to the stored filters.
	const lastEdit = (start = DatabaseFilters.create({})) => {
		const next = DatabaseFilters.clone(start);
		onFiltersChange.mock.lastCall![0](next);
		return next;
	};
	return { onFiltersChange, lastEdit };
};

const viewSections = () => screen.getAllByTestId('menu-section-title').map(node => node.textContent);
const input = (id: string) => document.getElementById(id) as HTMLInputElement;

describe('FiltersMenuView', () => {
	it('puts the bonus row after the raids, shows the picks as chips and writes a pick into the mob types', () => {
		const { lastEdit } = renderView({
			mobTypes: [MobType.MobTypeUndead, MobType.MobTypeDemon],
			filters: DatabaseFilters.create({ mobTypes: [MobType.MobTypeDemon] }),
		});
		expect(viewSections().slice(2)).toEqual([
			'gear_tab.gear_picker.filters.raids',
			'gear_tab.gear_picker.filters.bonus.title',
			'gear_tab.gear_picker.armor_type',
		]);
		expect(screen.getAllByTestId('multi-combo-box-chip').map(chip => chip.textContent)).toEqual(['MobTypeDemon']);

		pickBonus('filters-bonus-mob-type', 'MobTypeUndead');
		expect(lastEdit(DatabaseFilters.create({ mobTypes: [MobType.MobTypeDemon] })).mobTypes).toEqual([MobType.MobTypeDemon, MobType.MobTypeUndead]);
	});

	it('names a toggle after each raid zone, ticked unless hidden, and writes an untick into the hidden list', () => {
		const raidZones = [UIZone.create({ id: 1, name: 'Alpha Raid' }), UIZone.create({ id: 2, name: 'Beta Raid' })];
		const filters = DatabaseFilters.create({ hiddenRaidZoneIds: [2] });
		const { lastEdit } = renderView({ raidZones, filters });
		expect(input('filters-raid-1').checked).toBe(true);
		expect(input('filters-raid-2').checked).toBe(false);
		expect(screen.getByText('Alpha Raid')).toBeDefined();

		fireEvent.click(input('filters-raid-1'));
		expect(lastEdit(filters).hiddenRaidZoneIds).toEqual([2, 1]);

		fireEvent.click(input('filters-raid-2'));
		expect(lastEdit(filters).hiddenRaidZoneIds).toEqual([]);
	});

	it('keeps a stored pick no item carries on offer, so its chip can remove it', () => {
		const { lastEdit } = renderView({ filters: DatabaseFilters.create({ mobTypes: [MobType.MobTypeHumanoid] }) });
		expect(viewSections()).toContain('gear_tab.gear_picker.filters.bonus.title');

		fireEvent.click(within(screen.getByTestId('multi-combo-box-chip')).getByRole('button'));
		expect(lastEdit(DatabaseFilters.create({ mobTypes: [MobType.MobTypeHumanoid] })).mobTypes).toEqual([]);
	});

	it('puts the stat picker after the general section and writes the picks into the stats list', () => {
		const { lastEdit } = renderView({
			itemStats: [Stat.StatStrength, Stat.StatStamina],
			filters: DatabaseFilters.create({ itemStats: [Stat.StatStamina] }),
		});
		expect(viewSections().slice(0, 3)).toEqual([
			'gear_tab.gear_picker.filters.general',
			'gear_tab.gear_picker.filters.stats.title',
			'gear_tab.gear_picker.filters.source',
		]);
		expect(screen.getAllByTestId('multi-combo-box-chip').map(chip => chip.textContent)).toEqual(['StatStamina']);

		pickBonus('filters-item-stats', 'StatStrength');
		expect(lastEdit(DatabaseFilters.create({ itemStats: [Stat.StatStamina] })).itemStats).toEqual([Stat.StatStamina, Stat.StatStrength]);
	});

	it('puts the quality picker after the general section, before the stats, and writes the picks into the quality list', () => {
		const { lastEdit } = renderView({
			itemQualities: [ItemQuality.ItemQualityRare, ItemQuality.ItemQualityEpic],
			itemStats: [Stat.StatStrength],
			filters: DatabaseFilters.create({ itemQualities: [ItemQuality.ItemQualityEpic] }),
		});
		expect(viewSections().slice(0, 4)).toEqual([
			'gear_tab.gear_picker.filters.general',
			'gear_tab.gear_picker.filters.quality.title',
			'gear_tab.gear_picker.filters.stats.title',
			'gear_tab.gear_picker.filters.source',
		]);
		expect(screen.getAllByTestId('multi-combo-box-chip').map(chip => chip.textContent)).toEqual(['ItemQualityEpic']);

		pickBonus('filters-item-quality', 'ItemQualityRare');
		expect(lastEdit(DatabaseFilters.create({ itemQualities: [ItemQuality.ItemQualityEpic] })).itemQualities).toEqual([
			ItemQuality.ItemQualityEpic,
			ItemQuality.ItemQualityRare,
		]);
	});

	it('leaves the stat section out when no item carries a stat and none is stored', () => {
		renderView();
		expect(viewSections()).not.toContain('gear_tab.gear_picker.filters.stats.title');
	});

	it('gives a weapon slot the weapon sections, with off hand speeds for a dual wielder', () => {
		renderView({ rows: filtersMenuRows(ItemSlot.ItemSlotMainHand), canDualWield: true });
		expect(viewSections().slice(3)).toEqual(['gear_tab.gear_picker.weapon_type', 'gear_tab.gear_picker.weapon_speed']);
		expect(input('filters-min-oh-weapon-speed')).not.toBeNull();
	});

	it('gives the ranged slot the ranged sections', () => {
		renderView({ rows: filtersMenuRows(ItemSlot.ItemSlotRanged) });
		expect(viewSections().slice(3)).toEqual(['gear_tab.gear_picker.ranged_weapon_type', 'gear_tab.gear_picker.ranged_weapon_speed']);
	});

	it('shows only the rows it is handed, the armor, weapon and ranged ones together', () => {
		renderView({
			rows: ['ilvl', 'stats', 'bonus', 'armor', 'weapons', 'ranged'],
			itemStats: [Stat.StatStrength],
			mobTypes: [MobType.MobTypeUndead],
		});

		expect(viewSections()).toEqual([
			'gear_tab.gear_picker.filters.general',
			'gear_tab.gear_picker.filters.stats.title',
			'gear_tab.gear_picker.filters.bonus.title',
			'gear_tab.gear_picker.armor_type',
			'gear_tab.gear_picker.weapon_type',
			'gear_tab.gear_picker.weapon_speed',
			'gear_tab.gear_picker.ranged_weapon_type',
			'gear_tab.gear_picker.ranged_weapon_speed',
		]);
		expect(input('filters-min-ilvl')).not.toBeNull();
		expect(screen.queryByText('gear_tab.gear_picker.filters.faction_restrictions')).toBeNull();
	});

	// One type is no choice at all, so the section is not worth the space.
	it.each([
		['armor', { armorTypes: [ArmorType.ArmorTypePlate] }],
		['ranged', { rows: filtersMenuRows(ItemSlot.ItemSlotRanged), rangedWeaponTypes: [RangedWeaponType.RangedWeaponTypeGun] }],
	] as const)('leaves the %s type section out for a class with a single type', (_kind, props) => {
		renderView(props);
		expect(viewSections()).toEqual(['gear_tab.gear_picker.filters.general', 'gear_tab.gear_picker.filters.source', 'gear_tab.gear_picker.filters.raids']);
	});

	it('shows the World Drop toggle as on unless the filters hide world drops, and writes it back', () => {
		const { lastEdit } = renderView({ filters: DatabaseFilters.create() });
		const toggle = () => input('filters-source-world-drop');
		expect(toggle().checked).toBe(true);

		fireEvent.click(toggle());
		expect(lastEdit().hideWorldDrops).toBe(true);

		cleanup();
		renderView({ filters: DatabaseFilters.create({ hideWorldDrops: true }) });
		expect(toggle().checked).toBe(false);
	});

	it('adds a ticked list entry and removes an unticked one', () => {
		const source = SourceFilterOption.SourceCrafting;
		const { lastEdit } = renderView({ filters: DatabaseFilters.create({ armorTypes: [ArmorType.ArmorTypePlate] }) });

		fireEvent.click(input(`filters-source-${source}`));
		expect(lastEdit().sources).toEqual([source]);

		fireEvent.click(input(`filters-armor-type-${ArmorType.ArmorTypePlate}`));
		expect(lastEdit(DatabaseFilters.create({ armorTypes: [ArmorType.ArmorTypeMail, ArmorType.ArmorTypePlate] })).armorTypes).toEqual([
			ArmorType.ArmorTypeMail,
		]);
	});

	it('restores every gear filter on every slot, keeps the settings the menu does not edit and greys out once nothing is left to restore', () => {
		const kept = {
			favoriteItems: [19019],
			favoriteEnchants: ['2564'],
			favoriteRandomSuffixes: [1203],
			favoriteReforges: [113],
			statFilters: StatFilters.create({ ep: StatSelection.create() }),
			matchingGemsOnly: true,
			favoriteGems: [24027],
			showAllEnchants: true,
			oneHandedWeapons: false,
			twoHandedWeapons: true,
		};
		const customised = DatabaseFilters.create({
			...kept,
			minIlvl: 40,
			maxIlvl: 80,
			factionFilter: FactionFilter.FactionFilterAny,
			itemQualities: [ItemQuality.ItemQualityEpic],
			itemStats: [Stat.StatStrength],
			sources: [SourceFilterOption.SourceCrafting],
			hideWorldDrops: true,
			hiddenRaidZoneIds: [2717],
			mobTypes: [MobType.MobTypeUndead],
			armorTypes: [ArmorType.ArmorTypePlate],
			weaponTypes: [WeaponType.WeaponTypeAxe],
			rangedWeaponTypes: [RangedWeaponType.RangedWeaponTypeBow],
			minMhWeaponSpeed: 1.5,
			maxMhWeaponSpeed: 2.5,
			minOhWeaponSpeed: 1.4,
			maxOhWeaponSpeed: 2.6,
			minRangedWeaponSpeed: 2,
			maxRangedWeaponSpeed: 3,
		});
		const { lastEdit } = renderView({ filters: customised });

		fireEvent.click(screen.getByTestId('filters-reset'));
		const restored = DatabaseFilters.create({
			...kept,
			sources: Sim.ALL_SOURCES.slice(),
			armorTypes: [ArmorType.ArmorTypeMail, ArmorType.ArmorTypePlate],
			weaponTypes: Sim.ALL_WEAPON_TYPES.slice(),
			rangedWeaponTypes: Sim.ALL_RANGED_WEAPON_TYPES.slice(),
		});
		expect(lastEdit(customised)).toEqual(restored);

		cleanup();
		renderView({ filters: restored });
		expect(screen.getByTestId<HTMLButtonElement>('filters-reset').disabled).toBe(true);
	});

	it('turns Reset on exactly while a shown row narrows the list, whatever order a type list was ticked back in', () => {
		const reset = () => screen.getByTestId<HTMLButtonElement>('filters-reset');
		const atDefaults = DatabaseFilters.create({
			sources: Sim.ALL_SOURCES.slice(),
			armorTypes: [ArmorType.ArmorTypePlate, ArmorType.ArmorTypeMail],
			weaponTypes: Sim.ALL_WEAPON_TYPES.slice(),
			rangedWeaponTypes: Sim.ALL_RANGED_WEAPON_TYPES.slice(),
		});
		const renderWith = (changes: Partial<DatabaseFilters>, rows = filtersMenuRows(ItemSlot.ItemSlotHead)) => {
			cleanup();
			renderView({ rows, filters: DatabaseFilters.create({ ...atDefaults, ...changes }) });
			return reset().disabled;
		};

		expect(renderWith({})).toBe(true);
		expect(renderWith({ armorTypes: [ArmorType.ArmorTypeMail] })).toBe(false);
		expect(renderWith({ factionFilter: FactionFilter.FactionFilterAny })).toBe(false);
		// The head slot shows no weapon row.
		expect(renderWith({ maxMhWeaponSpeed: 2.6 })).toBe(true);
		expect(renderWith({ maxMhWeaponSpeed: 2.6 }, filtersMenuRows(ItemSlot.ItemSlotMainHand))).toBe(false);
	});
});
