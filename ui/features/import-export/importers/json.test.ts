import { addBulkItems, seedBulkPickerGroups } from '@features/bulk/model/gear/items';
import { initBulk } from '@features/bulk/model/init';
import { setBulkMode } from '@features/bulk/model/mode';
import { saveEnchantPreset, setEnchantPresetChecked } from '@features/enchant-presets/model/enchant_presets';
import { APLRotation } from '@generated/proto/apl';
import { ArmorType, ConsumesSpec, EquipmentSpec, ItemSlot, ItemSpec, ItemType, Spec, TristateEffect } from '@generated/proto/common';
import { DatabaseFilters, IndividualSimSettings, SimSettings, StatFilters, UIDatabase } from '@generated/proto/ui';
import i18n from '@i18n/config';
import { SimSettingCategories } from '@sim/constants/sim_settings';
import type { Player } from '@sim/player/player';
import { Database } from '@sim/proto/database';
import { bulkState, loadStoredBulkSettings, loadStoredEnchantPresets, seedBulkSettings } from '@sim/settings/bulk_settings';
import { makeIndividualSim, serveDatabase } from '@testing/sim/individual_sim';
import { envelope, senderStatFilters, viewerFiltersWith, viewerStatFilters } from '@testing/sim/stat_filters';
import { makeUIItem } from '@testing/storybook/fixtures/protos';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { createSettingsJson } from '../exporters/json';
import { JSON_IMPORTER } from './json';

vi.mock('@sim/workers/worker_pool', async () => (await import('@testing/sim/worker_pool')).idleWorkerPool());

const HELM = makeUIItem({ id: 1000, name: 'Helm', type: ItemType.ItemTypeHead, armorType: ArmorType.ArmorTypeCloth, unique: false });
const RING = makeUIItem({ id: 1001, name: 'Ring', type: ItemType.ItemTypeFinger, unique: false });
const ringSpec = ItemSpec.create({ id: RING.id, enchant: 2543 });

const saveChecked = (player: Player<any>, name: string, effectIds: number[]) => {
	saveEnchantPreset(player, { name, slots: [{ slot: ItemSlot.ItemSlotBack, effectIds }] });
	setEnchantPresetChecked(player, name, true);
};
const presetTicks = (player: Player<any>) => bulkState(player).enchantPresets.map(preset => [preset.name, preset.checked]);

const document = (settings?: SimSettings) => IndividualSimSettings.toJsonString(envelope(settings));

// The viewer's filters before the import, their own stat filters among them.
const viewer = async (statFilters: StatFilters | undefined) => {
	const built = await makeIndividualSim();
	built.sim.setFilters({ ...built.sim.getFilters(), ...viewerFiltersWith(statFilters) });
	return built;
};

// What the same import leaves on a viewer the stat filters never touch, less the stat filters.
const withoutStatFiltersAfter = async (data: string) => {
	const { sim, host } = await viewer(undefined);
	host.fromProto(IndividualSimSettings.fromJsonString(data));
	return { ...sim.getFilters(), statFilters: undefined };
};

// A JSON export carries only the categories ticked in the exporter, and nothing in the file lists
// them. The importer has to apply exactly those, or every category left out is reset to empty.
const importedCategories = async (settings: IndividualSimSettings) => {
	const { host } = await makeIndividualSim();
	const fromProto = vi.spyOn(host, 'fromProto').mockImplementation(() => {});
	await JSON_IMPORTER.onImport(host, IndividualSimSettings.toJsonString(settings));
	return fromProto.mock.calls[0][1];
};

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

beforeAll(() => serveDatabase(UIDatabase.create({ items: [HELM, RING] })));

describe('JSON_IMPORTER', () => {
	it("keeps the viewer's stat filters over the ones the document carries", async () => {
		const { sim, host } = await viewer(viewerStatFilters);
		const data = document(SimSettings.create({ filters: DatabaseFilters.create({ minIlvl: 50, statFilters: senderStatFilters }) }));

		await JSON_IMPORTER.onImport(host, data);

		expect(StatFilters.equals(sim.getFilters().statFilters!, viewerStatFilters)).toBe(true);
		expect(sim.getFilters().minIlvl).toBe(50);
	});

	it.each([
		['filters without stat filters', document(SimSettings.create({ filters: DatabaseFilters.create({ minIlvl: 50 }) }))],
		['settings without filters', document(SimSettings.create({ iterations: 1000 }))],
	])("keeps the viewer's stat filters through a document with %s, and every other filter as before", async (_name, data) => {
		const { sim, host } = await viewer(viewerStatFilters);

		await JSON_IMPORTER.onImport(host, data);

		expect(StatFilters.equals(sim.getFilters().statFilters!, viewerStatFilters)).toBe(true);
		expect(DatabaseFilters.equals({ ...sim.getFilters(), statFilters: undefined }, await withoutStatFiltersAfter(data))).toBe(true);
	});

	it('leaves a viewer with no stat filters without any', async () => {
		const { sim, host } = await viewer(undefined);

		await JSON_IMPORTER.onImport(host, document(SimSettings.create({ filters: DatabaseFilters.create({ statFilters: senderStatFilters }) })));

		expect(sim.getFilters().statFilters).toBeUndefined();
	});

	it('refuses an encounter-only export on a gear planner, which does not import it', async () => {
		const { host } = await makeIndividualSim();
		const fromProto = vi.spyOn(host, 'fromProto');
		const data = IndividualSimSettings.toJsonString(IndividualSimSettings.fromJson({ encounter: { duration: 123 } }));

		await expect(JSON_IMPORTER.onImport({ ...host, simDisabled: true }, data)).rejects.toThrow(i18n.t('import.json.error_nothing_here'));
		expect(fromProto).not.toHaveBeenCalled();
	});

	it('refuses a file from another class, and changes nothing', async () => {
		const paladin = await makeIndividualSim({ spec: Spec.SpecRetributionPaladin });
		const { host } = await makeIndividualSim({ spec: Spec.SpecDpsWarrior });
		const fromProto = vi.spyOn(host, 'fromProto');

		await expect(JSON_IMPORTER.onImport(host, createSettingsJson(paladin.host, [SimSettingCategories.Gear]))).rejects.toThrow('import.errors.wrong_class');

		expect(fromProto).not.toHaveBeenCalled();
	});

	it('loads the encounter of another class', async () => {
		const paladin = await makeIndividualSim({ spec: Spec.SpecRetributionPaladin });
		paladin.sim.encounter.setDuration(321);
		const { sim, host } = await makeIndividualSim({ spec: Spec.SpecDpsWarrior });

		await JSON_IMPORTER.onImport(host, createSettingsJson(paladin.host, [SimSettingCategories.Encounter]));

		expect(sim.encounter.getDuration()).toBe(321);
	});

	it('loads a file from another spec of the class', async () => {
		const protection = await makeIndividualSim({ spec: Spec.SpecProtectionWarrior });
		protection.player.setTalentsString('05');
		const { player, host } = await makeIndividualSim({ spec: Spec.SpecDpsWarrior });

		await JSON_IMPORTER.onImport(host, createSettingsJson(protection.host, [SimSettingCategories.Talents]));

		expect(player.getTalentsString()).toBe('05');
	});

	it('applies only the rotation from a rotation-only export', async () => {
		const settings = IndividualSimSettings.fromJson({ player: { cooldowns: {}, rotation: { type: 'TypeAuto' } } });
		expect(await importedCategories(settings)).toEqual([SimSettingCategories.Rotation]);
	});

	it('applies talents only when the export carries a talent string', async () => {
		expect(await importedCategories(IndividualSimSettings.fromJson({ player: { talentsString: '05' } }))).toEqual([SimSettingCategories.Talents]);
	});

	// An empty category list reads as every category, which would reset them all. Applying nothing quietly closed the
	// dialog as if the import had worked.
	it('refuses an export that carries no category, and applies nothing', async () => {
		const { host } = await makeIndividualSim();
		const fromProto = vi.spyOn(host, 'fromProto');

		await expect(
			JSON_IMPORTER.onImport(host, IndividualSimSettings.toJsonString(IndividualSimSettings.fromJson({ player: { talentsString: '' } }))),
		).rejects.toThrow(i18n.t('import.json.error_nothing_to_import'));
		expect(fromProto).not.toHaveBeenCalled();
	});

	it('reads an export from when Improved Seal of the Crusader was a checkbox', async () => {
		const { host, sim } = await makeIndividualSim();

		await JSON_IMPORTER.onImport(host, '{"player":{"buffs":{}},"debuffs":{"improvedSealOfTheCrusader":true}}');

		expect(sim.raid.getDebuffs().improvedSealOfTheCrusader).toBe(TristateEffect.TristateEffectImproved);
	});

	it('applies every category an export carries, and the UI settings only when present', async () => {
		const settings = IndividualSimSettings.fromJson({
			player: { equipment: {}, talentsString: '05', rotation: {}, consumables: {}, healingModel: {}, buffs: {} },
			raidBuffs: {},
			encounter: {},
		});
		expect(await importedCategories(settings)).toEqual([
			SimSettingCategories.Gear,
			SimSettingCategories.Talents,
			SimSettingCategories.Rotation,
			SimSettingCategories.Consumes,
			SimSettingCategories.Miscellaneous,
			SimSettingCategories.External,
			SimSettingCategories.Encounter,
		]);

		IndividualSimSettings.mergePartial(settings, { settings: {} });
		expect(await importedCategories(settings)).toContain(SimSettingCategories.UISettings);
	});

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

	it('loads the leftovers of the worn and the swapped items before the settings are applied', async () => {
		const { sim, host } = await makeIndividualSim();
		const loadLeftovers = vi.spyOn(Database, 'loadLeftoversIfNecessary').mockResolvedValue(sim.db);
		const fromProto = vi.spyOn(host, 'fromProto').mockImplementation(() => {});

		await JSON_IMPORTER.onImport(host, JSON.stringify({ player: { equipment: { items: [{ id: 1 }] }, itemSwap: { items: [{ id: 2 }] } } }));

		expect(loadLeftovers.mock.calls[0][0].items.map(item => item.id)).toEqual([1, 2]);
		expect(loadLeftovers).toHaveBeenCalledBefore(fromProto);
	});
});
