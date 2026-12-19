import { ArmorType, ItemSlot, MobType, RangedWeaponType, WeaponType } from '@generated/proto/common';
import { DatabaseFilters, SourceFilterOption, UIItem, UIItem_FactionRestriction } from '@generated/proto/ui';
import { SimHostProvider } from '@sim/context/SimHostContext';
import { fakeHost } from '@sim/testing';
import { act, fireEvent, render } from '@testing-library/react';
import { PortalContainerContext } from '@ui-kit/hooks/usePortalContainer';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const store = vi.hoisted(() => {
	const listeners = new Set<() => void>();
	return {
		subscribe: (callback: () => void) => {
			listeners.add(callback);
			return () => listeners.delete(callback);
		},
		notify: () => listeners.forEach(listener => listener()),
	};
});

vi.mock('@sim/state/subscriptions', async () => (await import('@sim/testing')).mockSubscriptions(store.subscribe));

const { FiltersMenu } = await import('./FiltersMenu');

interface ClassStub {
	armorTypes?: ArmorType[];
	weaponTypes?: WeaponType[];
	rangedWeaponTypes?: RangedWeaponType[];
	canDualWield?: boolean;
}

describe('FiltersMenu', () => {
	let filters: DatabaseFilters;
	let setFilters: ReturnType<typeof vi.fn>;
	let rootElem: HTMLElement;

	const setup = (
		{ armorTypes = [ArmorType.ArmorTypeMail, ArmorType.ArmorTypePlate], weaponTypes = [], rangedWeaponTypes = [], canDualWield = false }: ClassStub = {},
		{ slot = ItemSlot.ItemSlotHead, open = true, onOpenChange = vi.fn() } = {},
		items: Array<UIItem> = [],
	) => {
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
					db: { getAllItems: () => items },
				},
				getPlayerClass: () => ({ armorTypes, weaponTypes: weaponTypes.map(weaponType => ({ weaponType })), rangedWeaponTypes }),
				getPlayerSpec: () => ({ canDualWield }),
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
		setFilters = vi.fn((next: DatabaseFilters) => {
			filters = next;
		});
	});

	it('renders nothing while closed', () => {
		setup({}, { open: false });
		expect(rootElem.querySelector('[data-testid="filters-menu"]')).toBeNull();
	});

	it('always offers the general, source and raid sections', () => {
		setup({ armorTypes: [] }, { slot: ItemSlot.ItemSlotTrinket1 });
		expect(sections()).toEqual(['gear_tab.gear_picker.filters.general', 'gear_tab.gear_picker.filters.source', 'gear_tab.gear_picker.filters.raids']);
	});

	it('adds the armor type section to an armor slot, and only for a class with more than one', () => {
		setup();
		expect(sections()).toContain('gear_tab.gear_picker.armor_type');
		expect(pickerIds()).toContain(`filters-armor-type-${ArmorType.ArmorTypePlate}`);

		setup({ armorTypes: [ArmorType.ArmorTypePlate] });
		expect(sections()).not.toContain('gear_tab.gear_picker.armor_type');
	});

	it('gives a weapon slot the weapon type and speed sections instead', () => {
		setup({ weaponTypes: [WeaponType.WeaponTypeAxe, WeaponType.WeaponTypeSword] }, { slot: ItemSlot.ItemSlotMainHand });

		expect(sections()).toEqual([
			'gear_tab.gear_picker.filters.general',
			'gear_tab.gear_picker.filters.source',
			'gear_tab.gear_picker.filters.raids',
			'gear_tab.gear_picker.weapon_type',
			'gear_tab.gear_picker.weapon_speed',
		]);
		expect(pickerIds()).toContain(`filters-weapon-type-${WeaponType.WeaponTypeSword}`);
		expect(sections()).not.toContain('gear_tab.gear_picker.armor_type');
	});

	it('adds the off hand speed and ranged sections only for a spec that can dual wield and a class with ranged weapons', () => {
		setup({ weaponTypes: [WeaponType.WeaponTypeAxe] }, { slot: ItemSlot.ItemSlotMainHand });
		expect(pickerIds()).not.toContain('filters-min-oh-weapon-speed');
		expect(sections()).not.toContain('gear_tab.gear_picker.ranged_weapon_type');

		setup({ weaponTypes: [WeaponType.WeaponTypeAxe], canDualWield: true }, { slot: ItemSlot.ItemSlotMainHand });
		expect(pickerIds()).toEqual(expect.arrayContaining(['filters-min-oh-weapon-speed', 'filters-max-oh-weapon-speed']));
	});

	// TBC's ranged weapons live in their own slot, so the ranged sections belong to it and never to
	// a melee weapon slot.
	it('keeps the ranged sections off a melee weapon slot', () => {
		setup({ weaponTypes: [WeaponType.WeaponTypeAxe], rangedWeaponTypes: [RangedWeaponType.RangedWeaponTypeBow] }, { slot: ItemSlot.ItemSlotMainHand });
		expect(sections()).not.toContain('gear_tab.gear_picker.ranged_weapon_type');
	});

	it('gives the ranged slot the ranged type and speed sections', () => {
		setup(
			{ weaponTypes: [WeaponType.WeaponTypeAxe], rangedWeaponTypes: [RangedWeaponType.RangedWeaponTypeBow, RangedWeaponType.RangedWeaponTypeGun] },
			{ slot: ItemSlot.ItemSlotRanged },
		);
		expect(sections()).toEqual([
			'gear_tab.gear_picker.filters.general',
			'gear_tab.gear_picker.filters.source',
			'gear_tab.gear_picker.filters.raids',
			'gear_tab.gear_picker.ranged_weapon_type',
			'gear_tab.gear_picker.ranged_weapon_speed',
		]);
		expect(sections()).not.toContain('gear_tab.gear_picker.weapon_type');
	});

	// One ranged weapon type is no choice at all, so the sections are not worth the space.
	it('hides the ranged sections from a class with a single ranged weapon type', () => {
		setup({ rangedWeaponTypes: [RangedWeaponType.RangedWeaponTypeGun] }, { slot: ItemSlot.ItemSlotRanged });
		expect(sections()).not.toContain('gear_tab.gear_picker.ranged_weapon_type');
	});

	it('shows an unset item level bound as an empty field rather than a zero', () => {
		filters = DatabaseFilters.create({ minIlvl: 0, maxIlvl: 528 });
		setup();

		expect(rootElem.querySelector<HTMLInputElement>('#filters-min-ilvl')!.value).toBe('');
		expect(rootElem.querySelector<HTMLInputElement>('#filters-max-ilvl')!.value).toBe('528');
	});

	it('portals into the sim root for the spec theme, writes a source toggle and a faction pick back through the sim, and closes on its own close button', () => {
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

		const select = rootElem.querySelector<HTMLSelectElement>('#filters-faction-restriction')!;

		expect(Array.from(select.options).map(option => Number(option.value))).toEqual([
			UIItem_FactionRestriction.UNSPECIFIED,
			UIItem_FactionRestriction.ALLIANCE_ONLY,
			UIItem_FactionRestriction.HORDE_ONLY,
		]);

		select.value = String(UIItem_FactionRestriction.HORDE_ONLY);
		fireEvent.change(select);
		expect(setFilters.mock.lastCall![0].factionRestriction).toBe(UIItem_FactionRestriction.HORDE_ONLY);

		fireEvent.click(rootElem.querySelector<HTMLButtonElement>('[data-testid="filters-menu"] [data-testid="sim-dialog-close"]')!);
		expect(onOpenChange).toHaveBeenCalledWith(false);
	});

	describe('the mob type section', () => {
		const items = [UIItem.create({ mobTypes: [MobType.MobTypeUndead, MobType.MobTypeDemon] }), UIItem.create({ mobTypes: [MobType.MobTypeUndead] })];

		it('offers each mob type some item has a bonus against, once and in enum order', () => {
			setup({}, {}, items);

			expect(sections()).toContain('gear_tab.gear_picker.filters.mob_types');
			expect(pickerIds().filter(id => id.startsWith('filters-mob-type-'))).toEqual([
				`filters-mob-type-${MobType.MobTypeDemon}`,
				`filters-mob-type-${MobType.MobTypeUndead}`,
			]);
		});

		it('is absent when no item names a mob type', () => {
			setup({}, {}, [UIItem.create({})]);
			expect(sections()).not.toContain('gear_tab.gear_picker.filters.mob_types');
		});

		it('keeps a stored pick no item carries on offer, so it can be cleared', () => {
			filters = DatabaseFilters.create({ mobTypes: [MobType.MobTypeBeast] });
			setup({}, {}, items);

			const beast = rootElem.querySelector<HTMLInputElement>(`#filters-mob-type-${MobType.MobTypeBeast}`)!;
			expect(beast.checked).toBe(true);
			fireEvent.click(beast);
			expect(setFilters.mock.lastCall![0].mobTypes).toEqual([]);
		});

		it('writes a checked mob type into the filters', () => {
			setup({}, {}, items);

			fireEvent.click(rootElem.querySelector<HTMLInputElement>(`#filters-mob-type-${MobType.MobTypeUndead}`)!);
			expect(setFilters.mock.lastCall![0].mobTypes).toEqual([MobType.MobTypeUndead]);
		});
	});
});
