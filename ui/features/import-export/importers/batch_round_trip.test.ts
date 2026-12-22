// The batch selection through a JSON or SIML export and back, what a sim link leaves of it, and the files and saved
// settings written before it existed. The SIML text itself is written and read in Go (sim/siml/api_test.go).
import { setDropsExcluded, setDropsSources } from '@features/bulk/model/drops/settings';
import { addBulkItems, seedBulkPickerGroups } from '@features/bulk/model/gear/items';
import { setBulkMode } from '@features/bulk/model/mode';
import { mergeEnchantPresets } from '@features/enchant-presets/model/enchant_presets';
import { Drums, ItemSlot, ItemSpec, ItemType, Spec } from '@generated/proto/common';
import { PriestOptions_Armor } from '@generated/proto/priest';
import { BulkEnchantPreset, IndividualSimSettings, SimlParseResult, type SimlPrintRequest, SimlPrintResult, UIDatabase } from '@generated/proto/ui';
import { SimSettingCategories } from '@sim/constants/sim_settings';
import { bulkState, seedBulkSettings } from '@sim/settings/bulk_settings';
import { LinkImportPrompt } from '@sim/state/link_import_prompt';
import { loadIndividualSettings } from '@sim/state/persistence';
import { decodeLinkHash, encodeLinkHash } from '@sim/state/sim_links';
import type { BulkMode } from '@sim/state/sim_store';
import { makeIndividualSim, serveDatabase } from '@testing/sim/individual_sim';
import { memoryEnv } from '@testing/sim/memory_env';
import { acceptAll } from '@testing/sim/stat_filters';
import { makeUIItem } from '@testing/storybook/fixtures/protos';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { updateIndividualProtoVersion } from '../../../app/proto_version';
import { defaultExportCategories } from '../exporters/categories';
import { createSettingsJson } from '../exporters/json';
import { createLink } from '../exporters/link';
import { SIML_EXPORTER } from '../exporters/siml';
import { JSON_IMPORTER } from './json';
import { SIML_IMPORTER } from './siml';

vi.mock('@sim/workers/worker_pool', async () => (await import('@testing/sim/worker_pool')).idleWorkerPool());
vi.mock('@ui-kit/Toast', () => ({ toastManager: { add: vi.fn() } }));

// The sim's print hands its request to the sim's parse, as the text between them would. The request holds an empty
// rotation whatever is ticked, and the text has no section for one unless Rotation is.
const printed = vi.hoisted(() => ({ request: undefined as Partial<SimlPrintRequest> | undefined }));
vi.mock('../siml_client', async importOriginal => ({
	...(await importOriginal<typeof import('../siml_client')>()),
	printSiml: async (_sim: unknown, request: Partial<SimlPrintRequest>) => {
		printed.request = request;
		return SimlPrintResult.create({ text: 'siml 1' });
	},
	parseSiml: async () => {
		const settings = IndividualSimSettings.clone(printed.request!.settings!);
		delete settings.player!.rotation;
		return SimlParseResult.create({ settings, categories: printed.request!.categories, spec: printed.request!.spec });
	},
}));

const HELM = makeUIItem({ id: 1000, name: 'Helm', type: ItemType.ItemTypeHead, unique: false });
const RING = makeUIItem({ id: 1001, name: 'Ring', type: ItemType.ItemTypeFinger, unique: false });
const ringSpec = ItemSpec.create({ id: RING.id, enchant: 2543 });
const SOURCE = 'drop:3849:19220';
const preset = BulkEnchantPreset.create({ name: 'Cloak', slots: [{ slot: ItemSlot.ItemSlotBack, effectIds: [849] }] });

beforeAll(() => serveDatabase(UIDatabase.create({ items: [HELM, RING] })));

const batchSim = async (mode: BulkMode, env = memoryEnv()) => {
	const built = await makeIndividualSim({ env });
	seedBulkSettings(built.player);
	seedBulkPickerGroups(built.player);
	setBulkMode(built.player, mode);
	return built;
};

const selectionOf = (player: Parameters<typeof bulkState>[0]) => {
	const { dropsSources, dropsExcluded, items, enchantPresets } = bulkState(player);
	return { dropsSources, dropsExcluded, items: items.filter(Boolean), presets: enchantPresets.map(p => p.name) };
};

const senderSim = async (mode: BulkMode) => {
	const sender = await batchSim(mode);
	sender.player.setTalentsString('05');
	setDropsSources(sender.player, [SOURCE]);
	setDropsExcluded(sender.player, [7]);
	addBulkItems(sender.player, [ringSpec], true);
	mergeEnchantPresets(sender.player, [preset]);
	return sender;
};

const categoriesOf = (batch: boolean) => [SimSettingCategories.Talents, ...(batch ? [SimSettingCategories.Batch] : [])];

const ticked = (batch: boolean) => defaultExportCategories(categoriesOf(batch));

describe.each([
	[
		'JSON',
		async (sender: Awaited<ReturnType<typeof batchSim>>, viewer: Awaited<ReturnType<typeof batchSim>>, batch: boolean) =>
			JSON_IMPORTER.onImport(viewer.host, createSettingsJson(sender.host, categoriesOf(batch))),
	],
	[
		'SIML',
		async (sender: Awaited<ReturnType<typeof batchSim>>, viewer: Awaited<ReturnType<typeof batchSim>>, batch: boolean) => {
			const categories = ticked(batch);
			const text = await SIML_EXPORTER.getData(sender.host, categories);
			await SIML_IMPORTER.onImport(viewer.host, text);
		},
	],
])('a %s export', (_format, roundTrip) => {
	it.each([
		['drops' as const, { dropsSources: [SOURCE], dropsExcluded: [7], items: [], presets: ['Cloak'] }],
		['gear' as const, { dropsSources: [], dropsExcluded: [], items: [ringSpec], presets: ['Cloak'] }],
	])('with Batch carries the selection of the shown mode (%s) and the presets', async (mode, expected) => {
		const sender = await senderSim(mode);
		const viewer = await batchSim(mode);

		await roundTrip(sender, viewer, true);

		expect(selectionOf(viewer.player)).toEqual(expected);
		expect(viewer.player.getTalentsString()).toBe('05');
	});

	it('without Batch leaves the importer batch as it is', async () => {
		const sender = await senderSim('drops');
		const viewer = await batchSim('drops');

		await roundTrip(sender, viewer, false);

		expect(selectionOf(viewer.player)).toEqual({ dropsSources: [], dropsExcluded: [], items: [], presets: [] });
		expect(viewer.player.getTalentsString()).toBe('05');
	});
});

// The page's load, with the TBC migrations the app's host runs before it applies an envelope.
const load = (built: Awaited<ReturnType<typeof batchSim>>, env: ReturnType<typeof memoryEnv>) => {
	const fromProto = built.host.fromProto;
	built.host.fromProto = (settings, categories) => {
		updateIndividualProtoVersion(settings);
		fromProto(settings, categories);
	};
	const stored = { load: vi.fn() };
	const linkImport = new LinkImportPrompt();
	loadIndividualSettings(built.host as never, {
		linkImport,
		storageKey: 'key',
		player: built.player,
		autosaveSubscribe: () => () => {},
		statWeightSettings: stored as never,
		statSweepSettings: stored as never,
	});
	acceptAll(linkImport);
	expect(env.storage.getItem('key')).not.toBeNull();
};

describe('a sim link', () => {
	it('is written without the batch, even when asked for it', async () => {
		const sender = await senderSim('drops');

		const link = await createLink(sender.host, [SimSettingCategories.Talents, SimSettingCategories.Batch]);
		const settings = IndividualSimSettings.fromBinary(await decodeLinkHash(new URL(link).hash.substring(1)));

		expect(settings.batch).toBeUndefined();
		expect(settings.player?.talentsString).toBe('05');
	});

	it('leaves the batch as it is, even when it carries one', async () => {
		const crafted = IndividualSimSettings.create({ player: { talentsString: '05' }, batch: { drops: { sources: [SOURCE] } } });
		const env = memoryEnv({ hash: `#${await encodeLinkHash(IndividualSimSettings.toBinary(crafted))}`, search: '?i=tb' });
		const viewer = await batchSim('drops', env);

		load(viewer, env);

		expect(viewer.player.getTalentsString()).toBe('05');
		expect(bulkState(viewer.player).dropsSources).toEqual([]);
	});
});

// Written by hand in the shape of api version 6, before the batch and before drums moved to the party buffs.
const OLD_SETTINGS = `{
	"settings": {"iterations": 3000},
	"partyBuffs": {},
	"encounter": {"duration": 123},
	"apiVersion": 6,
	"player": {
		"class": "ClassWarrior",
		"equipment": {"items": [{"id": 1000}]},
		"consumables": {"drumsId": 351355},
		"buffs": {},
		"talentsString": "05",
		"dpsWarrior": {}
	}
}`;

const expectOldSettings = ({ sim, player }: Awaited<ReturnType<typeof batchSim>>) => {
	expect(player.getGear().getEquippedItem(ItemSlot.ItemSlotHead)?.id).toBe(HELM.id);
	expect(player.getTalentsString()).toBe('05');
	expect(sim.encounter.getDuration()).toBe(123);
	expect(sim.getIterations()).toBe(3000);
	expect(player.getParty()!.getBuffs().drums).toBe(Drums.LesserDrumsOfBattle);
	expect(bulkState(player).dropsSources).toEqual([]);
};

describe('settings written before the batch', () => {
	it('import from an old JSON file', async () => {
		const viewer = await batchSim('drops');
		const fromProto = viewer.host.fromProto;
		viewer.host.fromProto = (settings, categories) => {
			updateIndividualProtoVersion(settings);
			fromProto(settings, categories);
		};

		await JSON_IMPORTER.onImport(viewer.host, OLD_SETTINGS);

		expectOldSettings(viewer);
	});

	it('import a shadow priest from before the spec was renamed', async () => {
		const viewer = await makeIndividualSim({ spec: Spec.SpecDpsPriest });
		// `healingModel` is what an export with the Misc category writes, which carries the spec's options.
		const file = '{"apiVersion":14,"player":{"class":"ClassPriest","healingModel":{},"priest":{"options":{"classOptions":{"armor":"InnerFire"}}}}}';

		await JSON_IMPORTER.onImport(viewer.host, file);

		expect(viewer.player.getSpecOptions()).toMatchObject({ classOptions: { armor: PriestOptions_Armor.InnerFire } });
	});

	it('load from the saved settings', async () => {
		const env = memoryEnv();
		env.storage.setItem('key', OLD_SETTINGS);
		const viewer = await batchSim('drops', env);

		load(viewer, env);

		expectOldSettings(viewer);
	});
});
