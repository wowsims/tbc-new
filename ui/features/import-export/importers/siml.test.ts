// The SIML importer loads what the sim reads from the text into a host that records what it is given.
// The sim's reading itself is tested in Go (sim/siml/api_test.go).
import { Player } from '@generated/proto/api';
import { APLRotation, APLRotation_Type as APLRotationType } from '@generated/proto/apl';
import { Class, ConsumesSpec, Cooldown, Cooldowns, EquipmentSpec, ItemSpec, Spec } from '@generated/proto/common';
import { BulkSelection, IndividualSimSettings, SimlDiagnostic, SimlParseResult } from '@generated/proto/ui';
import { SimSettingCategories } from '@sim/constants/sim_settings';
import { PlayerSpecs } from '@sim/player/specs';
import { fakeHost } from '@testing/sim/fake_host';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { SIML_IMPORTER, SIML_ROTATION_IMPORTER } from './siml';
import { ImportProblems } from './types';

const parseSiml = vi.hoisted(() => vi.fn());
vi.mock('../siml_client', async importOriginal => ({ ...(await importOriginal<typeof import('../siml_client')>()), parseSiml }));

const loadLeftovers = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock('@sim/proto/database', () => ({ Database: { loadLeftoversIfNecessary: loadLeftovers } }));

// What applying a selection does to the batch tab is tested on a real player (ui/features/bulk/model/selection.test.ts).
const applyBulkSelection = vi.hoisted(() => vi.fn());
vi.mock('@features/bulk/model/selection', () => ({ applyBulkSelection }));

// The key, and what it is filled with, so a test can tell which message was given and about what.
vi.mock('@i18n/config', () => ({ default: { t: (key: string, values?: object) => (values ? `${key} ${JSON.stringify(values)}` : key) } }));

const toasts = vi.hoisted(() => [] as Array<{ variant: string; body: unknown }>);
vi.mock('@ui-kit/Toast', async importOriginal => ({
	...(await importOriginal<typeof import('@ui-kit/Toast')>()),
	toastManager: {
		add: (options: { variant: string; body: unknown }) => {
			toasts.push(options);
			return '';
		},
		close: () => {},
	},
}));

const fromProto = vi.fn<(settings: IndividualSimSettings, categories: Array<SimSettingCategories>) => void>();
// A page with nothing of its own, so what the importer loads is what the text holds.
const toProto = () => IndividualSimSettings.create({ player: Player.create() });
const cooldowns = { getSimpleCooldowns: () => Cooldowns.create(), setSimpleCooldowns: vi.fn() };
const hostFor = (spec: Spec) => {
	const getClass = () => PlayerSpecs.fromProto(spec).classID;
	return fakeHost({ player: { getSpec: () => spec, getClass, ...cooldowns }, toProto, fromProto });
};
const hunter = hostFor(Spec.SpecHunter);

const loaded = () => {
	expect(fromProto).toHaveBeenCalledTimes(1);
	const [settings, categories] = fromProto.mock.calls[0];
	return { settings, categories: [...categories].sort() };
};

const problems = async (promise: Promise<void>) => {
	const error = await promise.then(
		() => undefined,
		(e: unknown) => e,
	);
	expect(error).toBeInstanceOf(ImportProblems);
	return (error as ImportProblems).problems;
};

// What the sim reads from a text: settings, the letters of the categories it holds, and its spec line.
const reads = (player: Partial<Player>, categories: string[], spec = Spec.SpecHunter, diagnostics: SimlDiagnostic[] = []) =>
	parseSiml.mockResolvedValue(
		SimlParseResult.create({ settings: IndividualSimSettings.create({ player: Player.create(player) }), categories, spec, diagnostics }),
	);

const rotation = APLRotation.fromJson({ type: 'TypeAPL', priorityList: [{ action: { castSpell: { spellId: { spellId: 2643 } } } }] });
const readsRotation = () => reads({ rotation }, ['r']);
const readsGear = () => reads({ equipment: EquipmentSpec.create({ items: [ItemSpec.create({ id: 16566 })] }) }, ['g'], Spec.SpecUnknown);

const pathRead = () => parseSiml.mock.calls[0][1];

beforeEach(() => {
	toasts.length = 0;
	fromProto.mockClear();
	loadLeftovers.mockClear();
	applyBulkSelection.mockClear();
	cooldowns.setSimpleCooldowns.mockClear();
	parseSiml.mockReset();
});

describe('the cooldown timings', () => {
	const timed = (spellId: number) => Cooldown.create({ id: { rawId: { oneofKind: 'spellId', spellId } }, timings: [spellId] });
	const PAGE = Cooldowns.create({ hpPercentForDefensives: 0.4, cooldowns: [timed(1)] });
	const FILE = Cooldowns.create({ cooldowns: [timed(2), timed(3)] });
	const simple = (cooldowns?: Cooldowns) => APLRotation.create({ type: APLRotationType.TypeSimple, simple: { specRotationJson: '{}', cooldowns } });
	const host = fakeHost({
		player: { getSpec: () => Spec.SpecHunter, getClass: () => Class.ClassHunter, ...cooldowns, getSimpleCooldowns: () => Cooldowns.clone(PAGE) },
		toProto,
		fromProto,
	});
	const loadedCooldowns = () => cooldowns.setSimpleCooldowns.mock.calls[0][0];

	it.each<[string, Partial<Player>, Partial<Cooldowns>]>([
		["are the file's for a simple: section that holds them", { rotation: simple(FILE) }, FILE],
		['are none for a simple: section with an empty list', { rotation: simple(Cooldowns.create()) }, { cooldowns: [] }],
		["stay the page's for a simple: section without them", { rotation: simple() }, PAGE],
		["stay the page's for an APL list", { rotation }, PAGE],
		[
			"are those of a cooldowns: section over a simple: section's",
			{ rotation: simple(FILE), cooldowns: { cooldowns: [timed(4)], hpPercentForDefensives: 0 } },
			{ cooldowns: [timed(4)] },
		],
		["are the file's for a cooldowns: section alone", { cooldowns: FILE }, FILE],
	])('%s', async (_case, player, want) => {
		reads(player, ['r']);
		await SIML_IMPORTER.onImport(host, 'the text');
		expect(loadedCooldowns()).toEqual(Cooldowns.create({ hpPercentForDefensives: 0.4, cooldowns: want.cooldowns }));
	});

	it("take the file's health threshold with them", async () => {
		reads({ rotation: simple(Cooldowns.create({ hpPercentForDefensives: 0.25 })) }, ['r']);
		await SIML_IMPORTER.onImport(host, 'the text');
		expect(loadedCooldowns()).toEqual(Cooldowns.create({ hpPercentForDefensives: 0.25 }));
	});
});

describe('a batch: section', () => {
	const selection = BulkSelection.fromJson({ drops: { sources: ['drop:2017:10440'] }, combinations: { items: [{ id: 21670 }] } });
	const readsBatch = (player: Partial<Player>, categories: string[]) =>
		parseSiml.mockResolvedValue(
			SimlParseResult.create({
				settings: IndividualSimSettings.create({ player: Player.create(player), batch: selection }),
				categories,
				spec: Spec.SpecHunter,
			}),
		);

	it("applies the batch of a file that holds only the batch, loads the picks' leftover items, and loads nothing else", async () => {
		readsBatch({}, ['b']);
		await SIML_IMPORTER.onImport(hunter, 'the text');
		expect(loaded().categories).toEqual([SimSettingCategories.Batch]);
		expect(applyBulkSelection).toHaveBeenCalledWith(hunter.player, selection);
		expect(loadLeftovers).toHaveBeenCalledTimes(1);
		expect(loadLeftovers.mock.calls[0][0].items).toEqual(selection.combinations!.items);
	});

	it('loads the other categories of a file and applies its batch', async () => {
		readsBatch({ rotation }, ['r', 'b']);
		await SIML_IMPORTER.onImport(hunter, 'the text');
		const { settings, categories } = loaded();
		expect(categories).toEqual([SimSettingCategories.Rotation, SimSettingCategories.Batch]);
		expect(settings.batch).toEqual(selection);
		expect(applyBulkSelection).toHaveBeenCalledWith(hunter.player, selection);
	});

	it('sets the cooldowns of a file of cooldowns and the batch, and loads nothing else', async () => {
		readsBatch({ cooldowns: Cooldowns.create({ hpPercentForDefensives: 0.4 }) }, ['r', 'b']);
		await SIML_IMPORTER.onImport(hunter, 'the text');
		expect(loaded().categories).toEqual([SimSettingCategories.Batch]);
		expect(cooldowns.setSimpleCooldowns).toHaveBeenCalledTimes(1);
		expect(applyBulkSelection).toHaveBeenCalledWith(hunter.player, selection);
	});
});

describe('a rotation', () => {
	it('loads the rotation alone, so the gear and the talents stay as they are', async () => {
		readsRotation();
		await SIML_ROTATION_IMPORTER.onImport(hunter, 'the text');
		expect(parseSiml).toHaveBeenCalledWith(hunter.sim, 'rotation.apl.siml', 'the text');
		const { settings, categories } = loaded();
		expect(categories).toEqual([SimSettingCategories.Rotation]);
		expect(settings.player?.rotation?.priorityList).toHaveLength(1);
		expect(loadLeftovers).not.toHaveBeenCalled();
	});

	it('reads as an x.apl.siml whatever the uploaded file is named', async () => {
		readsRotation();
		await SIML_ROTATION_IMPORTER.onImport(hunter, 'the text', 'wowsims.siml');
		expect(pathRead()).toBe('rotation.apl.siml');
	});

	it('refuses a type the player would load as Auto', async () => {
		reads({ rotation: APLRotation.create({ type: APLRotationType.TypeUnknown }) }, ['r']);
		await expect(SIML_ROTATION_IMPORTER.onImport(hunter, 'the text')).rejects.toThrow('import.siml.error_unknown_type');
		expect(fromProto).not.toHaveBeenCalled();
	});
});

describe('pasted text', () => {
	it('reads as a full setup, and loads each category it holds', async () => {
		reads({ talentsString: '-0053', rotation, consumables: ConsumesSpec.create() }, ['t', 'r', 'c']);
		await SIML_IMPORTER.onImport(hunter, 'the text');
		expect(pathRead()).toBe('wowsims.siml');
		const { settings, categories } = loaded();
		expect(categories).toEqual([SimSettingCategories.Talents, SimSettingCategories.Rotation, SimSettingCategories.Consumes]);
		expect(settings.player?.talentsString).toBe('-0053');
	});

	it('refuses text that holds no category, which would load every one', async () => {
		reads({}, []);
		await expect(SIML_IMPORTER.onImport(hunter, 'the text')).rejects.toThrow('import.siml.error_empty');
		expect(fromProto).not.toHaveBeenCalled();
	});

	it('refuses with what the sim could not take at all', async () => {
		parseSiml.mockRejectedValue(new Error('no SIML name table is read'));
		await expect(SIML_IMPORTER.onImport(hunter, 'the text')).rejects.toThrow('no SIML name table is read');
		expect(fromProto).not.toHaveBeenCalled();
	});
});

describe('an uploaded file', () => {
	it('reads as the kind its name gives, and loads the leftover items its gear needs', async () => {
		readsGear();
		await SIML_IMPORTER.onImport(hunter, 'the text', 'p1.gear.siml');
		expect(pathRead()).toBe('p1.gear.siml');
		expect(loaded().categories).toEqual([SimSettingCategories.Gear]);
		expect(loadLeftovers).toHaveBeenCalledTimes(1);
		expect(loadLeftovers.mock.calls[0][0].items[0].id).toBe(16566);
	});
});

describe('a file a browser renamed on download', () => {
	it.each([
		['p1.gear (1).siml', 'p1.gear.siml'],
		['p1.gear(1).siml', 'p1.gear.siml'],
		['P1.GEAR.siml', 'p1.gear.siml'],
		['P1.Gear (12).siml', 'p1.gear.siml'],
		['rotation.apl (1).siml', 'rotation.apl.siml'],
	])('reads %s as %s', async (name, path) => {
		readsGear();
		await SIML_IMPORTER.onImport(hunter, 'the text', name);
		expect(pathRead()).toBe(path);
	});
});

// Pasted, the same text reads as a full setup, and so does the file.
describe('a file whose name has a dot that names no section', () => {
	it.each([
		['hunter.sv.siml', 'wowsims.siml'],
		['bm.siml', 'bm.siml'],
	])('reads %s as %s', async (name, path) => {
		readsRotation();
		await SIML_IMPORTER.onImport(hunter, 'the text', name);
		expect(pathRead()).toBe(path);
	});
});

describe('an import the dialog dropped', () => {
	it('loads nothing when the read ends after the dialog closed', async () => {
		let answer: (result: SimlParseResult) => void = () => {};
		parseSiml.mockReturnValue(new Promise(resolve => (answer = resolve)));
		const dialog = new AbortController();
		const imported = SIML_ROTATION_IMPORTER.onImport(hunter, 'the text', undefined, dialog.signal);

		dialog.abort();
		answer(SimlParseResult.create({ settings: IndividualSimSettings.create({ player: Player.create({ rotation }) }), categories: ['r'] }));
		await imported;

		expect(fromProto).not.toHaveBeenCalled();
	});
});

describe('a gear planner', () => {
	const readsEncounter = (...more: string[]) => reads({}, [...more, 'e'], Spec.SpecUnknown);
	const planner = fakeHost({ player: { getSpec: () => Spec.SpecHolyPaladin, ...cooldowns }, simDisabled: true, toProto, fromProto });

	it('refuses a file holding only the encounter, which it does not import', async () => {
		readsEncounter();
		await expect(SIML_IMPORTER.onImport(planner, 'the text', 'raid.encounter.siml')).rejects.toThrow('import.siml.error_nothing_here');
		expect(fromProto).not.toHaveBeenCalled();
	});

	it('refuses a file holding only the batch, as it has no batch tab', async () => {
		reads({}, ['b'], Spec.SpecUnknown);
		await expect(SIML_IMPORTER.onImport(planner, 'the text')).rejects.toThrow('import.siml.error_nothing_here');
		expect(fromProto).not.toHaveBeenCalled();
	});

	it('imports a file holding the encounter and more', async () => {
		readsEncounter('t');
		await SIML_IMPORTER.onImport(planner, 'the text');
		expect(loaded().categories).toEqual([SimSettingCategories.Talents, SimSettingCategories.Encounter].sort());
	});

	it('leaves a page that sims to import the encounter', async () => {
		readsEncounter();
		await SIML_IMPORTER.onImport(hunter, 'the text', 'raid.encounter.siml');
		expect(loaded().categories).toEqual([SimSettingCategories.Encounter]);
	});
});

describe('what the importer refuses or warns of', () => {
	const problem = (line: number, col: number, message: string, warning = false) =>
		SimlDiagnostic.create({ startLine: line, startCol: col, endLine: line, endCol: col + 1, warning, code: 'x', message });

	it('lists the errors at their lines and columns', async () => {
		parseSiml.mockResolvedValue(
			SimlParseResult.create({ spec: Spec.SpecHunter, diagnostics: [problem(5, 8, 'no spell is named hunters_mrak; did you mean hunters_mark?')] }),
		);
		expect(await problems(SIML_IMPORTER.onImport(hunter, 'the text'))).toEqual(['5:8 no spell is named hunters_mrak; did you mean hunters_mark?']);
		expect(fromProto).not.toHaveBeenCalled();
	});

	it("refuses text for another class than the page's", async () => {
		readsRotation();
		await expect(SIML_IMPORTER.onImport(hostFor(Spec.SpecDpsWarrior), 'the text')).rejects.toThrow('import.errors.wrong_class');
		expect(fromProto).not.toHaveBeenCalled();
	});

	it('loads the encounter of another class', async () => {
		reads({}, ['e'], Spec.SpecHunter);
		await SIML_IMPORTER.onImport(hostFor(Spec.SpecDpsWarrior), 'the text');
		expect(loaded().categories).toEqual([SimSettingCategories.Encounter]);
	});

	it("warns that the text is for another spec of the page's class, and imports it", async () => {
		reads({ rotation }, ['r'], Spec.SpecProtectionWarrior);
		await SIML_IMPORTER.onImport(hostFor(Spec.SpecDpsWarrior), 'the text');
		expect(toasts).toEqual([{ variant: 'warning', body: 'import.siml.warning_spec {"file":"protection_warrior","page":"dps_warrior"}', delay: 8000 }]);
		expect(loaded().categories).toEqual([SimSettingCategories.Rotation]);
	});

	it('lists the warnings in a toast, and imports', async () => {
		reads({ rotation }, ['r'], Spec.SpecHunter, [problem(6, 3, 'no group is named Nowhere', true)]);
		await SIML_ROTATION_IMPORTER.onImport(hunter, 'the text');
		expect(toasts).toHaveLength(1);
		expect(toasts[0].variant).toBe('warning');
		expect(loaded().settings.player?.rotation?.priorityList).toHaveLength(1);
	});
});
