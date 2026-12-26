import { ConsumesSpec, EquipmentSpec, ItemSpec, ItemSwap, WeaponType } from '@generated/proto/common';
import { Consumable } from '@generated/proto/db';
import { SavedTalents, UIItem } from '@generated/proto/ui';
import { Stats } from '@sim/proto/stats';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@i18n/config', () => ({ default: { t: (key: string) => key } }));
vi.mock('@i18n/localization', () => ({ translatePresetConfigurationCategory: (category: string) => `category:${category}` }));

const { buildCategories, isBuildActive } = await import('./preset_build_state');

const build = (parts: Record<string, unknown>) => ({ name: 'P1', ...parts }) as any;

describe('buildCategories', () => {
	it('names each top-level category a build carries, and never the build name', () => {
		expect(buildCategories(build({ gear: {}, talents: {} }))).toEqual(['category:gear', 'category:talents']);
	});

	// `encounter`, `settings` and `reforgeSettings` are excluded from the key walk and then added back
	// by their own rules, so a build carrying only `encounter.encounter` still lists the category.
	it('reads the encounter category off the nested field rather than the key', () => {
		expect(buildCategories(build({ encounter: {} }))).toEqual([]);
		expect(buildCategories(build({ encounter: { encounter: {} } }))).toEqual(['category:encounter']);
	});

	it('folds every settings key except the named ones into one label, and lists buffs once', () => {
		expect(buildCategories(build({ settings: { specOptions: {}, consumables: {}, race: 1, buffs: {}, raidBuffs: {}, partyBuffs: {} } }))).toEqual([
			'common.preset.buffs',
			'common.preset.class_spec_options',
			'common.preset.consumables',
			'common.preset.other_settings',
		]);
	});

	it('names the debuffs settings key separately from the buffs', () => {
		expect(buildCategories(build({ settings: { debuffs: {}, buffs: {} } }))).toEqual(['common.preset.buffs', 'common.preset.debuffs']);
	});

	it('de-duplicates and sorts, so two settings keys of the same kind read once', () => {
		const categories = buildCategories(build({ settings: { race: 1, profession1: 2 } }));
		expect(categories).toEqual(['common.preset.other_settings']);
	});

	// Each of these is excluded from the key walk and re-added by its own rule, so it reads once.
	it('names each specially-handled category exactly once', () => {
		expect(buildCategories(build({ reforgeSettings: {} }))).toEqual(['common.preset.reforge_settings']);
		expect(buildCategories(build({ epWeights: {} }))).toEqual(['common.preset.stat_weights']);
	});

	it('lists a build swap set under gear', () => {
		expect(buildCategories(build({ gear: {}, itemSwap: {} }))).toEqual(['category:gear']);
	});
});

describe('isBuildActive', () => {
	const gear = EquipmentSpec.create({ items: [ItemSpec.create({ id: 1 })] });
	const swapWith = (id: number) => ItemSwap.create({ items: [ItemSpec.create(), ItemSpec.create({ id })] });
	const hostWithSwap = (itemSwap: ItemSwap) => ({ player: { itemSwapSettings: { getEnableItemSwap: () => true, toProto: () => itemSwap } } }) as any;

	it('does not light up a build whose gear matches while its talents do not', () => {
		const preset = build({ gear: { gear }, talents: { data: SavedTalents.create({ talentsString: '1-2-3' }) } });
		const host = {
			player: { getGear: () => ({ asSpec: () => gear }), getTalentsString: () => '3-2-1', itemSwapSettings: { getEnableItemSwap: () => false } },
		} as any;

		expect(isBuildActive(preset, host)).toBe(false);
	});

	it('does not match a build without a swap set while item swap is on', () => {
		expect(isBuildActive(build({ settings: { name: 'P1' } }), hostWithSwap(swapWith(15257)))).toBe(false);
	});

	// The live swap always carries a prepull stats message. A preset's JSON leaves it out.
	it('matches a swap set without prepull stats against the live all-zero ones', () => {
		const live = { ...swapWith(15257), prepullBonusStats: new Stats().toProto() };

		expect(isBuildActive(build({ itemSwap: { itemSwap: swapWith(15257) } }), hostWithSwap(live))).toBe(true);
		expect(isBuildActive(build({ itemSwap: { itemSwap: swapWith(9449) } }), hostWithSwap(live))).toBe(false);
	});

	it('compares the swap set of the settings the same way', () => {
		const live = { ...swapWith(15257), prepullBonusStats: new Stats().toProto() };
		const withSwap = (id: number) => build({ settings: { name: 'P1', playerOptions: { enableItemSwap: true, itemSwap: swapWith(id) } } });

		expect(isBuildActive(withSwap(15257), hostWithSwap(live))).toBe(true);
		expect(isBuildActive(withSwap(9449), hostWithSwap(live))).toBe(false);
	});

	it('compares consumables with the stones fitted to the worn weapons and the swap weapons, and without one no weapon takes', () => {
		const STONE = 1;
		const FITTED = 2;
		const hands = (item: UIItem, fit: (consumes: ConsumesSpec) => ConsumesSpec) => ({
			getEquippedItem: () => ({ item }),
			adjustImbues: fit,
			adjustSwapImbues: fit,
		});
		const hostHolding = (weaponType: WeaponType, live: Partial<ConsumesSpec>, fitted: Partial<ConsumesSpec>) => {
			const set = hands(UIItem.create({ weaponType }), consumes => ConsumesSpec.create({ ...consumes, ...fitted }));
			return {
				sim: { db: { getConsumable: (id: number) => (id ? Consumable.create({ id }) : undefined) } },
				player: {
					getConsumes: () => ConsumesSpec.create(live),
					getGear: () => set,
					itemSwapSettings: { getEnableItemSwap: () => false, getGear: () => set },
				},
			} as any;
		};
		const preset = build({ settings: { consumables: ConsumesSpec.create({ mhImbueId: STONE, swapMhImbueId: STONE }) } });

		const fitted = { mhImbueId: FITTED, swapMhImbueId: FITTED };
		expect(isBuildActive(preset, hostHolding(WeaponType.WeaponTypeSword, fitted, fitted))).toBe(true);
		expect(isBuildActive(preset, hostHolding(WeaponType.WeaponTypeSword, {}, fitted))).toBe(false);
		// The hidden fields put the stones aside, which the preset still names.
		expect(isBuildActive(preset, hostHolding(WeaponType.WeaponTypeShield, {}, {}))).toBe(true);
	});
});
