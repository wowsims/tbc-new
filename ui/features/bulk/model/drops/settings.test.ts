import { saveEnchantPreset, setEnchantPresetChecked } from '@features/enchant-presets/model/enchant_presets';
import { BulkEnchantSlotOptions, PrecisionMetric } from '@generated/proto/api';
import { ArmorType, Class, Faction, HandType, ItemSlot, ItemType, WeaponType } from '@generated/proto/common';
import { DatabaseFilters, DungeonDifficulty, Expansion, UIEnchant, type UIItem } from '@generated/proto/ui';
import { BulkSimItemSlot } from '@sim/bulk/utils';
import type { Player } from '@sim/player/player';
import type { PlayerSpec } from '@sim/player/player_spec';
import { PlayerSpecs } from '@sim/player/specs';
import { Gear } from '@sim/proto/gear';
import { bulkState, loadStoredBulkDropsSettings } from '@sim/settings/bulk_settings';
import { ROUND_DEFAULT_TARGET_ERROR_PCT } from '@sim/wasm/rounds_constants_auto_gen';
import { makeBulkPlayer } from '@testing/sim/bulk_player';
import { dropSource } from '@testing/storybook/fixtures/bulk-drops';
import { makeEquippedItem } from '@testing/storybook/fixtures/gear';
import { makeUIItem } from '@testing/storybook/fixtures/protos';
import { beforeEach, describe, expect, it } from 'vitest';

import { dropsDefaultFilters, dropsHiddenIds } from './filters';
import {
	dropsRequestSettings,
	dropsSetupFor,
	setDropsCombinedGain,
	setDropsExcluded,
	setDropsFilters,
	setDropsHideDowngrades,
	setDropsItemOrder,
	setDropsItemsSelected,
	setDropsMetric,
	setDropsOrder,
	setDropsSources,
	setDropsTarget,
	setDropsView,
} from './settings';

const NETHEKURSE = 'drop:3714:16807';
const KARGATH = 'drop:3714:16808';
const CLOAK_AGILITY = 368;
const CLOAK_ARMOR = 2662;

const SHATTERED_HALLS = 3714;
const drop = (npcId: number, zoneId = SHATTERED_HALLS) => dropSource(zoneId, npcId);

const item = (id: number, type: ItemType, npcId = 16807, fields: Partial<UIItem> = {}): UIItem =>
	makeUIItem({
		id,
		name: `Item ${id}`,
		type,
		armorType: ArmorType.ArmorTypePlate,
		phase: 1,
		sources: [drop(npcId)],
		ilvl: 115,
		...fields,
	});

const CLOAK = item(101, ItemType.ItemTypeBack);
const CHEST = item(205, ItemType.ItemTypeChest);
const WORN_HELM = item(150, ItemType.ItemTypeHead);
const BOOTS = item(310, ItemType.ItemTypeFeet, 16808, { ilvl: 85 });
const ITEMS = [CHEST, WORN_HELM, CLOAK, BOOTS];

let player: Player<any>;
let filters: DatabaseFilters;
let items: UIItem[];

beforeEach(() => {
	filters = DatabaseFilters.create();
	items = ITEMS;
	player = makeBulkPlayer({
		getGear: () => new Gear({ [ItemSlot.ItemSlotHead]: makeEquippedItem({ item: WORN_HELM }) }),
		getFaction: () => Faction.Alliance,
		getSpec: () => player.getPlayerSpec().specID,
		getClass: () => player.getPlayerSpec().classID,
		getEnchants: (slot: ItemSlot) =>
			slot === ItemSlot.ItemSlotBack ? [UIEnchant.create({ effectId: CLOAK_AGILITY }), UIEnchant.create({ effectId: CLOAK_ARMOR })] : [],
		sim: {
			getPhase: () => 1,
			getFilters: () => filters,
			db: { getAllItems: () => items, getZone: () => ({ name: 'Zone', expansion: Expansion.ExpansionTbc }), getNpc: () => undefined },
		},
	});
	saveEnchantPreset(player, { name: 'Agility', slots: [{ slot: ItemSlot.ItemSlotBack, effectIds: [CLOAK_AGILITY] }] });
	saveEnchantPreset(player, { name: 'Armor', slots: [{ slot: ItemSlot.ItemSlotBack, effectIds: [CLOAK_ARMOR] }] });
});

const sentIds = () => dropsRequestSettings(player).items.map(spec => spec.id);
const settingsVersion = () => bulkState(player).v.settings;

describe('dropsRequestSettings', () => {
	it('sends the selected items sorted, one change at a time, with the enchant pool of the presets Gear has ticked', () => {
		setDropsSources(player, [NETHEKURSE]);
		setEnchantPresetChecked(player, 'Agility', true);

		const settings = dropsRequestSettings(player);

		expect(settings.items.map(spec => spec.id)).toEqual([101, 205]);
		expect(settings.singleChange).toBe(true);
		expect(settings.enchants).toEqual([BulkEnchantSlotOptions.create({ slot: ItemSlot.ItemSlotBack, effectIds: [CLOAK_AGILITY] })]);
		expect(settings.freezeRingSlot).toBe(0);
	});

	it('sends nothing worn and nothing the user deselected', () => {
		setDropsSources(player, [NETHEKURSE, KARGATH]);
		setDropsItemsSelected(player, [205], false);

		expect(dropsSetupFor(player).list.items.map(entry => [entry.item.id, entry.worn, entry.excluded])).toEqual([
			[101, false, false],
			[150, true, false],
			[205, false, true],
			[310, false, false],
		]);
		expect(sentIds()).toEqual([101, 310]);
	});
});

describe('dropsSetupFor and the gear picker’s level filters', () => {
	it('lists and sends every item whatever Min ilvl and Max ilvl the gear picker sets', () => {
		filters.minIlvl = 30;
		filters.maxIlvl = 30;
		setDropsSources(player, [NETHEKURSE, KARGATH]);

		const { tree, list } = dropsSetupFor(player);

		expect([tree.flatMap(node => node.leafKeys), list.items.map(entry => entry.item.id), sentIds()]).toEqual([
			[NETHEKURSE, KARGATH],
			[101, 150, 205, 310],
			[101, 205, 310],
		]);
	});
});

describe('dropsSetupFor hand groups', () => {
	const SHIELD = item(401, ItemType.ItemTypeWeapon, 16807, { handType: HandType.HandTypeOffHand, weaponType: WeaponType.WeaponTypeShield });
	const SWORD = item(402, ItemType.ItemTypeWeapon, 16807, { handType: HandType.HandTypeOneHand });
	const weaponSlotsOf = (playerSpec: PlayerSpec<any>) => {
		items = [...ITEMS, SHIELD, SWORD];
		player.getPlayerSpec = () => playerSpec;
		setDropsSources(player, [NETHEKURSE]);
		return dropsSetupFor(player)
			.list.items.filter(entry => entry.item.type === ItemType.ItemTypeWeapon)
			.map(entry => [entry.item.id, entry.bulkSlot]);
	};

	it('groups a Protection Warrior’s shield under Off Hand and its one-hander under Weapons, and sends each once', () => {
		expect(weaponSlotsOf(PlayerSpecs.ProtectionWarrior)).toEqual([
			[SHIELD.id, BulkSimItemSlot.ItemSlotOffHand],
			[SWORD.id, BulkSimItemSlot.ItemSlotHandWeapon],
		]);
		expect(sentIds()).toEqual([CLOAK.id, CHEST.id, SHIELD.id, SWORD.id]);
	});

	it('groups a DPS Warrior’s shield with its one-hander under Weapons', () => {
		expect(weaponSlotsOf(PlayerSpecs.DpsWarrior)).toEqual([
			[SHIELD.id, BulkSimItemSlot.ItemSlotHandWeapon],
			[SWORD.id, BulkSimItemSlot.ItemSlotHandWeapon],
		]);
	});
});

describe('dropsSetupFor item level cutoff', () => {
	const RAMPARTS = 3562;
	const GARGOLMAR = `drop:${RAMPARTS}:17306`;
	const HEROIC_GARGOLMAR = `heroic:${RAMPARTS}:17306`;
	const normal = drop(17306, RAMPARTS);
	const heroic = dropSource(RAMPARTS, 17306, DungeonDifficulty.DifficultyHeroic);
	const leafKeys = () => dropsSetupFor(player).tree.flatMap(node => node.leafKeys);

	it('leaves a dungeon with no drop of level 100 out of the tree, and a stored selection of it sends nothing', () => {
		items = [
			...ITEMS,
			item(400, ItemType.ItemTypeLegs, 0, { sources: [normal], ilvl: 85 }),
			item(401, ItemType.ItemTypeWrist, 0, { sources: [normal, drop(16808)], ilvl: 85 }),
		];
		setDropsSources(player, [NETHEKURSE, GARGOLMAR]);

		expect(leafKeys()).toEqual([NETHEKURSE, KARGATH]);
		expect(sentIds()).toEqual([101, 205]);
		// The item Kargath drops too stays under him.
		setDropsSources(player, [KARGATH]);
		expect(sentIds()).toEqual([310, 401]);
	});

	it('keeps the Heroic of a dungeon it leaves out, and reads its level from the drops of every class', () => {
		items = [
			...ITEMS,
			item(400, ItemType.ItemTypeLegs, 0, { sources: [normal, heroic], ilvl: 85 }),
			item(401, ItemType.ItemTypeChest, 0, { sources: [heroic], ilvl: 115, classAllowlist: [Class.ClassMage] }),
		];
		setDropsSources(player, [GARGOLMAR, HEROIC_GARGOLMAR]);

		expect(leafKeys()).toEqual([HEROIC_GARGOLMAR, NETHEKURSE, KARGATH]);
		expect(sentIds()).toEqual([400]);
	});
});

describe('Drops setters', () => {
	const stored = () => loadStoredBulkDropsSettings(player);

	it('holds the defaults while nothing is stored', () => {
		expect(stored()).toBeNull();
		expect(bulkState(player)).toMatchObject({
			dropsSources: [],
			dropsExcluded: [],
			dropsView: 'sources',
			dropsOrder: 'recommended',
			dropsItemOrder: 'slot',
			dropsHideDowngrades: false,
			dropsFilters: null,
			dropsCombinedGain: false,
			dropsTarget: ROUND_DEFAULT_TARGET_ERROR_PCT,
		});
	});

	it('stores every setting in one blob, so a later setter keeps the ones before', () => {
		setDropsSources(player, [NETHEKURSE]);
		setDropsExcluded(player, [205]);
		setDropsView(player, 'items');
		setDropsOrder(player, 'zone');
		setDropsItemOrder(player, 'slot');
		setDropsHideDowngrades(player, true);
		setDropsCombinedGain(player, true);
		setDropsTarget(player, 0.35);
		setDropsMetric(player, PrecisionMetric.PrecisionMetricTmi);
		const narrowed = DatabaseFilters.create({ ...dropsDefaultFilters(player.getPlayerClass()), minIlvl: 55 });
		setDropsFilters(player, narrowed);

		expect(stored()).toEqual({
			dropsSources: [NETHEKURSE],
			dropsExcluded: [205],
			dropsView: 'items',
			dropsOrder: 'zone',
			dropsItemOrder: 'slot',
			dropsHideDowngrades: true,
			dropsFilters: narrowed,
			dropsCombinedGain: true,
			dropsTarget: 0.35,
			dropsMetric: PrecisionMetric.PrecisionMetricTmi,
		});
	});

	it('stores the sources, excluded ids and target, each bumping the count', () => {
		const steps: Array<[() => void, () => unknown, unknown]> = [
			[() => setDropsSources(player, [KARGATH, NETHEKURSE]), () => stored()?.dropsSources, [KARGATH, NETHEKURSE].sort()],
			[() => setDropsExcluded(player, [310, 101, 310]), () => stored()?.dropsExcluded, [101, 310]],
			[() => setDropsItemsSelected(player, [205, 101], false), () => stored()?.dropsExcluded, [101, 205, 310]],
			[() => setDropsItemsSelected(player, [101], true), () => stored()?.dropsExcluded, [205, 310]],
			[() => setDropsTarget(player, 0.5), () => stored()?.dropsTarget, 0.5],
		];
		for (const [step, stored, expected] of steps) {
			const before = settingsVersion();
			step();
			expect(stored()).toEqual(expected);
			expect(settingsVersion()).toBe(before + 1);
		}
		const { dropsSources, dropsExcluded } = bulkState(player);
		expect([dropsSources, dropsExcluded]).toEqual([[NETHEKURSE, KARGATH].sort(), [205, 310]]);
	});

	it('stores the view without recounting', () => {
		const before = settingsVersion();
		setDropsView(player, 'items');
		expect([bulkState(player).dropsView, stored()?.dropsView, settingsVersion()]).toEqual(['items', 'items', before]);
	});

	it('stores the Sources order without recounting', () => {
		const before = settingsVersion();
		setDropsOrder(player, 'upgrades');
		expect([bulkState(player).dropsOrder, stored()?.dropsOrder, settingsVersion()]).toEqual(['upgrades', 'upgrades', before]);
	});

	it('stores the Items order without recounting', () => {
		const before = settingsVersion();
		setDropsItemOrder(player, 'slot');
		expect([bulkState(player).dropsItemOrder, stored()?.dropsItemOrder, settingsVersion()]).toEqual(['slot', 'slot', before]);
	});

	it('stores the Combined gain tick without recounting', () => {
		const before = settingsVersion();
		setDropsCombinedGain(player, true);
		expect([bulkState(player).dropsCombinedGain, stored()?.dropsCombinedGain, settingsVersion()]).toEqual([true, true, before]);
	});

	it('stores no filters until they are set, then stores them without recounting', () => {
		expect(bulkState(player).dropsFilters).toBeNull();

		const before = settingsVersion();
		const narrowed = DatabaseFilters.create({ ...dropsDefaultFilters(player.getPlayerClass()), armorTypes: [ArmorType.ArmorTypeMail], minIlvl: 55 });
		setDropsFilters(player, narrowed);

		expect([bulkState(player).dropsFilters, stored()?.dropsFilters, settingsVersion()]).toEqual([narrowed, narrowed, before]);
	});
});

describe('Drops filters', () => {
	it('leave a selected item the filters hide in the request', () => {
		setDropsSources(player, [NETHEKURSE]);
		const sent = sentIds();
		expect(sent).toContain(CHEST.id);

		setDropsFilters(player, DatabaseFilters.create({ ...dropsDefaultFilters(player.getPlayerClass()), armorTypes: [ArmorType.ArmorTypeMail] }));

		expect(dropsHiddenIds(dropsSetupFor(player).list, bulkState(player).dropsFilters!).has(CHEST.id)).toBe(true);
		expect(sentIds()).toEqual(sent);
	});
});
