import { saveEnchantPreset, setEnchantPresetChecked } from '@features/enchant-presets/model/enchant_presets';
import { ArmorType, Class, EquipmentSpec, ItemSlot, ItemSpec, ItemType } from '@generated/proto/common';
import { BulkEnchantPreset, BulkSelection, UIDatabase } from '@generated/proto/ui';
import i18n from '@i18n/config';
import type { Player } from '@sim/player/player';
import { bulkState, seedBulkSettings } from '@sim/settings/bulk_settings';
import { batch } from '@sim/state/batch';
import type { BulkMode } from '@sim/state/sim_store';
import { makeIndividualSim, serveDatabase } from '@testing/sim/individual_sim';
import { makeUIItem } from '@testing/storybook/fixtures/protos';
import { toastManager } from '@ui-kit/Toast';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { setDropsExcluded, setDropsSources } from './drops/settings';
import { addBulkItems, loadEquippedBulkItems, seedBulkPickerGroups } from './gear/items';
import { setBulkMode } from './mode';
import { applyBulkSelection, bulkSelectionOf } from './selection';

vi.mock('@sim/workers/worker_pool', async () => (await import('@testing/sim/worker_pool')).idleWorkerPool());
vi.mock('@ui-kit/Toast', () => ({ toastManager: { add: vi.fn() } }));

const HELM = makeUIItem({ id: 1000, name: 'Helm', type: ItemType.ItemTypeHead, armorType: ArmorType.ArmorTypeCloth, unique: false });
const HELM2 = makeUIItem({ id: 1003, name: 'Second Helm', type: ItemType.ItemTypeHead, armorType: ArmorType.ArmorTypeCloth, unique: false });
const RING = makeUIItem({ id: 1001, name: 'Ring', type: ItemType.ItemTypeFinger, unique: false });
const ROBE = makeUIItem({ id: 1002, name: 'Robe', type: ItemType.ItemTypeChest, classAllowlist: [Class.ClassMage] });
const MECHANAR = 'heroic:3849:19220';
const BOTANICA = 'drop:3847:17977';

const helmSpec = ItemSpec.create({ id: HELM.id, enchant: 2543 });
const ringSpec = ItemSpec.create({ id: RING.id, randomSuffix: 12727 });
const undead = BulkEnchantPreset.create({ name: 'Undead', slots: [{ slot: ItemSlot.ItemSlotBack, effectIds: [849] }], checked: true });
const beasts = BulkEnchantPreset.create({ name: 'Beasts', slots: [{ slot: ItemSlot.ItemSlotHead, effectIds: [1503] }] });

const savePresets = (player: Player<any>, ...presets: BulkEnchantPreset[]) =>
	presets.forEach(preset => {
		saveEnchantPreset(player, preset);
		setEnchantPresetChecked(player, preset.name, preset.checked);
	});

beforeAll(() => serveDatabase(UIDatabase.create({ items: [HELM, HELM2, RING, ROBE] })));

beforeEach(() => vi.mocked(toastManager.add).mockClear());

// A warrior with the batch seeded as the page seeds it, on the given mode.
const batchPlayer = async (mode: BulkMode, powerTools = false) => {
	const { sim, player } = await makeIndividualSim();
	sim.setShowPowerTools(powerTools);
	seedBulkSettings(player);
	seedBulkPickerGroups(player);
	setBulkMode(player, mode);
	return player;
};

describe('bulkSelectionOf', () => {
	it('reads the Drops sources and deselected items, and they load back', async () => {
		const sender = await batchPlayer('drops');
		setDropsSources(sender, [MECHANAR, BOTANICA]);
		setDropsExcluded(sender, [7, 3]);

		const selection = bulkSelectionOf(sender);
		const viewer = await batchPlayer('drops');
		applyBulkSelection(viewer, BulkSelection.fromJson(BulkSelection.toJson(selection)));

		expect(selection.combinations).toBeUndefined();
		expect(bulkState(viewer).dropsSources).toEqual([BOTANICA, MECHANAR]);
		expect(bulkState(viewer).dropsExcluded).toEqual([3, 7]);
	});

	it('reads the Combinations items with their enchant and suffix, and they load back', async () => {
		const sender = await batchPlayer('gear');
		addBulkItems(sender, [helmSpec, ringSpec], true);

		const selection = bulkSelectionOf(sender);
		const viewer = await batchPlayer('gear');
		applyBulkSelection(viewer, BulkSelection.fromJson(BulkSelection.toJson(selection)));

		expect(selection.drops).toBeUndefined();
		expect(bulkState(viewer).items).toEqual([helmSpec, ringSpec]);
	});

	it.each<BulkMode>(['drops', 'gear'])('gives an empty selection for an empty %s selection', async mode => {
		expect(bulkSelectionOf(await batchPlayer(mode))).toEqual(BulkSelection.create());
	});

	it('gives an empty selection in Builds, whatever the other modes hold', async () => {
		const player = await batchPlayer('builds', true);
		setDropsSources(player, [MECHANAR]);
		addBulkItems(player, [helmSpec], true);

		expect(bulkSelectionOf(player)).toEqual(BulkSelection.create());
	});

	it('reads the Combinations items for a stored Builds with power tools off, as the tab shows Combinations', async () => {
		const player = await batchPlayer('builds');
		addBulkItems(player, [helmSpec], true);

		expect(bulkSelectionOf(player).combinations?.items).toEqual([helmSpec]);
	});

	it.each<[BulkMode, boolean]>([
		['drops', false],
		['gear', false],
		['builds', true],
	])('reads every enchant preset with its tick in %s, as copies', async (mode, powerTools) => {
		const player = await batchPlayer(mode, powerTools);
		savePresets(player, undead, beasts);

		const presets = bulkSelectionOf(player).enchantPresets?.presets;

		expect(presets).toEqual([undead, beasts]);
		expect(presets?.[0]).not.toBe(bulkState(player).enchantPresets[0]);
	});
});

describe('applyBulkSelection', () => {
	it('changes nothing when an empty selection is applied', async () => {
		const viewer = await batchPlayer('drops');
		setDropsSources(viewer, [BOTANICA]);
		setDropsExcluded(viewer, [9]);
		addBulkItems(viewer, [ringSpec], true);

		applyBulkSelection(viewer, BulkSelection.create());

		expect(bulkState(viewer).dropsSources).toEqual([BOTANICA]);
		expect(bulkState(viewer).dropsExcluded).toEqual([9]);
		expect(bulkState(viewer).items).toEqual([ringSpec]);
	});

	it('replaces the Drops selection and leaves the Combinations items as they are', async () => {
		const viewer = await batchPlayer('drops');
		setDropsSources(viewer, [BOTANICA]);
		setDropsExcluded(viewer, [9]);
		addBulkItems(viewer, [ringSpec], true);

		applyBulkSelection(viewer, BulkSelection.create({ drops: { sources: [MECHANAR] } }));

		expect(bulkState(viewer).dropsSources).toEqual([MECHANAR]);
		expect(bulkState(viewer).dropsExcluded).toEqual([]);
		expect(bulkState(viewer).items).toEqual([ringSpec]);
	});

	it('replaces the Combinations items and leaves the Drops selection as it is', async () => {
		const viewer = await batchPlayer('gear');
		setDropsSources(viewer, [BOTANICA]);
		setDropsExcluded(viewer, [9]);
		addBulkItems(viewer, [ringSpec], true);

		applyBulkSelection(viewer, BulkSelection.create({ combinations: { items: [helmSpec] } }));

		expect(bulkState(viewer).items).toEqual([helmSpec]);
		expect(bulkState(viewer).dropsSources).toEqual([BOTANICA]);
		expect(bulkState(viewer).dropsExcluded).toEqual([9]);
	});

	it('measures the picks against the gear an open batch has just loaded', async () => {
		const viewer = await batchPlayer('gear');
		const wear = (id: number) => viewer.setGear(viewer.sim.db.lookupEquipmentSpec(EquipmentSpec.create({ items: [ItemSpec.create({ id })] })));
		wear(HELM.id);
		loadEquippedBulkItems(viewer);

		batch(() => {
			wear(HELM2.id);
			applyBulkSelection(viewer, BulkSelection.create({ combinations: { items: [helmSpec] } }));
		});

		expect(bulkState(viewer).items).toEqual([helmSpec]);
	});

	it('leaves out the items the character cannot wear, and says how many in one toast', async () => {
		const viewer = await batchPlayer('gear');

		applyBulkSelection(
			viewer,
			BulkSelection.create({ combinations: { items: [ItemSpec.create({ id: ROBE.id }), helmSpec, ItemSpec.create({ id: 99999 })] } }),
		);

		expect(bulkState(viewer).items).toEqual([helmSpec]);
		expect(vi.mocked(toastManager.add).mock.calls.map(([toast]) => toast.body)).toEqual([i18n.t('bulk_tab.notifications.items_unwearable', { count: 2 })]);
	});

	it('merges the enchant presets the selection holds, and leaves them as they are when it holds none', async () => {
		const viewer = await batchPlayer('drops');
		savePresets(viewer, beasts);

		applyBulkSelection(viewer, BulkSelection.create({ drops: { sources: [MECHANAR] } }));
		expect(bulkState(viewer).enchantPresets).toEqual([beasts]);

		applyBulkSelection(viewer, BulkSelection.create({ enchantPresets: { presets: [undead] } }));
		expect(bulkState(viewer).enchantPresets).toEqual([beasts, undead]);
	});

	it('unchecks every enchant preset for a part that holds none', async () => {
		const viewer = await batchPlayer('drops');
		savePresets(viewer, undead);

		applyBulkSelection(viewer, BulkSelection.fromJson({ enchantPresets: {} }));

		expect(bulkState(viewer).enchantPresets.map(preset => preset.checked)).toEqual([false]);
	});

	it('raises no toast when every item fits', async () => {
		applyBulkSelection(await batchPlayer('gear'), BulkSelection.create({ combinations: { items: [helmSpec, ringSpec] } }));

		expect(toastManager.add).not.toHaveBeenCalled();
	});
});
