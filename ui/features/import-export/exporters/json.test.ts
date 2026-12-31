import { setDropsExcluded, setDropsSources } from '@features/bulk/model/drops/settings';
import { addBulkItems, seedBulkPickerGroups } from '@features/bulk/model/gear/items';
import { setBulkMode } from '@features/bulk/model/mode';
import { mergeEnchantPresets } from '@features/enchant-presets/model/enchant_presets';
import { ItemSlot, ItemSpec, ItemType } from '@generated/proto/common';
import { BulkEnchantPreset, IndividualSimSettings, UIDatabase } from '@generated/proto/ui';
import { SimSettingCategories } from '@sim/constants/sim_settings';
import { seedBulkSettings } from '@sim/settings/bulk_settings';
import { makeIndividualSim, serveDatabase } from '@testing/sim/individual_sim';
import { senderStatFilters } from '@testing/sim/stat_filters';
import { makeUIItem } from '@testing/storybook/fixtures/protos';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { defaultExportCategories } from './categories';
import { createSettingsJson, JSON_EXPORTER } from './json';

vi.mock('@sim/workers/worker_pool', async () => (await import('@testing/sim/worker_pool')).idleWorkerPool());

const RING = makeUIItem({ id: 1001, name: 'Ring', type: ItemType.ItemTypeFinger, unique: false });
const ringSpec = ItemSpec.create({ id: RING.id, enchant: 2543 });
const DROPS_SOURCE = 'drop:3849:19220';

beforeAll(() => serveDatabase(UIDatabase.create({ items: [RING] })));

// A warrior whose batch holds a Drops source, a deselected item and a Combinations item.
const batchSim = async () => {
	const built = await makeIndividualSim();
	seedBulkSettings(built.player);
	seedBulkPickerGroups(built.player);
	setDropsSources(built.player, [DROPS_SOURCE]);
	setDropsExcluded(built.player, [7]);
	addBulkItems(built.player, [ringSpec], true);
	return built;
};

const exported = async (data: string | Promise<string>) => IndividualSimSettings.fromJsonString(await data);

describe('createSettingsJson', () => {
	it('leaves the stat filters out of a document that carries the other filters', async () => {
		const { sim, host } = await makeIndividualSim();
		sim.setFilters({ ...sim.getFilters(), minIlvl: 50, statFilters: senderStatFilters });

		const json = createSettingsJson(host, [SimSettingCategories.Gear, SimSettingCategories.UISettings]);
		const filters = IndividualSimSettings.fromJsonString(json).settings!.filters!;

		expect(json).not.toContain('statFilters');
		expect(filters.minIlvl).toBe(50);
		expect(sim.getFilters().statFilters).toBeDefined();
	});

	it('writes the Combinations items with Batch ticked in Combinations', async () => {
		const { host, player } = await batchSim();
		setBulkMode(player, 'gear');

		const { batch } = await exported(createSettingsJson(host, [SimSettingCategories.Gear, SimSettingCategories.Batch]));

		expect(batch?.drops).toBeUndefined();
		expect(batch?.combinations?.items).toEqual([ringSpec]);
	});

	it('writes the Drops sources and deselected items with Batch ticked in Drops', async () => {
		const { host, player } = await batchSim();
		setBulkMode(player, 'drops');

		const { batch } = await exported(createSettingsJson(host, [SimSettingCategories.Batch]));

		expect(batch?.combinations).toBeUndefined();
		expect(batch?.drops).toEqual({ sources: [DROPS_SOURCE], excludedItemIds: [7] });
	});

	it('writes each Combinations item on one line', async () => {
		const { host, player } = await batchSim();
		setBulkMode(player, 'gear');

		const lines = createSettingsJson(host, [SimSettingCategories.Batch])
			.split('\n')
			.map(line => line.trim());

		expect(lines).toContain('{"id":1001,"enchant":2543}');
	});

	it('writes each enchant preset slot and the deselected items on one line', async () => {
		const { host, player } = await batchSim();
		mergeEnchantPresets(player, [BulkEnchantPreset.create({ name: 'Cloak', slots: [{ slot: ItemSlot.ItemSlotBack, effectIds: [849, 1889] }] })]);
		setBulkMode(player, 'drops');

		const lines = createSettingsJson(host, [SimSettingCategories.Batch])
			.split('\n')
			.map(line => line.trim());

		expect(lines).toContain('{"slot":"ItemSlotBack","effectIds":[849,1889]}');
		expect(lines).toContain('"excludedItemIds": [7]');
	});

	it('writes no batch with the categories the dialog starts on, Batch unticked', async () => {
		const { host } = await batchSim();

		expect(defaultExportCategories()[SimSettingCategories.Batch]).toBe(false);
		expect((await exported(JSON_EXPORTER.getData(host, defaultExportCategories()))).batch).toBeUndefined();
	});
});
