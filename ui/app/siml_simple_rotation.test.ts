// A Simple rotation through a SIML export and back, for every spec that has one. The text itself is written and read in
// Go, where TestSimpleCooldownsReadBackAsPrinted (sim/siml/api_test.go) keeps the same settings through it.
import { APLRotation, APLRotation_Type as APLRotationType } from '@generated/proto/apl';
import { Cooldowns, Spec } from '@generated/proto/common';
import { IndividualSimSettings, SimlParseResult, type SimlPrintRequest, SimlPrintResult } from '@generated/proto/ui';
import { SimSettingCategories } from '@sim/constants/sim_settings';
import type { SpecDefinition } from '@sim/spec_config';
import { makeIndividualSim, serveDatabase } from '@testing/sim/individual_sim';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { defaultExportCategories } from '../features/import-export/exporters/categories';
import { SIML_EXPORTER } from '../features/import-export/exporters/siml';
import { SIML_IMPORTER } from '../features/import-export/importers/siml';

vi.mock('@sim/workers/worker_pool', async () => (await import('@testing/sim/worker_pool')).idleWorkerPool());
vi.mock('@ui-kit/Toast', () => ({ toastManager: { add: vi.fn() } }));

const printed = vi.hoisted(() => ({ request: undefined as Partial<SimlPrintRequest> | undefined }));
vi.mock('../features/import-export/siml_client', async importOriginal => ({
	...(await importOriginal<typeof import('../features/import-export/siml_client')>()),
	printSiml: async (_sim: unknown, request: Partial<SimlPrintRequest>) => {
		printed.request = request;
		return SimlPrintResult.create({ text: 'siml 1' });
	},
	parseSiml: async () => {
		const { settings, categories, spec } = printed.request!;
		return SimlParseResult.create({ settings: IndividualSimSettings.fromBinary(IndividualSimSettings.toBinary(settings!)), categories, spec });
	},
}));

const specFiles = import.meta.glob<{ default: SpecDefinition<any> }>('../specs/*/*/spec.ts', { eager: true });
const SIMPLE = Object.values(specFiles)
	.map(file => file.default)
	.filter(def => def.simpleRotation);

const cooldown = (spellId: number, ...timings: number[]) => ({ id: { rawId: { oneofKind: 'spellId' as const, spellId } }, timings });
const EXPORTED = Cooldowns.create({ hpPercentForDefensives: 0.35, cooldowns: [cooldown(20572, 0, 125.5), cooldown(26297, 5)] });
const ON_THE_PAGE = Cooldowns.create({ hpPercentForDefensives: 0.35, cooldowns: [cooldown(28880, 60)] });

const simWith = async (def: SpecDefinition<any>, type: APLRotationType, cooldowns?: Cooldowns) => {
	const built = await makeIndividualSim({ spec: def.spec, config: def });
	const { player } = built;
	player.setAplRotation(APLRotation.create({ type }));
	const rotation = def.defaults.simpleRotation;
	if (rotation) player.setSimpleRotation(rotation);
	if (cooldowns) player.setSimpleCooldowns(cooldowns);
	return built;
};

beforeAll(() => serveDatabase());

it('covers every spec with a Simple rotation', () => {
	expect(SIMPLE.map(def => Spec[def.spec]).sort()).toEqual([
		'SpecDpsWarrior',
		'SpecFeralBearDruid',
		'SpecFeralCatDruid',
		'SpecHunter',
		'SpecMage',
		'SpecProtectionPaladin',
		'SpecRetributionPaladin',
	]);
});

describe.each(SIMPLE.map(def => [Spec[def.spec], def] as const))('a SIML export of a Simple rotation for %s', (_name, def) => {
	it.each([
		['with its cooldown timings', EXPORTED],
		['with no timings over a page that has some', Cooldowns.create({ hpPercentForDefensives: 0.35 })],
		['with cooldowns never touched over a page that has some', undefined],
	])('imports as the rotation exported, %s', async (_case, cooldowns) => {
		const sender = await simWith(def, APLRotationType.TypeSimple, cooldowns);
		const viewer = await simWith(def, APLRotationType.TypeAuto, ON_THE_PAGE);

		const text = await SIML_EXPORTER.getData(sender.host, defaultExportCategories([SimSettingCategories.Rotation]));
		await SIML_IMPORTER.onImport(viewer.host, text);

		expect(viewer.player.getSimpleCooldowns().cooldowns).toEqual(sender.player.getSimpleCooldowns().cooldowns);
		expect(viewer.player.getSimpleRotation()).toEqual(sender.player.getSimpleRotation());
		const listOf = ({ player }: typeof viewer) => ({ ...(APLRotation.toJson(player.getResolvedAplRotation()) as object), simple: undefined });
		expect(listOf(viewer)).toEqual(listOf(sender));
	});
});
