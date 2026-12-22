// What a JSON export writes of the batch tab, and what importing it leaves on another page.
import { setDropsExcluded, setDropsSources } from '@features/bulk/model/drops/settings';
import { addBulkItems, seedBulkPickerGroups } from '@features/bulk/model/gear/items';
import { initBulk } from '@features/bulk/model/init';
import { setBulkMode } from '@features/bulk/model/mode';
import { saveEnchantPreset, setEnchantPresetChecked } from '@features/enchant-presets/model/enchant_presets';
import { APLRotation } from '@generated/proto/apl';
import { ArmorType, ConsumesSpec, EquipmentSpec, ItemSlot, ItemSpec, ItemType } from '@generated/proto/common';
import { IndividualSimSettings, UIDatabase } from '@generated/proto/ui';
import { SimSettingCategories } from '@sim/constants/sim_settings';
import type { Player } from '@sim/player/player';
import { bulkState, loadStoredBulkSettings, loadStoredEnchantPresets, seedBulkSettings } from '@sim/settings/bulk_settings';
import { makeIndividualSim, serveDatabase } from '@testing/sim/individual_sim';
import { makeUIItem } from '@testing/storybook/fixtures/protos';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { createSettingsJson } from '../exporters/json';
import { JSON_IMPORTER } from './json';

vi.mock('@sim/workers/worker_pool', async () => (await import('@testing/sim/worker_pool')).idleWorkerPool());

const HELM = makeUIItem({ id: 1000, name: 'Helm', type: ItemType.ItemTypeHead, armorType: ArmorType.ArmorTypeCloth, unique: false });
const RING = makeUIItem({ id: 1001, name: 'Ring', type: ItemType.ItemTypeFinger, unique: false });
const ringSpec = ItemSpec.create({ id: RING.id, enchant: 2543 });
const SOURCE = 'drop:3849:19220';

beforeAll(() => serveDatabase(UIDatabase.create({ items: [HELM, RING] })));

const saveChecked = (player: Player<any>, name: string, effectIds: number[]) => {
	saveEnchantPreset(player, { name, slots: [{ slot: ItemSlot.ItemSlotBack, effectIds }] });
	setEnchantPresetChecked(player, name, true);
};
const presetTicks = (player: Player<any>) => bulkState(player).enchantPresets.map(preset => [preset.name, preset.checked]);

// A warrior with the batch seeded as the page seeds it, on Combinations.
const batchSim = async () => {
	const built = await makeIndividualSim();
	seedBulkSettings(built.player);
	seedBulkPickerGroups(built.player);
	setBulkMode(built.player, 'gear');
	return built;
};

// A viewer whose gear, talents, rotation, consumables, encounter and UI settings all differ from a fresh page's.
const setUpViewer = async () => {
	const built = await batchSim();
	const { sim, player } = built;
	player.setGear(sim.db.lookupEquipmentSpec(EquipmentSpec.create({ items: [ItemSpec.create({ id: HELM.id })] })));
	player.setTalentsString('05');
	player.setAplRotation(APLRotation.fromJson({ type: 'TypeAPL', priorityList: [{ action: { castSpell: { spellId: { spellId: 23894 } } } }] }));
	player.setConsumes(ConsumesSpec.create({ flaskId: 22854 }));
	sim.encounter.setDuration(123);
	sim.setIterations(4321);
	return built;
};

const exported = (data: string) => IndividualSimSettings.fromJsonString(data);

describe('a JSON export of the batch', () => {
	const sender = async () => {
		const built = await batchSim();
		setDropsSources(built.player, [SOURCE]);
		setDropsExcluded(built.player, [7]);
		addBulkItems(built.player, [ringSpec], true);
		return built;
	};

	it('writes the Combinations items in Combinations, and the Drops selection in Drops', async () => {
		const { host, player } = await sender();

		const combinations = exported(createSettingsJson(host, [SimSettingCategories.Gear, SimSettingCategories.Batch])).batch;
		setBulkMode(player, 'drops');
		const drops = exported(createSettingsJson(host, [SimSettingCategories.Batch])).batch;

		expect([combinations?.drops, combinations?.combinations?.items]).toEqual([undefined, [ringSpec]]);
		expect([drops?.combinations, drops?.drops]).toEqual([undefined, { sources: [SOURCE], excludedItemIds: [7] }]);
	});

	it('writes each item, preset slot and the deselected items on one line', async () => {
		const { host, player } = await sender();
		saveChecked(player, 'Cloak', [849]);
		const linesOf = () =>
			createSettingsJson(host, [SimSettingCategories.Batch])
				.split('\n')
				.map(line => line.trim());

		expect(linesOf()).toContain('{"id":1001,"enchant":2543}');
		setBulkMode(player, 'drops');
		expect(linesOf()).toEqual(expect.arrayContaining(['"excludedItemIds": [7]', '{"slot":"ItemSlotBack","effectIds":[849]}']));
	});
});

describe('importing a JSON export of the batch', () => {
	it('loads a file that holds only the batch into the batch, and changes nothing else', async () => {
		const sender = await batchSim();
		addBulkItems(sender.player, [ringSpec], true);
		const file = createSettingsJson(sender.host, [SimSettingCategories.Batch]);
		const viewer = await setUpViewer();
		const before = IndividualSimSettings.toJsonString(viewer.host.toProto());

		await JSON_IMPORTER.onImport(viewer.host, file);

		expect(IndividualSimSettings.toJsonString(viewer.host.toProto())).toEqual(before);
		expect(bulkState(viewer.player).items).toEqual([ringSpec]);
	});

	it.each([
		['an empty Drops selection', 'drops' as const, false],
		['Builds', 'builds' as const, true],
	])('writes an empty batch for %s with only Batch ticked, and the file changes nothing on import', async (_name, mode, powerTools) => {
		const sender = await batchSim();
		sender.sim.setShowPowerTools(powerTools);
		addBulkItems(sender.player, [ringSpec], true);
		setBulkMode(sender.player, mode);
		const file = createSettingsJson(sender.host, [SimSettingCategories.Batch]);
		const viewer = await setUpViewer();
		addBulkItems(viewer.player, [ringSpec], true);
		const before = IndividualSimSettings.toJsonString(viewer.host.toProto());

		await JSON_IMPORTER.onImport(viewer.host, file);

		expect(JSON.parse(file).batch).toEqual({});
		expect(IndividualSimSettings.toJsonString(viewer.host.toProto())).toEqual(before);
		expect(bulkState(viewer.player).items).toEqual([ringSpec]);
	});

	it("merges the file's enchant presets into the viewer's and stores them", async () => {
		const sender = await batchSim();
		saveChecked(sender.player, 'Undead', [849]);
		saveEnchantPreset(sender.player, { name: 'Beasts', slots: [{ slot: ItemSlot.ItemSlotBack, effectIds: [1503] }] });
		const file = createSettingsJson(sender.host, [SimSettingCategories.Batch]);
		const viewer = await batchSim();
		saveChecked(viewer.player, 'Undead', [1889]);

		await JSON_IMPORTER.onImport(viewer.host, file);

		expect(JSON.parse(file).batch.enchantPresets.presets.map((preset: { name: string }) => preset.name)).toEqual(['Undead', 'Beasts']);
		expect(presetTicks(viewer.player)).toEqual([
			['Undead', false],
			['Undead (2)', true],
			['Beasts', false],
		]);
		expect(loadStoredEnchantPresets(viewer.player)?.presets).toEqual(bulkState(viewer.player).enchantPresets);
	});

	it('leaves the enchant presets as they are when the file holds none', async () => {
		const sender = await batchSim();
		addBulkItems(sender.player, [ringSpec], true);
		const file = createSettingsJson(sender.host, [SimSettingCategories.Batch]);
		const viewer = await batchSim();
		saveChecked(viewer.player, 'Undead', [1889]);

		await JSON_IMPORTER.onImport(viewer.host, file);

		expect(JSON.parse(file).batch.enchantPresets).toBeUndefined();
		expect(presetTicks(viewer.player)).toEqual([['Undead', true]]);
		expect(bulkState(viewer.player).items).toEqual([ringSpec]);
	});

	it('loads the gear and the batch of a file that holds both, and stores the batch', async () => {
		const sender = await batchSim();
		sender.player.setGear(sender.sim.db.lookupEquipmentSpec(EquipmentSpec.create({ items: [ItemSpec.create({ id: HELM.id })] })));
		addBulkItems(sender.player, [ringSpec], true);
		const file = createSettingsJson(sender.host, [SimSettingCategories.Gear, SimSettingCategories.Batch]);
		const viewer = await makeIndividualSim();
		// The combination count asks the idle worker pool, which fails, and the page would report the crash.
		viewer.host.handleCrash = vi.fn(() => Promise.resolve());
		initBulk(viewer.host);
		await viewer.sim.waitForInit();

		await JSON_IMPORTER.onImport(viewer.host, file);

		expect(viewer.player.getGear().getEquippedItem(0)?.id).toBe(HELM.id);
		expect(bulkState(viewer.player).items).toEqual([ringSpec]);
		expect(loadStoredBulkSettings(viewer.player)?.items).toEqual([ringSpec]);
	});
});
